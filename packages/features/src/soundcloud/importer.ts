import type { PlatformBridge } from '@bym/platform';
import { fetchUserPlaylists, getUserNumericUidFromRuntime, getYmUserId } from '@bym/ym-bridge';
import type { SoundCloudClient } from './api.ts';
import {
  buildMultipartFileBody,
  embedMp4Metadata,
  encodeBytesToBase64,
  prependId3Tag,
} from './id3.ts';
import { renderBymCoverPngBlob } from './playlist-cover.ts';
import type { SoundCloudTrack } from './types.ts';

export const BETTER_YM_PLAYLIST_TITLE = 'BetterYandexMusic';

interface LandingPlaylistTab {
  type?: string;
  items?: Array<{
    data?: {
      playlist?: {
        uid?: number | string;
        kind?: number | string;
        playlistUuid?: string;
        title?: string;
      };
    };
  }>;
}

interface UploadUrlResponse {
  'post-target'?: string;
  'ugc-track-id'?: string;
  result?: {
    'post-target'?: string;
    'ugc-track-id'?: string;
  };
}

interface UgcTrackStatusItem {
  id?: string;
  state?: string;
  available?: boolean;
}

interface CachedPlaylistInfo {
  uid: string;
  playlistId: string;
  playlistUuid?: string;
}

function buildYmApiHeaders(uid: string): Record<string, string> {
  return {
    'x-yandex-music-client': 'YandexMusicWebNext/1.0.0',
    'x-yandex-music-multi-auth-user-id': uid,
    'x-yandex-music-without-invocation-info': '1',
    'x-requested-with': 'XMLHttpRequest',
  };
}

function extractUidFromCookies(): string | null {
  try {
    const cookies = document.cookie || '';
    const match =
      cookies.match(/Session_id=[\w.:\-|]+?(\d+)\./) ?? cookies.match(/L=[\w.:\-|]+?\.(\d+)\./);
    return match?.[1] ?? null;
  } catch {
    return null;
  }
}

export async function resolveYandexUserUid(): Promise<string> {
  const fromRuntime = getYmUserId() ?? getUserNumericUidFromRuntime();
  if (fromRuntime) return String(fromRuntime);

  const win = window as unknown as { Mu?: { adapter?: { uid?: string | number } } };
  if (win.Mu?.adapter?.uid) {
    return String(win.Mu.adapter.uid);
  }

  const fromCookie = extractUidFromCookies();
  if (fromCookie) return fromCookie;

  try {
    const statusRes = await fetch('https://api.music.yandex.ru/account/status', {
      credentials: 'include',
    });
    if (statusRes.ok) {
      const data = (await statusRes.json()) as {
        result?: { account?: { uid?: number | string }; uid?: number | string };
        account?: { uid?: number | string };
      };
      const uid = data.result?.account?.uid ?? data.result?.uid ?? data.account?.uid;
      if (uid) return String(uid);
    }
  } catch {
    // Fall through to error
  }

  throw new Error('Не удалось получить UID пользователя Яндекс Музыки');
}

export class SoundCloudTrackImporter {
  private readonly platform: PlatformBridge;
  private readonly api: SoundCloudClient;
  private readonly createCoverBlob: () => Promise<Blob | null>;
  private readonly retryDelayMs: number;
  private cachedPlaylist: CachedPlaylistInfo | null = null;
  private justCreatedPlaylist = false;

  constructor(
    platform: PlatformBridge,
    api: SoundCloudClient,
    createCoverBlob: () => Promise<Blob | null> = () => renderBymCoverPngBlob(512),
    retryDelayMs = 800,
  ) {
    this.platform = platform;
    this.api = api;
    this.createCoverBlob = createCoverBlob;
    this.retryDelayMs = retryDelayMs;
  }

  clearPlaylistCache(): void {
    this.cachedPlaylist = null;
  }

  /**
   * Finds the user's "BetterYandexMusic" playlist or creates a new public one if missing.
   * Returns `"<uid>:<kind>"`.
   */
  async getOrCreateBetterYmPlaylist(uid: string): Promise<string> {
    if (this.cachedPlaylist && this.cachedPlaylist.uid === uid) {
      return this.cachedPlaylist.playlistId;
    }

    const headers = buildYmApiHeaders(uid);

    // 1. Primary lookup: collection landing block (matches native Yandex Music collection request)
    try {
      const res = await fetch(
        'https://api.music.yandex.ru/landing-blocks/collection/playlists-liked-and-playlists-created?count=100',
        { headers, credentials: 'include' },
      );
      if (res.ok) {
        const data = (await res.json()) as {
          tabs?: LandingPlaylistTab[];
          result?: { tabs?: LandingPlaylistTab[] };
        };
        const tabs = data.tabs ?? data.result?.tabs ?? [];
        const createdTab = tabs.find((t) => t.type === 'created_playlist_tab');
        const found = createdTab?.items?.find(
          (item) => item.data?.playlist?.title === BETTER_YM_PLAYLIST_TITLE,
        );
        const playlist = found?.data?.playlist;
        if (playlist?.uid && playlist?.kind) {
          const playlistId = `${playlist.uid}:${playlist.kind}`;
          this.cachedPlaylist = { uid, playlistId, playlistUuid: playlist.playlistUuid };
          return playlistId;
        }
      }
    } catch {
      // Fallback to direct playlists/list API below
    }

    // 2. Fallback lookup via user playlists list (prevents creating duplicates if landing-blocks misses it)
    try {
      const playlists = await fetchUserPlaylists();
      const existing = playlists.find((pl) => pl.title === BETTER_YM_PLAYLIST_TITLE);
      if (existing?.kind) {
        const playlistId = `${uid}:${existing.kind}`;
        this.cachedPlaylist = { uid, playlistId };
        return playlistId;
      }
    } catch {
      // Proceed to creation
    }

    // 3. Create "BetterYandexMusic" playlist if it does not exist
    const createRes = await fetch(
      `https://api.music.yandex.ru/users/${encodeURIComponent(uid)}/playlists/create?visibility=public&title=${encodeURIComponent(BETTER_YM_PLAYLIST_TITLE)}`,
      {
        method: 'POST',
        headers,
        credentials: 'include',
      },
    );
    if (!createRes.ok) {
      throw new Error(`Не удалось создать плейлист BetterYandexMusic (HTTP ${createRes.status})`);
    }
    const createData = (await createRes.json()) as {
      kind?: number | string;
      playlistUuid?: string;
      result?: { kind?: number | string; playlistUuid?: string };
    };
    const createdKind = createData.kind ?? createData.result?.kind;
    if (!createdKind) {
      throw new Error('Некорректный ответ при создании плейлиста BetterYandexMusic');
    }

    const playlistId = `${uid}:${createdKind}`;
    let playlistUuid = createData.playlistUuid ?? createData.result?.playlistUuid;

    // Upload BetterYandexMusic app icon as cover for the newly created playlist
    const uploadedUuid = await this.uploadDefaultPlaylistCover(uid, String(createdKind), headers);
    if (uploadedUuid) {
      playlistUuid = uploadedUuid;
    }

    this.cachedPlaylist = {
      uid,
      playlistId,
      playlistUuid,
    };
    this.justCreatedPlaylist = true;
    return playlistId;
  }

  private async uploadDefaultPlaylistCover(
    uid: string,
    kind: string,
    headers: Record<string, string>,
  ): Promise<string | undefined> {
    try {
      const coverBlob = await this.createCoverBlob();
      if (!coverBlob) return undefined;

      const uploadUrl = `https://api.music.yandex.ru/users/${encodeURIComponent(uid)}/playlists/${encodeURIComponent(kind)}/cover/upload`;

      // Yandex Music playlist cover endpoint expects multipart FormData (`image`, with `file` fallback)
      for (const fieldName of ['image', 'file'] as const) {
        const formData = new FormData();
        const coverFile = new File([coverBlob], 'BetterYandexMusic.png', { type: 'image/png' });
        formData.append(fieldName, coverFile);

        const res = await fetch(uploadUrl, {
          method: 'POST',
          headers,
          body: formData,
          credentials: 'include',
        });

        if (res.ok) {
          try {
            const data = (await res.json()) as {
              playlistUuid?: string;
              result?: { playlistUuid?: string };
            };
            return data.playlistUuid ?? data.result?.playlistUuid;
          } catch {
            return undefined;
          }
        }

        if (res.status !== 400 && res.status !== 422) {
          console.warn(`[BYM SoundCloud] Playlist cover upload returned HTTP ${res.status}`);
          return undefined;
        }
      }
    } catch (err) {
      console.warn(
        '[BYM SoundCloud] Failed to upload default playlist cover:',
        err instanceof Error ? err.message : String(err),
      );
    }
    return undefined;
  }

  /**
   * Imports a SoundCloud track into the user's "BetterYandexMusic" UGC playlist.
   * - For MP3 streams: embeds ID3v2.3 tags (title, artist, 500x500 cover art) and uploads as `.mp3`.
   * - For AAC/fMP4 streams: keeps valid MP4 container intact (no ID3 before `ftyp`) and uploads as `.m4a`.
   * - Uploads directly to Yandex's CORS-enabled upload target first (matching native YM upload),
   *   falling back to PlatformBridge proxy if blocked by CSP/CORS.
   */
  async importTrack(track: SoundCloudTrack): Promise<{ ugcTrackId: string; playlistId: string }> {
    const uid = await resolveYandexUserUid();
    const playlistId = await this.getOrCreateBetterYmPlaylist(uid);

    // 1. Download SoundCloud stream first so we know exact container format (MP3 vs M4A)
    const streamUrl = await this.api.getStreamUrl(track);
    if (!streamUrl) {
      throw new Error('Не удалось получить аудиопоток трека');
    }

    const { bytes: rawAudioBytes, contentType: audioContentType } =
      await this.api.fetchAudioBytes(streamUrl);
    const isMp4 = audioContentType.toLowerCase().includes('mp4');

    const safeId = String(track.id).replace(/[^a-zA-Z0-9_-]/g, '');
    const ext = isMp4 ? 'm4a' : 'mp3';
    const mimeType = isMp4 ? 'audio/mp4' : 'audio/mpeg';
    const filename = `soundcloud_${safeId}.${ext}`;

    let imageBytes: Uint8Array | null = null;
    let imageMime = 'image/jpeg';
    const rawArtUrl = track.artwork_url || track.user?.avatar_url || '';
    if (rawArtUrl) {
      try {
        const hiResArtUrl = rawArtUrl.replace('-large', '-t500x500');
        const img = await this.api.fetchBinaryBytes(hiResArtUrl, 20_000);
        imageBytes = img.bytes;
        imageMime = img.contentType.startsWith('image/') ? img.contentType : 'image/jpeg';
      } catch {
        // Cover art is optional
      }
    }

    const resolvedArtist =
      track.publisher_metadata?.artist?.trim() || track.user?.username?.trim() || '';

    const finalAudioBytes = isMp4
      ? embedMp4Metadata(rawAudioBytes, track.title, resolvedArtist, imageBytes, imageMime)
      : prependId3Tag(rawAudioBytes, track.title, resolvedArtist, imageBytes, imageMime);

    // 2. Request Yandex Music UGC upload target & upload file.
    // Newly created playlists (especially right after cover/upload) or cold music-loader nodes
    // can occasionally reset the first upload connection; brief settling + fresh upload-url retry
    // handles this transparently on the first click.
    if (this.justCreatedPlaylist) {
      this.justCreatedPlaylist = false;
      if (this.retryDelayMs > 0) {
        await new Promise((resolve) => setTimeout(resolve, this.retryDelayMs));
      }
    }

    const headers = buildYmApiHeaders(uid);
    const ugcTrackId = await this.requestAndUploadWithRetry(
      uid,
      playlistId,
      filename,
      mimeType,
      finalAudioBytes,
      headers,
    );

    // 3. Register & poll `/tracks` until Yandex finishes processing (`playable`)
    await this.registerAndWaitForPlayable(ugcTrackId, headers);

    // 4. Refresh playlist cache if UUID is known
    const playlistUuid = this.cachedPlaylist?.playlistUuid;
    if (playlistUuid) {
      void fetch(
        `https://api.music.yandex.ru/playlist/${encodeURIComponent(playlistUuid)}?resumeStream=false&richTracks=false`,
        { headers, credentials: 'include' },
      ).catch(() => {});
    }

    return { ugcTrackId, playlistId };
  }

  private async requestAndUploadWithRetry(
    uid: string,
    playlistId: string,
    filename: string,
    mimeType: string,
    fileBytes: Uint8Array,
    headers: Record<string, string>,
  ): Promise<string> {
    const maxAttempts = 2;
    let lastError: unknown = null;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        const uploadUrlRes = await fetch(
          `https://api.music.yandex.ru/loader/upload-url?uid=${encodeURIComponent(uid)}&playlist-id=${encodeURIComponent(playlistId)}&path=${encodeURIComponent(filename)}`,
          {
            method: 'POST',
            headers,
            credentials: 'include',
          },
        );
        if (!uploadUrlRes.ok) {
          throw new Error(`Не удалось получить URL загрузки (HTTP ${uploadUrlRes.status})`);
        }

        const uploadUrlData = (await uploadUrlRes.json()) as UploadUrlResponse;
        const postTarget = uploadUrlData['post-target'] ?? uploadUrlData.result?.['post-target'];
        const ugcTrackId = uploadUrlData['ugc-track-id'] ?? uploadUrlData.result?.['ugc-track-id'];
        if (!postTarget || !ugcTrackId) {
          throw new Error('Неверный ответ загрузчика Яндекс Музыки');
        }

        const cleanPostTarget = postTarget.replace(':443/', '/');
        await this.uploadAudioFile(cleanPostTarget, filename, mimeType, fileBytes);
        return ugcTrackId;
      } catch (err) {
        lastError = err;
        if (attempt < maxAttempts && this.retryDelayMs > 0) {
          await new Promise((resolve) => setTimeout(resolve, this.retryDelayMs));
        }
      }
    }

    throw lastError instanceof Error
      ? lastError
      : new Error('Не удалось загрузить файл на сервер Яндекс Музыки');
  }

  private async uploadAudioFile(
    cleanPostTarget: string,
    filename: string,
    mimeType: string,
    fileBytes: Uint8Array,
  ): Promise<void> {
    // Primary path: direct CORS POST from https://music.yandex.ru (matches native YM upload button)
    try {
      const formData = new FormData();
      const blob = new Blob([fileBytes.buffer as ArrayBuffer], { type: mimeType });
      formData.append('file', blob, filename);

      const directRes = await fetch(cleanPostTarget, {
        method: 'POST',
        body: formData,
        credentials: 'omit',
      });

      if (directRes.status === 200 || directRes.status === 201) {
        return;
      }

      throw new Error(`Загрузка файла вернула HTTP ${directRes.status}`);
    } catch (directErr) {
      // Fallback path: upload via privileged PlatformBridge proxy (handles CSP/CORS or Electron)
      const multipart = buildMultipartFileBody('file', filename, mimeType, fileBytes);
      const bodyBase64 = encodeBytesToBase64(multipart.body);

      const maxRetries = 2;
      let lastProxyErr: unknown = directErr;

      for (let attempt = 1; attempt <= maxRetries; attempt++) {
        try {
          const proxyRes = await this.platform.net.fetch({
            url: cleanPostTarget,
            method: 'POST',
            headers: { 'Content-Type': multipart.contentType },
            bodyBase64,
            responseType: 'text',
            timeoutMs: 60_000,
          });

          if (proxyRes.status === 200 || proxyRes.status === 201) {
            return;
          }
          lastProxyErr = new Error(`Загрузка через прокси вернула HTTP ${proxyRes.status}`);
        } catch (err) {
          lastProxyErr = err;
        }

        if (attempt < maxRetries && this.retryDelayMs > 0) {
          await new Promise((resolve) => setTimeout(resolve, this.retryDelayMs));
        }
      }

      throw lastProxyErr instanceof Error
        ? lastProxyErr
        : new Error('Не удалось загрузить файл на сервер Яндекс Музыки');
    }
  }

  private async registerAndWaitForPlayable(
    ugcTrackId: string,
    headers: Record<string, string>,
  ): Promise<void> {
    const maxPolls = 12;

    for (let attempt = 1; attempt <= maxPolls; attempt++) {
      const formData = new FormData();
      formData.append('trackIds', ugcTrackId);
      formData.append('removeDuplicates', 'false');
      formData.append('withProgress', 'true');

      const res = await fetch('https://api.music.yandex.ru/tracks', {
        method: 'POST',
        body: formData,
        headers,
        credentials: 'include',
      });

      if (!res.ok) {
        throw new Error(`Не удалось привязать трек к коллекции (HTTP ${res.status})`);
      }

      try {
        const data = (await res.json()) as UgcTrackStatusItem[] | { result?: UgcTrackStatusItem[] };
        const items = Array.isArray(data) ? data : (data.result ?? []);
        const item = items.find((t) => t.id === ugcTrackId) ?? items[0];

        if (!item) return;
        if (item.state === 'playable' || item.available === true) return;
        if (item.state === 'failed' || item.state === 'error') {
          throw new Error('Яндекс Музыка не смогла обработать загруженный трек');
        }
      } catch (err) {
        if (err instanceof Error && err.message.includes('обработать')) {
          throw err;
        }
        return;
      }

      if (attempt < maxPolls) {
        await new Promise((resolve) => setTimeout(resolve, 1200));
      }
    }
  }
}
