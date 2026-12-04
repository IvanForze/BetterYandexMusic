import type { PlatformBridge } from '@bym/platform';
import {
  YM_SELECTORS,
  getCurrentPlayerStreamInfo,
  getCurrentTrackFullMeta,
  getEntityContextFromElementFiber,
  getUserNumericUidFromRuntime,
} from '@bym/ym-bridge';
import { authorizeViaOAuthPopup, discoverOAuthTokenFromPage, ensureOAuthToken } from './auth.ts';
import {
  buildId3v2Tag,
  buildTrackFileName,
  computeYmFileInfoSign,
  decryptAesCtr,
  resolveAudioFormat,
} from './decrypt.ts';
import { extractTrackMetadataFromRow } from './dom-extract.ts';
import {
  autoOpenFolderSignal,
  downloadDirectorySignal,
  preferredQualitySignal,
  streamCacheRevisionSignal,
} from './state.ts';
import type {
  DecryptedTrackFile,
  DownloadQuality,
  DownloadTrackResult,
  TrackDownloadMeta,
  TrackStreamInfo,
} from './types.ts';
import { triggerBlobDownload } from './zip.ts';

const YM_API_BASE = 'https://api.music.yandex.net';

export class StreamInfoCache {
  private readonly map = new Map<string, TrackStreamInfo>();
  private latestInfo: TrackStreamInfo | null = null;

  set(info: TrackStreamInfo): void {
    const normalized: TrackStreamInfo = {
      ...info,
      url: info.url || info.urls?.[0] || '',
    };
    if (normalized.trackId) {
      this.map.set(normalized.trackId, normalized);
    }
    this.latestInfo = normalized;
    streamCacheRevisionSignal.value = streamCacheRevisionSignal.value + 1;
  }

  get(trackId: string): TrackStreamInfo | undefined {
    return this.map.get(trackId);
  }

  get latest(): TrackStreamInfo | null {
    return this.latestInfo;
  }

  clear(): void {
    this.map.clear();
    this.latestInfo = null;
    streamCacheRevisionSignal.value = streamCacheRevisionSignal.value + 1;
  }
}

export const streamInfoCache = new StreamInfoCache();

export interface DownloaderApiDeps {
  platform: PlatformBridge;
  cache?: StreamInfoCache;
  fetchFn?: typeof fetch;
  authorizePopup?: () => Promise<string | null>;
}

interface RawYmTrackItem {
  id?: string | number;
  trackId?: string | number;
  title?: string;
  name?: string;
  version?: string;
  artists?: Array<{ name?: string } | string>;
  artist?: string;
  albums?: Array<{ title?: string; year?: number | string }>;
  year?: number | string;
  ogImage?: string;
  coverUri?: string;
  track?: RawYmTrackItem;
}

export function formatFullTrackTitle(item: RawYmTrackItem | null | undefined): string {
  if (!item) return 'Трек';
  const title = item.title || item.name || 'Трек';
  const version = item.version ? item.version.trim() : '';
  return version ? `${title} (${version})` : title;
}

export function isQualityMatching(
  info: TrackStreamInfo | null | undefined,
  preferredQuality: DownloadQuality,
): boolean {
  if (!info || info.quality === 'preview') return false;
  const codec = (info.codec || '').toLowerCase();
  if (preferredQuality === 'lossless') {
    return codec.includes('flac') || info.quality === 'lossless';
  }
  return codec.includes('mp3');
}

export function buildYmApiHeaders(token?: string | null): Record<string, string> {
  const version =
    typeof window !== 'undefined'
      ? ((window as unknown as { VERSION?: string }).VERSION ?? '5.36.0')
      : '5.36.0';
  const headers: Record<string, string> = {
    'X-Yandex-Music-Client': `YandexMusicDesktopAppWindows/${version}`,
    'X-Yandex-Music-Frontend': 'new',
    'X-Yandex-Music-Without-Invocation-Info': '1',
  };

  const resolvedToken = token ?? discoverOAuthTokenFromPage();
  if (resolvedToken) {
    headers.Authorization = resolvedToken;
  }
  return headers;
}

function normalizeRawTrack(
  raw: RawYmTrackItem,
  fallbackAlbum = '',
  fallbackCover = '',
): TrackDownloadMeta | null {
  const item = raw.track ?? raw;
  const trackId = String(item.id ?? item.trackId ?? '').trim();
  if (!trackId) return null;

  let artist = '';
  if (Array.isArray(item.artists) && item.artists.length > 0) {
    artist = item.artists
      .map((a) => (typeof a === 'string' ? a : (a?.name ?? '')))
      .filter(Boolean)
      .join(', ');
  } else if (item.artist) {
    artist = item.artist;
  }

  const rawYear = item.albums?.[0]?.year ?? item.year ?? '';
  return {
    trackId,
    title: formatFullTrackTitle(item),
    artist,
    album: item.albums?.[0]?.title ?? fallbackAlbum,
    year: rawYear ? String(rawYear) : '',
    coverUri: item.ogImage ?? item.coverUri ?? fallbackCover,
  };
}

/**
 * Requests direct encrypted stream info (`/get-file-info`) for a track with HMAC-SHA256 signature.
 * Automatically falls back from `lossless` (FLAC) to `nq` (MP3 320 kbps) if lossless is unavailable,
 * and retries with OAuth if Yandex returns a 30s preview.
 */
export async function fetchTrackDownloadInfo(
  trackId: string,
  quality: DownloadQuality,
  deps: DownloaderApiDeps,
): Promise<TrackStreamInfo> {
  const fetchFn = deps.fetchFn ?? window.fetch.bind(window);
  const cache = deps.cache ?? streamInfoCache;
  const cleanId = String(trackId).trim();
  const ts = Math.floor(Date.now() / 1000);

  const audioCodecs = quality === 'lossless' ? ['flac', 'flac-mp4'] : ['mp3'];
  const transports = 'encraw';
  const signData = `${ts}${cleanId}${quality}${audioCodecs.join('')}${transports}`;
  const sign = await computeYmFileInfoSign(signData);
  const url = `${YM_API_BASE}/get-file-info?ts=${ts}&trackId=${encodeURIComponent(cleanId)}&quality=${quality}&codecs=${encodeURIComponent(audioCodecs.join(','))}&transports=${transports}&sign=${encodeURIComponent(sign)}`;

  const initialToken = await ensureOAuthToken(deps.platform);
  const headers = buildYmApiHeaders(initialToken);
  const response = await fetchFn(url, { headers, credentials: 'include' });

  if (!response.ok) {
    if (quality === 'lossless') {
      return fetchTrackDownloadInfo(cleanId, 'nq', deps);
    }
    throw new Error(`get-file-info вернул HTTP ${response.status}`);
  }

  const json = (await response.json()) as {
    downloadInfo?: Partial<TrackStreamInfo> & { urls?: string[] };
  };
  let rawInfo = json?.downloadInfo;
  if (!rawInfo) {
    if (quality === 'lossless') {
      return fetchTrackDownloadInfo(cleanId, 'nq', deps);
    }
    throw new Error('Ответ сервера не содержит downloadInfo');
  }

  // Retry once if server returned a 30s preview and a fresh token is available
  if (rawInfo.quality === 'preview') {
    const retryToken = await ensureOAuthToken(deps.platform);
    if (retryToken && headers.Authorization !== retryToken) {
      headers.Authorization = retryToken;
      const retryRes = await fetchFn(url, { headers, credentials: 'include' });
      if (retryRes.ok) {
        const retryJson = (await retryRes.json()) as {
          downloadInfo?: Partial<TrackStreamInfo> & { urls?: string[] };
        };
        if (retryJson?.downloadInfo && retryJson.downloadInfo.quality !== 'preview') {
          rawInfo = retryJson.downloadInfo;
        }
      }
    } else if (quality === 'lossless') {
      return fetchTrackDownloadInfo(cleanId, 'nq', deps);
    }
  }

  const streamUrl = rawInfo.url ?? rawInfo.urls?.[0] ?? '';
  const info: TrackStreamInfo = {
    trackId: String(rawInfo.trackId ?? cleanId),
    url: streamUrl,
    urls: rawInfo.urls,
    key: rawInfo.key,
    codec: rawInfo.codec ?? (quality === 'lossless' ? 'flac' : 'mp3'),
    bitrate: rawInfo.bitrate ?? 0,
    quality: rawInfo.quality ?? '',
  };

  cache.set(info);
  return info;
}

/**
 * Fallback lookup when a DOM track row did not expose a trackId directly.
 */
export async function searchTrackIdByTitleAndArtist(
  title: string,
  artist: string,
  deps: DownloaderApiDeps,
): Promise<string | null> {
  const fetchFn = deps.fetchFn ?? window.fetch.bind(window);
  const query = [artist, title].filter(Boolean).join(' ').trim();
  if (!query) return null;

  try {
    const headers = buildYmApiHeaders();
    const res = await fetchFn(
      `${YM_API_BASE}/search?text=${encodeURIComponent(query)}&type=track&page=0&pageSize=5`,
      { headers, credentials: 'include' },
    );
    if (!res.ok) return null;

    const json = (await res.json()) as {
      result?: { tracks?: { results?: RawYmTrackItem[] } };
      tracks?: { items?: RawYmTrackItem[]; results?: RawYmTrackItem[] };
    };
    const tracks = json.result?.tracks?.results ?? json.tracks?.items ?? json.tracks?.results;
    if (!Array.isArray(tracks) || tracks.length === 0) return null;

    const cleanTitle = title
      .toLowerCase()
      .replace(/[([{].*?[)\]}]/g, '')
      .trim();
    const best =
      tracks.find((t) => (t.title ?? '').toLowerCase().includes(cleanTitle)) ?? tracks[0];
    const id = best?.id ?? best?.trackId;
    return id !== undefined && id !== null ? String(id) : null;
  } catch {
    return null;
  }
}

/**
 * Resolves the current user's numeric UID from cover URL, React Fiber, runtime globals, or `/account/status`.
 */
export async function getUserNumericUid(
  container: Element | null,
  headers: Record<string, string>,
  fetchFn: typeof fetch = window.fetch.bind(window),
): Promise<string | null> {
  const coverImg =
    container?.querySelector<HTMLImageElement>(
      'img[src*="/get-music-user-playlist/"], img[srcset*="/get-music-user-playlist/"]',
    ) ??
    document.querySelector<HTMLImageElement>(
      'img[src*="/get-music-user-playlist/"], img[srcset*="/get-music-user-playlist/"]',
    );
  if (coverImg) {
    const src = coverImg.src || coverImg.srcset || '';
    const match = src.match(/\/get-music-user-playlist\/(\d+)\//);
    if (match?.[1]) return match[1];
  }

  const fiberInfo = getEntityContextFromElementFiber(container);
  if (fiberInfo?.type === 'playlist' && fiberInfo.uid && /^\d+$/.test(fiberInfo.uid)) {
    return fiberInfo.uid;
  }

  const runtimeUid = getUserNumericUidFromRuntime();
  if (runtimeUid) return runtimeUid;

  try {
    const res = await fetchFn(`${YM_API_BASE}/account/status`, {
      headers,
      credentials: 'include',
    });
    if (res.ok) {
      const json = (await res.json()) as {
        result?: { account?: { uid?: string | number }; uid?: string | number };
      };
      const apiUid = json.result?.account?.uid ?? json.result?.uid;
      if (apiUid !== undefined && apiUid !== null && /^\d+$/.test(String(apiUid))) {
        return String(apiUid);
      }
    }
  } catch {
    // Ignore status lookup failures
  }

  return null;
}

/**
 * Fetches all tracks for a playlist, "Мне нравится" collection, or album header via Yandex Music API,
 * falling back to DOM row extraction if API endpoints return empty.
 */
export async function fetchTracksForHeaderContext(
  contextHref: string | null,
  container: Element | null,
  deps: DownloaderApiDeps,
): Promise<TrackDownloadMeta[]> {
  const fetchFn = deps.fetchFn ?? window.fetch.bind(window);
  let tracks: TrackDownloadMeta[] = [];
  const fullUrl = `${contextHref ?? ''} ${window.location.pathname || ''} ${window.location.href || ''} ${window.location.hash || ''}`;

  try {
    const token = await ensureOAuthToken(deps.platform);
    const headers = buildYmApiHeaders(token);

    // 1.1 Playlist by UUID (/playlists/{uuid})
    let playlistUuid: string | null = null;
    const uuidMatch = fullUrl.match(/\/playlists\/([a-zA-Z0-9_.-]+)/);
    if (uuidMatch?.[1]) {
      playlistUuid = uuidMatch[1];
    } else {
      const playlistLink = container?.querySelector<HTMLAnchorElement>('a[href*="/playlists/"]');
      const linkMatch = (playlistLink?.getAttribute('href') ?? '').match(
        /\/playlists\/([a-zA-Z0-9_.-]+)/,
      );
      if (linkMatch?.[1]) {
        playlistUuid = linkMatch[1];
      } else {
        const fiberCtx = getEntityContextFromElementFiber(container);
        if (fiberCtx?.type === 'playlist' && fiberCtx.uuid) {
          playlistUuid = fiberCtx.uuid;
        }
      }
    }

    if (playlistUuid) {
      const res = await fetchFn(
        `${YM_API_BASE}/playlist/${encodeURIComponent(playlistUuid)}?resumeStream=false&richTracks=true`,
        { headers, credentials: 'include' },
      );
      if (res.ok) {
        const json = (await res.json()) as {
          result?: { tracks?: RawYmTrackItem[]; playlist?: { tracks?: RawYmTrackItem[] } };
          tracks?: RawYmTrackItem[];
          playlist?: { tracks?: RawYmTrackItem[] };
        };
        const rawTracks =
          json.result?.tracks ??
          json.result?.playlist?.tracks ??
          json.tracks ??
          json.playlist?.tracks;
        if (Array.isArray(rawTracks)) {
          tracks = rawTracks
            .map((t) => normalizeRawTrack(t))
            .filter((t): t is TrackDownloadMeta => t !== null);
        }
      }
    }

    // 1.2 "Мне нравится" (Likes playlist kind=3)
    if (tracks.length === 0) {
      const titleEl = container?.querySelector(YM_SELECTORS.entityHeaderTitle);
      const titleText =
        `${container?.textContent ?? ''} ${titleEl?.textContent ?? ''}`.toLowerCase();
      const isLikes =
        fullUrl.includes('/collection') ||
        fullUrl.includes('/likes') ||
        titleText.includes('мне нравится') ||
        titleText.includes('любимые треки');

      if (isLikes) {
        const uid = await getUserNumericUid(container, headers, fetchFn);
        if (uid) {
          const likesRes = await fetchFn(
            `${YM_API_BASE}/users/${uid}/playlists/3?resumeStream=false&richTracks=true`,
            { headers, credentials: 'include' },
          );
          if (likesRes.ok) {
            const json = (await likesRes.json()) as {
              result?: { tracks?: RawYmTrackItem[]; playlist?: { tracks?: RawYmTrackItem[] } };
              tracks?: RawYmTrackItem[];
            };
            const rawTracks = json.result?.tracks ?? json.result?.playlist?.tracks ?? json.tracks;
            if (Array.isArray(rawTracks)) {
              tracks = rawTracks
                .map((t) => normalizeRawTrack(t))
                .filter((t): t is TrackDownloadMeta => t !== null);
            }
          }
        }
      }
    }

    // 1.3 User playlist (/users/{user}/playlists/{kind})
    if (tracks.length === 0) {
      let user: string | null = null;
      let kind: string | null = null;
      const userPlaylistMatch = fullUrl.match(/\/users\/([^/]+)\/playlists\/(\d+)/);
      if (userPlaylistMatch?.[1] && userPlaylistMatch[2]) {
        user = userPlaylistMatch[1];
        kind = userPlaylistMatch[2];
      } else {
        const fiberCtx = getEntityContextFromElementFiber(container);
        if (fiberCtx?.type === 'playlist' && fiberCtx.kind) {
          kind = fiberCtx.kind;
          user = fiberCtx.uid;
        }
      }

      if (user && !/^\d+$/.test(user)) {
        const numericUid = await getUserNumericUid(container, headers, fetchFn);
        if (numericUid) user = numericUid;
      }

      if (user && kind && /^\d+$/.test(user)) {
        const res = await fetchFn(
          `${YM_API_BASE}/users/${user}/playlists/${kind}?resumeStream=false&richTracks=true`,
          { headers, credentials: 'include' },
        );
        if (res.ok) {
          const json = (await res.json()) as {
            result?: { tracks?: RawYmTrackItem[]; playlist?: { tracks?: RawYmTrackItem[] } };
            tracks?: RawYmTrackItem[];
          };
          const rawTracks = json.result?.tracks ?? json.result?.playlist?.tracks ?? json.tracks;
          if (Array.isArray(rawTracks)) {
            tracks = rawTracks
              .map((t) => normalizeRawTrack(t))
              .filter((t): t is TrackDownloadMeta => t !== null);
          }
        }
      }
    }

    // 1.4 Album (/album/{albumId})
    if (tracks.length === 0) {
      let albumId: string | null = null;
      const albumMatch = fullUrl.match(/\/album\/(\d+)/);
      if (albumMatch?.[1]) {
        albumId = albumMatch[1];
      } else {
        const albumLink =
          container?.querySelector<HTMLAnchorElement>('a[href*="/album/"]') ??
          document.querySelector<HTMLAnchorElement>(
            '[data-test-id="ENTITY_HEADER"] a[href*="/album/"]',
          );
        const linkMatch = (albumLink?.getAttribute('href') ?? '').match(/\/album\/(\d+)/);
        if (linkMatch?.[1]) {
          albumId = linkMatch[1];
        } else {
          const fiberCtx = getEntityContextFromElementFiber(container);
          if (fiberCtx?.type === 'album') {
            albumId = fiberCtx.id;
          }
        }
      }

      if (albumId) {
        const res = await fetchFn(
          `${YM_API_BASE}/albums/${albumId}/with-tracks?resumeStream=false&richTracks=true`,
          { headers, credentials: 'include' },
        );
        if (res.ok) {
          const json = (await res.json()) as {
            title?: string;
            ogImage?: string;
            coverUri?: string;
            volumes?: RawYmTrackItem[][];
            result?: {
              title?: string;
              ogImage?: string;
              coverUri?: string;
              volumes?: RawYmTrackItem[][];
            };
          };
          const volumes = json.volumes ?? json.result?.volumes;
          const albumTitle = json.result?.title ?? json.title ?? '';
          const albumCover =
            json.result?.ogImage ?? json.result?.coverUri ?? json.ogImage ?? json.coverUri ?? '';
          if (Array.isArray(volumes)) {
            tracks = volumes
              .flat()
              .map((t) => normalizeRawTrack(t, albumTitle, albumCover))
              .filter((t): t is TrackDownloadMeta => t !== null);
          }
        }
      }
    }
  } catch {
    // Fall back to DOM track row extraction
  }

  // 2. Fallback: extract rendered track rows from the DOM
  if (tracks.length === 0) {
    const searchRoot: ParentNode = container
      ? (container.closest('section') ??
        container.closest('[class*="PlaylistPage"]') ??
        container.closest('[class*="AlbumPage"]') ??
        container.closest('[class*="collection"]') ??
        container.parentElement ??
        document)
      : document;
    const rows = searchRoot.querySelectorAll(YM_SELECTORS.trackRowFallback);
    const seen = new Set<string>();
    for (const row of rows) {
      const meta = extractTrackMetadataFromRow(row);
      if (meta?.trackId && !seen.has(meta.trackId)) {
        seen.add(meta.trackId);
        tracks.push(meta);
      }
    }
  }

  return tracks;
}

/**
 * Resolves a matching stream URL + decryption key for a track from cache, active Sonata player, or YM API.
 */
export async function resolveTrackDownloadInfo(
  trackInfo: TrackDownloadMeta,
  deps: DownloaderApiDeps,
  customDownloadInfo?: TrackStreamInfo | null,
): Promise<TrackStreamInfo> {
  const cache = deps.cache ?? streamInfoCache;
  const preferredQuality = preferredQualitySignal.value;

  let trackId = String(trackInfo.trackId || '').trim();
  if (!trackId && trackInfo.title) {
    const resolvedId = await searchTrackIdByTitleAndArtist(trackInfo.title, trackInfo.artist, deps);
    if (resolvedId) {
      trackId = resolvedId;
      trackInfo.trackId = resolvedId;
    }
  }

  if (!trackId) {
    throw new Error('Не удалось определить ID трека в списке треков');
  }

  let downloadInfo: TrackStreamInfo | null =
    customDownloadInfo && isQualityMatching(customDownloadInfo, preferredQuality)
      ? customDownloadInfo
      : null;

  // 1. Check stream cache if codec/quality matches user preference
  if (!downloadInfo) {
    const cached = cache.get(trackId);
    if (cached && isQualityMatching(cached, preferredQuality)) {
      downloadInfo = cached;
    }
  }

  // 2. Check active Sonata player if the requested track is currently playing
  if (!downloadInfo) {
    const current = getCurrentTrackFullMeta();
    if (current && current.trackId === trackId) {
      const playerInfo = getCurrentPlayerStreamInfo();
      if (playerInfo && isQualityMatching(playerInfo, preferredQuality)) {
        downloadInfo = playerInfo;
      }
    }
  }

  // 3. Request from Yandex Music API on demand
  if (!downloadInfo || downloadInfo.quality === 'preview') {
    if (deps.platform.kind !== 'electron') {
      const token = await ensureOAuthToken(deps.platform);
      if (!token) {
        const authFn = deps.authorizePopup ?? authorizeViaOAuthPopup;
        const popupToken = await authFn();
        if (!popupToken) {
          throw new Error('Для скачивания полного трека требуется авторизация Яндекс ID');
        }
      }
    }

    downloadInfo = await fetchTrackDownloadInfo(trackId, preferredQuality, deps);
  }

  const resolvedUrl = downloadInfo.url || downloadInfo.urls?.[0] || '';
  if (!resolvedUrl) {
    throw new Error('Не удалось получить адрес аудиопотока');
  }
  if (downloadInfo.quality === 'preview') {
    throw new Error(
      'Сервер предоставил только 30-секундное превью (требуется активный Яндекс Плюс)',
    );
  }

  return { ...downloadInfo, url: resolvedUrl };
}

/**
 * Downloads and AES-CTR decrypts an audio stream in memory, adding ID3v2.3 tags for MP3.
 */
export async function downloadAndDecryptTrack(
  streamInfo: TrackStreamInfo,
  metadata: TrackDownloadMeta,
  fetchFn: typeof fetch = window.fetch.bind(window),
  trackIndex?: number,
): Promise<DecryptedTrackFile> {
  const streamUrl = streamInfo.url || streamInfo.urls?.[0];
  if (!streamUrl) {
    throw new Error('Отсутствует URL аудиофайла');
  }

  const response = await fetchFn(streamUrl);
  if (!response.ok) {
    throw new Error(`Ошибка загрузки потока: HTTP ${response.status}`);
  }
  const encryptedBuffer = await response.arrayBuffer();

  const decryptedBytes = streamInfo.key
    ? await decryptAesCtr(encryptedBuffer, streamInfo.key)
    : new Uint8Array(encryptedBuffer);

  const { ext, mime } = resolveAudioFormat(streamInfo.codec);

  let finalBytes = decryptedBytes;
  if (ext === 'mp3') {
    const id3Tag = buildId3v2Tag({
      title: metadata.title,
      artist: metadata.artist,
      album: metadata.album,
      year: metadata.year,
    });
    if (id3Tag.length > 0) {
      const combined = new Uint8Array(id3Tag.length + decryptedBytes.length);
      combined.set(id3Tag, 0);
      combined.set(decryptedBytes, id3Tag.length);
      finalBytes = combined;
    }
  }

  const { fileName, safeArtist, safeTitle } = buildTrackFileName(metadata, ext, trackIndex);
  return {
    buffer: finalBytes,
    fileName,
    ext,
    mime,
    safeArtist,
    safeTitle,
  };
}

export interface SingleDownloadOptions {
  customDownloadInfo?: TrackStreamInfo | null;
  isBatch?: boolean;
  subFolder?: string;
  trackIndex?: number;
  totalTracks?: number;
}

/**
 * Downloads a single track: uses Electron native preload (with full ID3 + cover art + folder save)
 * on desktop with automatic browser-engine fallback, or direct decrypted Blob download in Chrome Extension.
 */
export async function downloadSingleTrack(
  trackMeta: TrackDownloadMeta,
  deps: DownloaderApiDeps,
  options: SingleDownloadOptions = {},
): Promise<DownloadTrackResult> {
  const streamInfo = await resolveTrackDownloadInfo(trackMeta, deps, options.customDownloadInfo);

  if (deps.platform.kind === 'electron') {
    try {
      const nativeRes = await deps.platform.files.downloadTrackNative({
        downloadInfo: {
          url: streamInfo.url,
          key: streamInfo.key,
          codec: streamInfo.codec,
          bitrate: streamInfo.bitrate,
          quality: streamInfo.quality,
          trackId: streamInfo.trackId,
        },
        metadata: {
          trackId: trackMeta.trackId,
          title: trackMeta.title,
          artist: trackMeta.artist,
          album: trackMeta.album,
          year: trackMeta.year,
          coverUri: trackMeta.coverUri,
          customDownloadDir: downloadDirectorySignal.value || undefined,
          subFolder: options.subFolder,
          isBatch: options.isBatch,
          trackIndex: options.trackIndex,
          totalTracks: options.totalTracks,
          autoOpenFolder: options.isBatch ? false : autoOpenFolderSignal.value,
        },
      });
      if (nativeRes.ok) {
        return {
          ok: true,
          fileName: nativeRes.fileName ?? `${trackMeta.artist} - ${trackMeta.title}`,
          filePath: nativeRes.filePath,
        };
      }
      throw new Error(nativeRes.error ?? 'Ошибка нативного сохранения');
    } catch {
      // Fall back to browser blob download if native bridge fails
    }
  }

  const fileData = await downloadAndDecryptTrack(
    streamInfo,
    trackMeta,
    deps.fetchFn ?? window.fetch.bind(window),
    options.isBatch ? options.trackIndex : undefined,
  );
  const blob = new Blob([fileData.buffer.buffer as ArrayBuffer], { type: fileData.mime });
  triggerBlobDownload(blob, fileData.fileName, 1_500);
  return { ok: true, fileName: fileData.fileName };
}
