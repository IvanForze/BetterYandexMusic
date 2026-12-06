import type { PlatformBridge } from '@bym/platform';
import type { NetFetchRequest, NetFetchResponse } from '@bym/types';
import * as ymBridge from '@bym/ym-bridge';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  SoundCloudClient,
  isHlsPlaylistUrl,
  parseM3u8SegmentUrls,
  selectPreferredTranscoding,
} from './api.ts';
import {
  buildMultipartFileBody,
  decodeBase64ToBytes,
  embedMp4Metadata,
  encodeBytesToBase64,
  encodeSynchsafe,
  generateId3v23Tag,
  prependId3Tag,
} from './id3.ts';
import { BETTER_YM_PLAYLIST_TITLE, SoundCloudTrackImporter } from './importer.ts';
import { formatPlaybackCount, formatTrackDurationMs } from './state.ts';
import type { SoundCloudTrack } from './types.ts';

function createMockPlatform(
  fetchImpl: (req: NetFetchRequest) => Promise<NetFetchResponse>,
): PlatformBridge {
  return {
    kind: 'extension',
    net: {
      fetch: vi.fn(fetchImpl),
    },
    storage: {
      get: vi.fn(),
      set: vi.fn(),
      remove: vi.fn(),
    },
    files: {
      selectDirectory: vi.fn(),
      showSaveDialog: vi.fn(),
      getDefaultDownloadDir: vi.fn(),
      openDirectory: vi.fn(),
      downloadTrackNative: vi.fn(),
      saveWrappedBackup: vi.fn(),
    },
    auth: {
      getYmOAuthToken: vi.fn(async () => null),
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
    getAppInfo: vi.fn(async () => ({ version: '1.4.1', platform: 'extension' as const })),
    emit: vi.fn(),
    on: vi.fn(() => () => {}),
    dispose: vi.fn(),
  };
}

describe('soundcloud/id3', () => {
  it('round-trips binary buffers through base64', () => {
    const sample = new Uint8Array([0, 1, 2, 127, 128, 254, 255, 73, 68, 51]);
    const b64 = encodeBytesToBase64(sample);
    expect(decodeBase64ToBytes(b64)).toEqual(sample);
  });

  it('builds a valid ID3v2.3 tag with TIT2, TPE1, and APIC frames', () => {
    const fakeJpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
    const tag = generateId3v23Tag('Привет Track', 'Artist Name', fakeJpeg, 'image/jpeg');

    // Header: "ID3", version 3, rev 0, flags 0
    expect(String.fromCharCode(tag[0] ?? 0, tag[1] ?? 0, tag[2] ?? 0)).toBe('ID3');
    expect(tag[3]).toBe(3);
    expect(tag[4]).toBe(0);
    expect(tag[5]).toBe(0);

    const payloadSize = tag.length - 10;
    expect(Array.from(tag.slice(6, 10))).toEqual(encodeSynchsafe(payloadSize));

    const ascii = new TextDecoder('latin1').decode(tag);
    expect(ascii).toContain('TIT2');
    expect(ascii).toContain('TPE1');
    expect(ascii).toContain('APIC');
    expect(ascii).toContain('image/jpeg');
  });

  it('prepends ID3 tag cleanly and strips any previous ID3v2 header', () => {
    const rawMp3 = new Uint8Array([0xff, 0xfb, 0x90, 0x64]);
    const withOldTag = prependId3Tag(rawMp3, 'Old', 'OldArtist', null);
    const combined = prependId3Tag(withOldTag, 'New Song', 'New Artist', null);
    const ascii = new TextDecoder('latin1').decode(combined);
    expect(ascii.split('ID3').length - 1).toBe(1);
    expect(combined.slice(combined.length - rawMp3.length)).toEqual(rawMp3);
  });

  it('embeds title, artist, and JPEG/PNG cover art into MP4 moov/udta/meta/ilst', () => {
    // Minimal fMP4: [ftyp(16)][moov(16)][moof(12)]
    const ftyp = new Uint8Array([0, 0, 0, 16, 0x66, 0x74, 0x79, 0x70, 0, 0, 0, 0, 0, 0, 0, 0]);
    const moov = new Uint8Array([
      0, 0, 0, 16, 0x6d, 0x6f, 0x6f, 0x76, 0, 0, 0, 8, 0x66, 0x72, 0x65, 0x65,
    ]);
    const moof = new Uint8Array([0, 0, 0, 12, 0x6d, 0x6f, 0x6f, 0x66, 1, 2, 3, 4]);
    const input = new Uint8Array(ftyp.length + moov.length + moof.length);
    input.set(ftyp, 0);
    input.set(moov, ftyp.length);
    input.set(moof, ftyp.length + moov.length);

    const fakeJpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0xaa, 0xbb]);
    const tagged = embedMp4Metadata(input, 'Caramel', 'PHARAOH', fakeJpeg, 'image/jpeg');

    // ftyp stays at byte 0
    expect(tagged.slice(4, 8)).toEqual(new Uint8Array([0x66, 0x74, 0x79, 0x70]));
    // moof stays intact at the end
    expect(tagged.slice(tagged.length - moof.length)).toEqual(moof);

    // moov size header updated to cover udta box
    const newMoovSize =
      (((tagged[16] ?? 0) << 24) |
        ((tagged[17] ?? 0) << 16) |
        ((tagged[18] ?? 0) << 8) |
        (tagged[19] ?? 0)) >>>
      0;
    expect(newMoovSize).toBe(tagged.length - ftyp.length - moof.length);

    const ascii = new TextDecoder('latin1').decode(tagged);
    expect(ascii).toContain('udta');
    expect(ascii).toContain('meta');
    expect(ascii).toContain('mdir');
    expect(ascii).toContain('ilst');
    expect(ascii).toContain('Caramel');
    expect(ascii).toContain('PHARAOH');
    expect(ascii).toContain('covr');
  });

  it('preserves existing multi-artist ©ART atom in MP4 while adding covr cover art', () => {
    // First create an MP4 that already has official multi-artist ©ART + ©nam without cover art
    const ftyp = new Uint8Array([0, 0, 0, 16, 0x66, 0x74, 0x79, 0x70, 0, 0, 0, 0, 0, 0, 0, 0]);
    const moov = new Uint8Array([0, 0, 0, 8, 0x6d, 0x6f, 0x6f, 0x76]);
    const base = new Uint8Array(ftyp.length + moov.length);
    base.set(ftyp, 0);
    base.set(moov, ftyp.length);

    const withOfficialTags = embedMp4Metadata(base, 'Caramel', 'PHARAOH, FrozenGangBeatz', null);
    const fakeJpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x11, 0x22]);
    // Now run embedMp4Metadata with channel-only fallback artist "PHARAOH" + cover art
    const merged = embedMp4Metadata(withOfficialTags, 'Caramel', 'PHARAOH', fakeJpeg, 'image/jpeg');

    const ascii = new TextDecoder('latin1').decode(merged);
    expect(ascii).toContain('PHARAOH, FrozenGangBeatz');
    expect(ascii).toContain('covr');
    // Must not duplicate udta boxes
    expect(ascii.split('udta').length - 1).toBe(1);
  });

  it('builds a valid multipart/form-data payload with sanitized filename', () => {
    const fileBytes = new Uint8Array([0xde, 0xad, 0xbe, 0xef]);
    const mp = buildMultipartFileBody(
      'file',
      'soundcloud_123"\r\n.mp3',
      'audio/mpeg',
      fileBytes,
      'TestBoundary123',
    );
    expect(mp.contentType).toBe('multipart/form-data; boundary=TestBoundary123');
    const text = new TextDecoder('latin1').decode(mp.body);
    expect(text).toContain('--TestBoundary123\r\n');
    expect(text).toContain('name="file"; filename="soundcloud_123___.mp3"');
    expect(text).toContain('Content-Type: audio/mpeg\r\n\r\n');
    expect(text).toContain('\r\n--TestBoundary123--\r\n');
  });
});

describe('soundcloud/state formatting', () => {
  it('formats track durations and playback counts', () => {
    expect(formatTrackDurationMs(185_000)).toBe('3:05');
    expect(formatTrackDurationMs(60_000)).toBe('1:00');
    expect(formatTrackDurationMs(0)).toBe('');
    expect(formatPlaybackCount(2_450_000)).toBe('2.5M');
    expect(formatPlaybackCount(14_200)).toBe('14K');
    expect(formatPlaybackCount(512)).toBe('512');
    expect(formatPlaybackCount(0)).toBe('');
  });
});

describe('soundcloud/api', () => {
  it('prefers progressive MP3 over HLS and MP3 HLS over AAC HLS', () => {
    const hlsAac = {
      url: 'https://api-v2.soundcloud.com/hls-aac',
      preset: 'aac_160k',
      format: { protocol: 'hls', mime_type: 'audio/mp4; codecs="mp4a.40.2"' },
    };
    const hlsMp3 = {
      url: 'https://api-v2.soundcloud.com/hls-mp3',
      preset: 'mp3_1_0',
      format: { protocol: 'hls', mime_type: 'audio/mpeg' },
    };
    const prog = {
      url: 'https://api-v2.soundcloud.com/prog',
      preset: 'mp3_1_0',
      format: { protocol: 'progressive', mime_type: 'audio/mpeg' },
    };
    expect(selectPreferredTranscoding([hlsAac, hlsMp3, prog])).toEqual(prog);
    expect(selectPreferredTranscoding([hlsAac, hlsMp3])).toEqual(hlsMp3);
    expect(selectPreferredTranscoding([hlsAac])).toEqual(hlsAac);
    expect(selectPreferredTranscoding([])).toBeNull();
  });

  it('parses HLS M3U8 init map + segment URLs and ignores non-HTTPS entries', () => {
    const m3u8 = [
      '#EXTM3U',
      '#EXT-X-TARGETDURATION:10',
      '#EXT-X-MAP:URI="init.mp4"',
      '#EXTINF:10.0,',
      'https://playback.media-streaming.soundcloud.cloud/seg1.m4s',
      'seg2.m4s',
      'http://insecure.example/seg3.m4s',
      '#EXT-X-ENDLIST',
    ].join('\n');
    expect(
      parseM3u8SegmentUrls(
        m3u8,
        'https://playback.media-streaming.soundcloud.cloud/aac_160k/playlist.m3u8',
      ),
    ).toEqual([
      'https://playback.media-streaming.soundcloud.cloud/aac_160k/init.mp4',
      'https://playback.media-streaming.soundcloud.cloud/seg1.m4s',
      'https://playback.media-streaming.soundcloud.cloud/aac_160k/seg2.m4s',
    ]);
    expect(isHlsPlaylistUrl('https://cf-hls-media.sndcdn.com/playlist.m3u8')).toBe(true);
  });

  it('discovers client_id from SoundCloud homepage scripts and refreshes on 401', async () => {
    let clientIdVersion = 1;
    const platform = createMockPlatform(async (req) => {
      if (req.url === 'https://soundcloud.com/') {
        return {
          ok: true,
          status: 200,
          body: '<script src="https://a-v2.sndcdn.com/assets/app.js"></script>',
        };
      }
      if (req.url === 'https://a-v2.sndcdn.com/assets/app.js') {
        const id =
          clientIdVersion === 1
            ? 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA'
            : 'BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB';
        return { ok: true, status: 200, body: `var cfg={client_id:"${id}"};` };
      }
      if (req.url.includes('client_id=AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA')) {
        clientIdVersion = 2;
        return { ok: false, status: 401, body: '' };
      }
      if (req.url.includes('client_id=BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB')) {
        return {
          ok: true,
          status: 200,
          body: JSON.stringify({
            collection: [{ id: 42, title: 'Found Track', user: { username: 'DJ' } }],
          }),
        };
      }
      return { ok: false, status: 404, body: '' };
    });

    const client = new SoundCloudClient(platform);
    const tracks = await client.searchTracks('test query', 5);
    expect(tracks).toHaveLength(1);
    expect(tracks[0]?.id).toBe(42);
    expect(tracks[0]?.title).toBe('Found Track');
  });

  it('downloads and merges HLS segments into a single audio buffer', async () => {
    const seg1 = encodeBytesToBase64(new Uint8Array([1, 2, 3]));
    const seg2 = encodeBytesToBase64(new Uint8Array([4, 5]));
    const platform = createMockPlatform(async (req) => {
      if (req.url.endsWith('playlist.m3u8')) {
        return {
          ok: true,
          status: 200,
          body: '#EXTM3U\nhttps://cf-hls-media.sndcdn.com/s1.mp3\nhttps://cf-hls-media.sndcdn.com/s2.mp3',
        };
      }
      if (req.url.endsWith('s1.mp3')) {
        return { ok: true, status: 200, body: seg1, contentType: 'audio/mpeg' };
      }
      if (req.url.endsWith('s2.mp3')) {
        return { ok: true, status: 200, body: seg2, contentType: 'audio/mpeg' };
      }
      return { ok: false, status: 404, body: '' };
    });

    const client = new SoundCloudClient(platform);
    const audio = await client.fetchAudioBytes('https://cf-hls-media.sndcdn.com/playlist.m3u8');
    expect(audio.bytes).toEqual(new Uint8Array([1, 2, 3, 4, 5]));
    expect(audio.contentType).toBe('audio/mpeg');
  });

  it('falls back to next transcoding when preferred transcoding returns 404 and sends track_authorization', async () => {
    const requestedUrls: string[] = [];
    const platform = createMockPlatform(async (req) => {
      requestedUrls.push(req.url);
      if (req.url === 'https://soundcloud.com/') {
        return {
          ok: true,
          status: 200,
          body: '<script src="https://a-v2.sndcdn.com/assets/app.js"></script>',
        };
      }
      if (req.url === 'https://a-v2.sndcdn.com/assets/app.js') {
        return {
          ok: true,
          status: 200,
          body: 'client_id:"DDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDD"',
        };
      }
      if (req.url.includes('/hls-mp3')) {
        return { ok: false, status: 404, body: '' };
      }
      if (req.url.includes('/hls-aac')) {
        return {
          ok: true,
          status: 200,
          body: JSON.stringify({
            url: 'https://playback.media-streaming.soundcloud.cloud/aac_160k/playlist.m3u8',
          }),
        };
      }
      return { ok: false, status: 404, body: '' };
    });

    const client = new SoundCloudClient(platform);
    const streamUrl = await client.getStreamUrl({
      id: 99,
      title: 'Test Track',
      track_authorization: 'auth-token-123',
      media: {
        transcodings: [
          {
            url: 'https://api-v2.soundcloud.com/media/hls-aac',
            preset: 'aac_160k',
            format: { protocol: 'hls', mime_type: 'audio/mp4; codecs="mp4a.40.2"' },
          },
          {
            url: 'https://api-v2.soundcloud.com/media/hls-mp3',
            preset: 'mp3_1_0',
            format: { protocol: 'hls', mime_type: 'audio/mpeg' },
          },
        ],
      },
    });

    expect(streamUrl).toBe(
      'https://playback.media-streaming.soundcloud.cloud/aac_160k/playlist.m3u8',
    );
    expect(requestedUrls.some((u) => u.includes('track_authorization=auth-token-123'))).toBe(true);
  });
});

describe('soundcloud/importer', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(ymBridge, 'getYmUserId').mockReturnValue('12345');
    vi.spyOn(ymBridge, 'fetchUserPlaylists').mockResolvedValue([]);
  });

  it('finds existing BetterYandexMusic playlist and caches it', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          tabs: [
            {
              type: 'created_playlist_tab',
              items: [
                {
                  data: {
                    playlist: { uid: 12345, kind: 1007, title: BETTER_YM_PLAYLIST_TITLE },
                  },
                },
              ],
            },
          ],
        }),
        { status: 200 },
      ),
    );

    const platform = createMockPlatform(async () => ({ ok: true, status: 200, body: '' }));
    const importer = new SoundCloudTrackImporter(platform, new SoundCloudClient(platform));

    const first = await importer.getOrCreateBetterYmPlaylist('12345');
    const second = await importer.getOrCreateBetterYmPlaylist('12345');
    expect(first).toBe('12345:1007');
    expect(second).toBe('12345:1007');
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it('creates BetterYandexMusic playlist if missing and uploads tagged MP3', async () => {
    const netCalls: NetFetchRequest[] = [];
    const mp3Base64 = encodeBytesToBase64(new Uint8Array([0xff, 0xfb, 0x90, 0x00]));
    const jpgBase64 = encodeBytesToBase64(new Uint8Array([0xff, 0xd8, 0xff, 0xd9]));

    const platform = createMockPlatform(async (req) => {
      netCalls.push(req);
      if (req.url === 'https://soundcloud.com/') {
        return {
          ok: true,
          status: 200,
          body: '<script src="https://a-v2.sndcdn.com/assets/main.js"></script>',
        };
      }
      if (req.url === 'https://a-v2.sndcdn.com/assets/main.js') {
        return {
          ok: true,
          status: 200,
          body: 'client_id:"CCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCC"',
        };
      }
      if (req.url.startsWith('https://api-v2.soundcloud.com/media/stream')) {
        return {
          ok: true,
          status: 200,
          body: JSON.stringify({ url: 'https://cf-media.sndcdn.com/audio.mp3' }),
        };
      }
      if (req.url === 'https://cf-media.sndcdn.com/audio.mp3') {
        return { ok: true, status: 200, body: mp3Base64, contentType: 'audio/mpeg' };
      }
      if (req.url === 'https://i1.sndcdn.com/art-t500x500.jpg') {
        return { ok: true, status: 200, body: jpgBase64, contentType: 'image/jpeg' };
      }
      if (req.url === 'https://uploader1.dst.yandex.net/upload-target/xyz') {
        return { ok: true, status: 200, body: JSON.stringify({ result: 'CREATED' }) };
      }
      return { ok: false, status: 404, body: '' };
    });

    let coverUploadForm: FormData | null = null;
    const pageFetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.includes('playlists-liked-and-playlists-created')) {
        return new Response(
          JSON.stringify({ tabs: [{ type: 'created_playlist_tab', items: [] }] }),
          { status: 200 },
        );
      }
      if (url.includes('/playlists/create')) {
        return new Response(JSON.stringify({ kind: 2026 }), { status: 200 });
      }
      if (url === 'https://api.music.yandex.ru/users/12345/playlists/2026/cover/upload') {
        coverUploadForm = init?.body as FormData;
        return new Response(
          JSON.stringify({ playlistUuid: '118f117b-f36b-7caa-beb6-5ebf593a1afa', kind: 2026 }),
          { status: 200 },
        );
      }
      if (url.includes('/playlist/118f117b-f36b-7caa-beb6-5ebf593a1afa')) {
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }
      if (url.includes('/loader/upload-url')) {
        return new Response(
          JSON.stringify({
            'post-target': 'https://uploader1.dst.yandex.net:443/upload-target/xyz',
            'ugc-track-id': 'ugc-999',
          }),
          { status: 200 },
        );
      }
      if (url === 'https://uploader1.dst.yandex.net/upload-target/xyz') {
        // Simulate CORS failure on direct upload so proxy fallback is exercised
        throw new TypeError('Failed to fetch');
      }
      if (url === 'https://api.music.yandex.ru/tracks') {
        return new Response(
          JSON.stringify([{ id: 'ugc-999', available: true, state: 'playable' }]),
          { status: 200 },
        );
      }
      return new Response('Not found', { status: 404 });
    });

    const client = new SoundCloudClient(platform);
    const fakeCoverPng = new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], {
      type: 'image/png',
    });
    const importer = new SoundCloudTrackImporter(platform, client, async () => fakeCoverPng, 0);
    const track: SoundCloudTrack = {
      id: 777,
      title: 'My SC Track',
      artwork_url: 'https://i1.sndcdn.com/art-large.jpg',
      user: { username: 'SC Artist' },
      media: {
        transcodings: [
          {
            url: 'https://api-v2.soundcloud.com/media/stream',
            format: { protocol: 'progressive' },
          },
        ],
      },
    };

    const result = await importer.importTrack(track);
    expect(result).toEqual({ ugcTrackId: 'ugc-999', playlistId: '12345:2026' });

    // Newly created BetterYandexMusic playlist must receive the BetterYandexMusic cover upload
    expect(pageFetchSpy).toHaveBeenCalledWith(
      'https://api.music.yandex.ru/users/12345/playlists/2026/cover/upload',
      expect.objectContaining({ method: 'POST', credentials: 'include' }),
    );
    const uploadedCover = (coverUploadForm as FormData | null)?.get('image') as File | null;
    expect(uploadedCover).toBeTruthy();
    expect(uploadedCover?.name).toBe('BetterYandexMusic.png');

    const uploadCall = netCalls.find((c) => c.url.includes('uploader1.dst.yandex.net'));
    expect(uploadCall).toBeDefined();
    expect(uploadCall?.method).toBe('POST');
    expect(uploadCall?.headers?.['Content-Type']).toContain('multipart/form-data; boundary=');
    expect(uploadCall?.bodyBase64).toBeTruthy();

    const uploadedRaw = new TextDecoder('latin1').decode(
      decodeBase64ToBytes(uploadCall?.bodyBase64 ?? ''),
    );
    expect(uploadedRaw).toContain('filename="soundcloud_777.mp3"');
    expect(uploadedRaw).toContain('ID3');
    expect(uploadedRaw).toContain('APIC');

    expect(pageFetchSpy).toHaveBeenCalledWith(
      'https://api.music.yandex.ru/tracks',
      expect.objectContaining({ method: 'POST', credentials: 'include' }),
    );
  });

  it('uploads AAC/fMP4 HLS tracks as .m4a with MP4 iTunes metadata + cover art and no ID3 before ftyp', async () => {
    // Minimal fMP4 init segment: [ftyp(8)][moov(8)]
    const initMp4 = new Uint8Array([
      0,
      0,
      0,
      8,
      0x66,
      0x74,
      0x79,
      0x70, // ftyp
      0,
      0,
      0,
      8,
      0x6d,
      0x6f,
      0x6f,
      0x76, // moov
    ]);
    const fakeJpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
    const platform = createMockPlatform(async (req) => {
      if (req.url === 'https://soundcloud.com/') {
        return {
          ok: true,
          status: 200,
          body: '<script src="https://a-v2.sndcdn.com/assets/main.js"></script>',
        };
      }
      if (req.url === 'https://a-v2.sndcdn.com/assets/main.js') {
        return { ok: true, status: 200, body: 'client_id:"EEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEE"' };
      }
      if (req.url.startsWith('https://api-v2.soundcloud.com/media/aac')) {
        return {
          ok: true,
          status: 200,
          body: JSON.stringify({
            url: 'https://playback.media-streaming.soundcloud.cloud/aac_160k/playlist.m3u8',
          }),
        };
      }
      if (req.url.endsWith('playlist.m3u8')) {
        return {
          ok: true,
          status: 200,
          body: '#EXTM3U\n#EXT-X-MAP:URI="init.mp4"\nseg1.m4s',
        };
      }
      if (req.url.endsWith('init.mp4')) {
        return { ok: true, status: 200, body: encodeBytesToBase64(initMp4) };
      }
      if (req.url.endsWith('seg1.m4s')) {
        return { ok: true, status: 200, body: encodeBytesToBase64(new Uint8Array([1, 2, 3, 4])) };
      }
      if (req.url === 'https://i1.sndcdn.com/caramel-t500x500.jpg') {
        return {
          ok: true,
          status: 200,
          body: encodeBytesToBase64(fakeJpeg),
          contentType: 'image/jpeg',
        };
      }
      return { ok: false, status: 404, body: '' };
    });

    let capturedUploadForm: FormData | null = null;
    let requestedPath = '';
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.includes('playlists-liked-and-playlists-created')) {
        return new Response(
          JSON.stringify({
            tabs: [
              {
                type: 'created_playlist_tab',
                items: [
                  {
                    data: {
                      playlist: { uid: 12345, kind: 1005, title: BETTER_YM_PLAYLIST_TITLE },
                    },
                  },
                ],
              },
            ],
          }),
          { status: 200 },
        );
      }
      if (url.includes('/loader/upload-url')) {
        requestedPath = new URL(url).searchParams.get('path') ?? '';
        return new Response(
          JSON.stringify({
            'post-target': 'https://music-loader-61.doz.music.yandex.ru:443/upload-target/abc',
            'ugc-track-id': 'ugc-aac-1',
          }),
          { status: 200 },
        );
      }
      if (url === 'https://music-loader-61.doz.music.yandex.ru/upload-target/abc') {
        capturedUploadForm = init?.body as FormData;
        return new Response(JSON.stringify({ result: 'CREATED' }), { status: 201 });
      }
      if (url === 'https://api.music.yandex.ru/tracks') {
        return new Response(
          JSON.stringify([{ id: 'ugc-aac-1', available: true, state: 'playable' }]),
          { status: 200 },
        );
      }
      return new Response('Not found', { status: 404 });
    });

    const client = new SoundCloudClient(platform);
    const importer = new SoundCloudTrackImporter(platform, client);
    const res = await importer.importTrack({
      id: 888,
      title: 'Caramel',
      artwork_url: 'https://i1.sndcdn.com/caramel-large.jpg',
      user: { username: 'PHARAOH' },
      media: {
        transcodings: [
          {
            url: 'https://api-v2.soundcloud.com/media/aac',
            preset: 'aac_160k',
            format: { protocol: 'hls', mime_type: 'audio/mp4; codecs="mp4a.40.2"' },
          },
        ],
      },
    });

    expect(res).toEqual({ ugcTrackId: 'ugc-aac-1', playlistId: '12345:1005' });
    expect(requestedPath).toBe('soundcloud_888.m4a');
    const uploadedFile = (capturedUploadForm as FormData | null)?.get('file') as File | null;
    expect(uploadedFile).toBeTruthy();
    const uploadedBytes = new Uint8Array(await (uploadedFile as File).arrayBuffer());
    // Must start with ftyp header (NO ID3 bytes prepended!) and contain MP4 covr/title/artist
    expect(uploadedBytes.slice(4, 8)).toEqual(new Uint8Array([0x66, 0x74, 0x79, 0x70]));
    const uploadedAscii = new TextDecoder('latin1').decode(uploadedBytes);
    expect(uploadedAscii).toContain('covr');
    expect(uploadedAscii).toContain('Caramel');
    expect(uploadedAscii).toContain('PHARAOH');
  });

  it('retries with a fresh upload-url ticket when the first music-loader upload resets', async () => {
    const mp3Base64 = encodeBytesToBase64(new Uint8Array([0xff, 0xfb, 0x90, 0x00]));
    const platform = createMockPlatform(async (req) => {
      if (req.url === 'https://soundcloud.com/') {
        return {
          ok: true,
          status: 200,
          body: '<script src="https://a-v2.sndcdn.com/assets/main.js"></script>',
        };
      }
      if (req.url === 'https://a-v2.sndcdn.com/assets/main.js') {
        return { ok: true, status: 200, body: 'client_id:"FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF"' };
      }
      if (req.url.startsWith('https://api-v2.soundcloud.com/media/stream')) {
        return {
          ok: true,
          status: 200,
          body: JSON.stringify({ url: 'https://cf-media.sndcdn.com/retry.mp3' }),
        };
      }
      if (req.url === 'https://cf-media.sndcdn.com/retry.mp3') {
        return { ok: true, status: 200, body: mp3Base64, contentType: 'audio/mpeg' };
      }
      // Proxy fallback on first consumed ticket also fails
      return { ok: false, status: 502, body: 'Bad Gateway' };
    });

    let uploadUrlAttempt = 0;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('playlists-liked-and-playlists-created')) {
        return new Response(
          JSON.stringify({
            tabs: [
              {
                type: 'created_playlist_tab',
                items: [
                  {
                    data: {
                      playlist: { uid: 12345, kind: 1007, title: BETTER_YM_PLAYLIST_TITLE },
                    },
                  },
                ],
              },
            ],
          }),
          { status: 200 },
        );
      }
      if (url.includes('/loader/upload-url')) {
        uploadUrlAttempt++;
        return new Response(
          JSON.stringify({
            'post-target': `https://music-loader-${uploadUrlAttempt}.doz.music.yandex.ru:443/upload-target/ticket-${uploadUrlAttempt}`,
            'ugc-track-id': `ugc-retry-${uploadUrlAttempt}`,
          }),
          { status: 200 },
        );
      }
      if (url.includes('/upload-target/ticket-1')) {
        throw new TypeError('Failed to fetch');
      }
      if (url.includes('/upload-target/ticket-2')) {
        return new Response(JSON.stringify({ result: 'CREATED' }), { status: 201 });
      }
      if (url === 'https://api.music.yandex.ru/tracks') {
        return new Response(
          JSON.stringify([{ id: 'ugc-retry-2', available: true, state: 'playable' }]),
          { status: 200 },
        );
      }
      return new Response('Not found', { status: 404 });
    });

    const importer = new SoundCloudTrackImporter(
      platform,
      new SoundCloudClient(platform),
      async () => null,
      0,
    );
    const res = await importer.importTrack({
      id: 555,
      title: 'Retry Track',
      user: { username: 'Artist' },
      media: {
        transcodings: [
          {
            url: 'https://api-v2.soundcloud.com/media/stream',
            format: { protocol: 'progressive', mime_type: 'audio/mpeg' },
          },
        ],
      },
    });

    expect(uploadUrlAttempt).toBe(2);
    expect(res).toEqual({ ugcTrackId: 'ugc-retry-2', playlistId: '12345:1007' });
  });
});
