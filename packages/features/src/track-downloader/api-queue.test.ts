import type { PlatformBridge } from '@bym/platform';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  StreamInfoCache,
  fetchTrackDownloadInfo,
  formatFullTrackTitle,
  isQualityMatching,
  resolveTrackDownloadInfo,
} from './api.ts';
import { resetCapturedOAuthToken, setCapturedOAuthToken } from './auth.ts';
import { extractTrackMetadataFromRow, isEligiblePlaylistHeader } from './dom-extract.ts';
import { cancelBatchDownload, disposeBatchQueue, startBatchDownload } from './queue.ts';
import { batchQueueSignal, preferredQualitySignal, resetDownloaderUiState } from './state.ts';
import type { TrackDownloadMeta } from './types.ts';

function createMockPlatform(kind: 'extension' | 'electron'): PlatformBridge {
  return {
    kind,
    storage: {
      get: vi.fn(async (_k, fallback) => fallback),
      set: vi.fn(async () => {}),
      remove: vi.fn(async () => {}),
    },
    net: {
      fetch: vi.fn(async () => ({ ok: true, status: 200, body: '' })),
    },
    files: {
      selectDirectory: vi.fn(async () => ({ canceled: true })),
      showSaveDialog: vi.fn(async () => ({ canceled: true })),
      getDefaultDownloadDir: vi.fn(async () => '/Downloads/BetterYandexMusic'),
      openDirectory: vi.fn(async () => ({ ok: true })),
      downloadTrackNative: vi.fn(async (req) => ({
        ok: true,
        fileName: `${req.metadata.artist} - ${req.metadata.title}.flac`,
        filePath: `/Downloads/BetterYandexMusic/${req.metadata.subFolder ?? ''}/${req.metadata.title}.flac`,
      })),
      saveWrappedBackup: vi.fn(async () => ({ ok: true })),
    },
    auth: {
      getYmOAuthToken: vi.fn(async () => 'y0_AgAAAAmocked_extension_token_12345'),
    },
    sync: {
      connect: vi.fn(async (serverUrl, roomId) => ({
        status: 'connected' as const,
        roomId,
        serverUrl,
      })),
      disconnect: vi.fn(async () => {}),
      emitState: vi.fn(async () => true),
      setControlMode: vi.fn(async () => true),
      getStatus: vi.fn(async () => ({
        status: 'disconnected' as const,
        roomId: null,
        serverUrl: null,
      })),
      startLocalServer: vi.fn(async () => ({ status: 'stopped' as const })),
      stopLocalServer: vi.fn(async () => ({ status: 'stopped' as const })),
      getLocalServerStatus: vi.fn(async () => ({ status: 'stopped' as const })),
    },
    getAppInfo: vi.fn(async () => ({ version: '1.4.1', platform: kind })),
    emit: vi.fn(),
    on: vi.fn(() => () => {}),
    dispose: vi.fn(),
  };
}

describe('track-downloader API, DOM extraction, and batch queue', () => {
  beforeEach(() => {
    preferredQualitySignal.value = 'lossless';
    setCapturedOAuthToken('y0_AgAAAAtest_token_1234567890');
  });

  afterEach(() => {
    disposeBatchQueue();
    resetDownloaderUiState();
    resetCapturedOAuthToken();
    document.body.replaceChildren();
  });

  it('matches stream quality against preferred format and rejects previews', () => {
    expect(
      isQualityMatching(
        { trackId: '1', url: 'https://x', codec: 'flac', bitrate: 1411, quality: 'lossless' },
        'lossless',
      ),
    ).toBe(true);
    expect(
      isQualityMatching(
        { trackId: '1', url: 'https://x', codec: 'mp3', bitrate: 320, quality: 'nq' },
        'lossless',
      ),
    ).toBe(false);
    expect(
      isQualityMatching(
        { trackId: '1', url: 'https://x', codec: 'mp3', bitrate: 320, quality: 'nq' },
        'nq',
      ),
    ).toBe(true);
    expect(
      isQualityMatching(
        { trackId: '1', url: 'https://x', codec: 'flac', bitrate: 1411, quality: 'preview' },
        'lossless',
      ),
    ).toBe(false);
  });

  it('formats track title with optional version suffix', () => {
    expect(formatFullTrackTitle({ title: 'Track', version: 'Remix' })).toBe('Track (Remix)');
    expect(formatFullTrackTitle({ title: 'Track' })).toBe('Track');
  });

  it('falls back from lossless to nq (MP3 320) when lossless returns non-OK', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response('', { status: 404 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            downloadInfo: {
              url: 'https://s1.storage.yandex.net/track.mp3',
              codec: 'mp3',
              bitrate: 320,
              quality: 'nq',
            },
          }),
          { status: 200 },
        ),
      );

    const cache = new StreamInfoCache();
    const info = await fetchTrackDownloadInfo('42', 'lossless', {
      platform: createMockPlatform('extension'),
      cache,
      fetchFn: fetchMock,
    });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain('quality=lossless');
    expect(String(fetchMock.mock.calls[1]?.[0])).toContain('quality=nq');
    expect(info.codec).toBe('mp3');
    expect(info.url).toBe('https://s1.storage.yandex.net/track.mp3');
  });

  it('uses stream cache only when cached codec matches preferred quality', async () => {
    const cache = new StreamInfoCache();
    cache.set({
      trackId: '77',
      url: 'https://s1.storage.yandex.net/cached.mp3',
      codec: 'mp3',
      bitrate: 320,
      quality: 'nq',
    });

    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          downloadInfo: {
            url: 'https://s1.storage.yandex.net/fresh.flac',
            codec: 'flac',
            bitrate: 1411,
            quality: 'lossless',
          },
        }),
        { status: 200 },
      ),
    );

    const meta: TrackDownloadMeta = {
      trackId: '77',
      title: 'Song',
      artist: 'Artist',
      album: '',
      year: '',
      coverUri: '',
    };

    preferredQualitySignal.value = 'nq';
    const cachedHit = await resolveTrackDownloadInfo(meta, {
      platform: createMockPlatform('extension'),
      cache,
      fetchFn: fetchMock,
    });
    expect(cachedHit.url).toBe('https://s1.storage.yandex.net/cached.mp3');
    expect(fetchMock).not.toHaveBeenCalled();

    preferredQualitySignal.value = 'lossless';
    const freshHit = await resolveTrackDownloadInfo(meta, {
      platform: createMockPlatform('extension'),
      cache,
      fetchFn: fetchMock,
    });
    expect(freshHit.url).toBe('https://s1.storage.yandex.net/fresh.flac');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('extracts track metadata from track row DOM and validates header eligibility', () => {
    const row = document.createElement('div');
    row.className = 'CommonTrack_root__abc';
    row.setAttribute('data-entity-id', 'track:551122');

    const title = document.createElement('span');
    title.className = 'Meta_title__xyz';
    title.textContent = 'Спокойная ночь';
    row.appendChild(title);

    const artistLink = document.createElement('a');
    artistLink.href = '/artist/41075';
    artistLink.textContent = 'Кино';
    row.appendChild(artistLink);

    expect(extractTrackMetadataFromRow(row)).toMatchObject({
      trackId: '551122',
      title: 'Спокойная ночь',
      artist: 'Кино',
    });

    // Collection: Likes eligible, Albums not eligible
    const likesHeader = document.createElement('div');
    likesHeader.setAttribute('data-test-id', 'ENTITY_HEADER');
    likesHeader.textContent = 'Мне нравится';
    expect(
      isEligiblePlaylistHeader(likesHeader, {
        pathname: '/collection',
        href: 'https://music.yandex.ru/collection',
        hash: '',
      }),
    ).toBe(true);

    const albumsHeader = document.createElement('div');
    albumsHeader.setAttribute('data-test-id', 'ENTITY_HEADER');
    albumsHeader.textContent = 'Любимые альбомы';
    expect(
      isEligiblePlaylistHeader(albumsHeader, {
        pathname: '/collection',
        href: 'https://music.yandex.ru/collection',
        hash: '',
      }),
    ).toBe(false);

    // Artist page header not eligible
    const artistHeader = document.createElement('div');
    artistHeader.setAttribute('data-test-id', 'ENTITY_HEADER');
    const entityName = document.createElement('span');
    entityName.setAttribute('data-test-id', 'ENTITY_NAME');
    entityName.textContent = 'Исполнитель';
    artistHeader.appendChild(entityName);
    expect(
      isEligiblePlaylistHeader(artistHeader, {
        pathname: '/artist/123',
        href: 'https://music.yandex.ru/artist/123',
        hash: '',
      }),
    ).toBe(false);
  });

  it('packs Extension batch downloads into chunked ZIP volumes and saves Electron tracks to subfolder', async () => {
    const tracks: TrackDownloadMeta[] = [1, 2, 3, 4, 5].map((n) => ({
      trackId: String(n),
      title: `Track ${n}`,
      artist: 'Tester',
      album: 'Album',
      year: '2026',
      coverUri: '',
    }));

    const cache = new StreamInfoCache();
    for (const t of tracks) {
      cache.set({
        trackId: t.trackId,
        url: `https://s1.storage.yandex.net/${t.trackId}.flac`,
        codec: 'flac',
        bitrate: 1411,
        quality: 'lossless',
      });
    }

    const fetchMock = vi.fn<typeof fetch>().mockImplementation(async () => {
      return new Response(new Uint8Array([0x66, 0x4c, 0x61, 0x43]), { status: 200 });
    });

    // 1. Extension chunked ZIP (chunkSize = 2 -> 3 ZIP volumes)
    const zipDownloads: Array<{ fileName: string; size: number }> = [];
    await startBatchDownload(
      'My Playlist',
      tracks,
      { platform: createMockPlatform('extension'), cache, fetchFn: fetchMock },
      {
        chunkSize: 2,
        interTrackDelayMs: 0,
        chunkFlushDelayMs: 0,
        autoDismissMs: 0,
        onTriggerZipDownload: (blob, fileName) => zipDownloads.push({ fileName, size: blob.size }),
      },
    );

    expect(zipDownloads.map((z) => z.fileName)).toEqual([
      'My Playlist (Часть 1 из 3).zip',
      'My Playlist (Часть 2 из 3).zip',
      'My Playlist (Часть 3 из 3).zip',
    ]);
    expect(batchQueueSignal.value?.completed).toBe(5);
    expect(batchQueueSignal.value?.failed).toBe(0);

    // 2. Electron native subfolder batch
    disposeBatchQueue();
    const electronPlatform = createMockPlatform('electron');
    await startBatchDownload(
      'Desktop Album',
      tracks.slice(0, 2),
      { platform: electronPlatform, cache, fetchFn: fetchMock },
      { interTrackDelayMs: 0, autoDismissMs: 0 },
    );

    expect(electronPlatform.files.downloadTrackNative).toHaveBeenCalledTimes(2);
    expect(electronPlatform.files.downloadTrackNative).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        metadata: expect.objectContaining({
          subFolder: 'Desktop Album',
          isBatch: true,
          trackIndex: 1,
          autoOpenFolder: false,
        }),
      }),
    );

    // 3. Cancellation produces partial ZIP on Extension
    disposeBatchQueue();
    const partialZips: string[] = [];
    let callCount = 0;
    const cancelFetch = vi.fn<typeof fetch>().mockImplementation(async () => {
      callCount++;
      if (callCount === 1) {
        cancelBatchDownload();
      }
      return new Response(new Uint8Array([1, 2, 3]), { status: 200 });
    });

    await startBatchDownload(
      'Cancel Test',
      tracks.slice(0, 3),
      { platform: createMockPlatform('extension'), cache, fetchFn: cancelFetch },
      {
        chunkSize: 50,
        interTrackDelayMs: 0,
        chunkFlushDelayMs: 0,
        autoDismissMs: 0,
        onTriggerZipDownload: (_blob, name) => partialZips.push(name),
      },
    );

    expect(partialZips).toEqual(['Cancel Test (прервано).zip']);
    expect(batchQueueSignal.value?.cancelled).toBe(true);
  });
});
