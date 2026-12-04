import type { ObservableBox, SonataMediaDownloadInfo, SonataTrackData } from '@bym/types';
import { getActivePlayer } from './fiber.ts';
import { currentTrack } from './player-store.ts';

type UnknownRecord = Record<string, unknown>;

interface FiberLike {
  memoizedProps?: UnknownRecord;
  pendingProps?: UnknownRecord;
  return?: FiberLike | null;
}

export interface YmPlaylistFiberContext {
  type: 'playlist';
  uuid: string | null;
  kind: string | null;
  uid: string | null;
  login?: string | null;
}

export interface YmAlbumFiberContext {
  type: 'album';
  id: string;
}

export type YmEntityFiberContext = YmPlaylistFiberContext | YmAlbumFiberContext;

export interface PlayerStreamInfo {
  url: string;
  key?: string;
  codec: string;
  bitrate: number;
  quality: string;
  trackId: string;
}

export interface CurrentTrackFullMeta {
  trackId: string;
  title: string;
  artist: string;
  album: string;
  year: string;
  coverUri: string;
}

function asRecord(val: unknown): UnknownRecord | null {
  return typeof val === 'object' && val !== null ? (val as UnknownRecord) : null;
}

function unwrapBox<T>(maybeBox: ObservableBox<T> | T | undefined): T | undefined {
  if (maybeBox !== null && typeof maybeBox === 'object' && 'value' in maybeBox) {
    return (maybeBox as ObservableBox<T>).value;
  }
  return maybeBox as T | undefined;
}

function extractPureTrackId(raw: unknown): string | null {
  if (raw === undefined || raw === null) return null;
  const str = String(raw).trim();
  if (!str) return null;
  const pure = str.includes(':') ? (str.split(':')[1] ?? '') : str;
  if (pure && /^\d+$/.test(pure)) return pure;
  return str;
}

function extractTrackIdFromProps(props: UnknownRecord): string | null {
  const trk = asRecord(props.track ?? props.entity ?? props.item);
  if (trk) {
    const rawId = trk.id ?? trk.trackId ?? trk.entityId;
    const id = extractPureTrackId(rawId);
    if (id) return id;
  }
  if (props.trackId !== undefined && props.trackId !== null) {
    return String(props.trackId);
  }
  if (props.entityId !== undefined && props.entityId !== null) {
    const raw = String(props.entityId);
    const pure = raw.includes(':') ? (raw.split(':')[1] ?? '') : raw;
    if (pure && /^\d+$/.test(pure)) return pure;
  }
  return null;
}

/**
 * Walks up DOM elements and their React Fiber / React Props trees to extract a Yandex Music trackId.
 */
export function getTrackIdFromElementFiber(element: Element | null): string | null {
  if (!element) return null;
  let curr: Element | null = element;
  while (curr && curr !== document.body && curr !== document.documentElement) {
    const rec = curr as unknown as UnknownRecord;
    for (const key of Object.keys(rec)) {
      if (key.startsWith('__reactFiber$') || key.startsWith('__reactInternalInstance$')) {
        let fiber = rec[key] as FiberLike | null | undefined;
        let depth = 0;
        while (fiber && depth < 25) {
          const props = fiber.memoizedProps ?? fiber.pendingProps;
          if (props) {
            const found = extractTrackIdFromProps(props);
            if (found) return found;
          }
          fiber = fiber.return ?? null;
          depth++;
        }
      } else if (key.startsWith('__reactProps$')) {
        const props = asRecord(rec[key]);
        if (props) {
          const found = extractTrackIdFromProps(props);
          if (found) return found;
        }
      }
    }
    curr = curr.parentElement;
  }
  return null;
}

function isPlaylistUuidString(val: unknown): val is string {
  return (
    typeof val === 'string' && (val.includes('-') || val.startsWith('lk.') || val.startsWith('p.'))
  );
}

function extractEntityFromProps(props: UnknownRecord): YmEntityFiberContext | null {
  const playlistObj = asRecord(props.playlist);
  const entityObj = asRecord(props.entity);
  const playlistOwner = asRecord(playlistObj?.owner);

  const playlistUuid =
    props.playlistUuid ??
    playlistObj?.playlistUuid ??
    playlistObj?.uuid ??
    entityObj?.playlistUuid ??
    entityObj?.uuid ??
    props.uuid ??
    (isPlaylistUuidString(props.playlistId) ? props.playlistId : null) ??
    (isPlaylistUuidString(playlistObj?.id) ? playlistObj.id : null);

  const rawOwner = playlistObj?.owner;
  const uid =
    playlistOwner?.uid ??
    playlistObj?.uid ??
    props.uid ??
    (rawOwner !== undefined && rawOwner !== null && /^\d+$/.test(String(rawOwner))
      ? rawOwner
      : null);
  const kind = playlistObj?.kind ?? props.kind ?? props.playlistId;

  if (playlistUuid) {
    return {
      type: 'playlist',
      uuid: String(playlistUuid),
      kind: kind !== undefined && kind !== null ? String(kind) : null,
      uid: uid !== undefined && uid !== null ? String(uid) : null,
    };
  }

  const playlist = playlistObj ?? (entityObj?.type === 'playlist' ? entityObj : null);
  if (playlist) {
    const owner = asRecord(playlist.owner);
    const pKind = playlist.kind ?? playlist.playlistId ?? playlist.id;
    const pUid = owner?.uid ?? playlist.uid;
    const pLogin = owner?.login;
    const pUuid = playlist.playlistUuid ?? playlist.uuid;
    return {
      type: 'playlist',
      uuid: pUuid ? String(pUuid) : null,
      kind: pKind !== undefined && pKind !== null ? String(pKind) : null,
      uid: pUid !== undefined && pUid !== null ? String(pUid) : null,
      login: pLogin ? String(pLogin) : null,
    };
  }

  const albumObj = asRecord(props.album);
  const albumId =
    props.albumId ??
    albumObj?.id ??
    albumObj?.albumId ??
    (entityObj?.type === 'album' ? entityObj.id : null);
  if (albumId !== undefined && albumId !== null) {
    return { type: 'album', id: String(albumId) };
  }

  return null;
}

/**
 * Walks up DOM elements and their React Fiber trees to determine the enclosing playlist or album context.
 */
export function getEntityContextFromElementFiber(
  element: Element | null,
): YmEntityFiberContext | null {
  if (!element) return null;
  let curr: Element | null = element;
  while (curr && curr !== document.body && curr !== document.documentElement) {
    const rec = curr as unknown as UnknownRecord;
    for (const key of Object.keys(rec)) {
      if (key.startsWith('__reactFiber$') || key.startsWith('__reactInternalInstance$')) {
        let fiber = rec[key] as FiberLike | null | undefined;
        let depth = 0;
        while (fiber && depth < 35) {
          const props = fiber.memoizedProps ?? fiber.pendingProps;
          if (props) {
            const found = extractEntityFromProps(props);
            if (found) return found;
          }
          fiber = fiber.return ?? null;
          depth++;
        }
      } else if (key.startsWith('__reactProps$')) {
        const props = asRecord(rec[key]);
        if (props) {
          const found = extractEntityFromProps(props);
          if (found) return found;
        }
      }
    }
    curr = curr.parentElement;
  }
  return null;
}

/**
 * Extracts active stream download info (URL + decryption key + codec) directly from Sonata player state.
 */
export function getCurrentPlayerStreamInfo(): PlayerStreamInfo | null {
  try {
    const activePlayer = getActivePlayer();
    if (!activePlayer) return null;
    const currentEntity = unwrapBox(activePlayer.queueController?.queue?.state?.currentEntity);
    const playbackAny = activePlayer.playbackState as unknown as {
      currentMediaPlayer?: { mediaSourceData?: { data?: SonataMediaDownloadInfo } };
      mediaPlayersStore?: {
        currentMediaPlayer?: { mediaSourceData?: { data?: SonataMediaDownloadInfo } };
      };
    };

    const candidates: Array<SonataMediaDownloadInfo | undefined> = [
      currentEntity?.entity?.mediaSourceData?.data,
      currentEntity?.entity?.mediaSourceData,
      currentEntity?.entity?.mediaSourceData?.data?.downloadInfo,
      (
        currentEntity?.entity?.data as
          | { mediaSourceData?: { data?: SonataMediaDownloadInfo } }
          | undefined
      )?.mediaSourceData?.data,
      playbackAny?.currentMediaPlayer?.mediaSourceData?.data,
      playbackAny?.mediaPlayersStore?.currentMediaPlayer?.mediaSourceData?.data,
    ];

    for (const candidate of candidates) {
      if (!candidate || typeof candidate !== 'object') continue;
      const url =
        candidate.url ?? candidate.src ?? candidate.downloadInfo?.url ?? candidate.urls?.[0];
      const key = candidate.key ?? candidate.secretKey ?? candidate.downloadInfo?.key;
      if (url && key) {
        return {
          url,
          key,
          codec: candidate.codec ?? candidate.downloadInfo?.codec ?? 'mp3',
          bitrate: candidate.bitrate ?? candidate.downloadInfo?.bitrate ?? 0,
          quality: candidate.quality ?? candidate.downloadInfo?.quality ?? '',
          trackId: String(candidate.trackId ?? currentEntity?.entity?.data?.meta?.id ?? ''),
        };
      }
    }
  } catch {
    // Ignore Sonata access errors
  }
  return null;
}

/**
 * Extracts full download metadata (including year and original coverUri) for the currently playing track.
 */
export function getCurrentTrackFullMeta(): CurrentTrackFullMeta | null {
  try {
    const activePlayer = getActivePlayer();
    if (activePlayer) {
      const track = unwrapBox(activePlayer.playbackState?.playerState?.track);
      const currentEntity = unwrapBox(activePlayer.queueController?.queue?.state?.currentEntity);
      const entityData = currentEntity?.entity?.data ?? currentEntity?.entity?.entityData;
      const dataObj: SonataTrackData | undefined = track ?? entityData?.meta ?? entityData;
      if (dataObj) {
        const trackId = String(dataObj.id ?? dataObj.realId ?? entityData?.meta?.id ?? '');
        const baseTitle = dataObj.title ?? 'Трек';
        const title = dataObj.version ? `${baseTitle} (${dataObj.version})` : baseTitle;

        let artist = 'Неизвестный исполнитель';
        if (Array.isArray(dataObj.artists) && dataObj.artists.length > 0) {
          const joined = dataObj.artists
            .map((a) => (typeof a === 'object' && a !== null ? (a.name ?? '') : String(a)))
            .filter(Boolean)
            .join(', ');
          if (joined) artist = joined;
        } else if (dataObj.artist) {
          artist = dataObj.artist;
        }

        const album = dataObj.albums?.[0]?.title ?? dataObj.album?.title ?? '';
        const rawYear =
          dataObj.albums?.[0]?.year ?? (dataObj as { year?: number | string }).year ?? '';
        const year = rawYear ? String(rawYear) : '';
        const coverUri = dataObj.coverUri ?? dataObj.ogImage ?? '';

        if (trackId || title) {
          return { trackId, title, artist, album, year, coverUri };
        }
      }
    }
  } catch {
    // Fall back to reactive currentTrack snapshot below
  }

  const snap = currentTrack.value;
  if (snap) {
    return {
      trackId: snap.id,
      title: snap.title,
      artist: snap.artist,
      album: snap.album,
      year: '',
      coverUri: snap.coverUrl,
    };
  }

  return null;
}

/**
 * Synchronously checks Yandex Music runtime globals, active Sonata player, and cookies for the user's numeric UID.
 */
export function getUserNumericUidFromRuntime(): string | null {
  if (typeof window === 'undefined') return null;

  const win = window as unknown as {
    Mu?: { adapter?: { uid?: string | number } };
    __INITIAL_STATE__?: {
      passport?: { user?: { uid?: string | number } };
      user?: { uid?: string | number };
    };
    passport?: { user?: { uid?: string | number } };
  };

  const activePlayer = getActivePlayer() as unknown as {
    uid?: string | number;
    user?: { uid?: string | number };
  } | null;

  const candidates = [
    win.Mu?.adapter?.uid,
    activePlayer?.uid,
    activePlayer?.user?.uid,
    win.__INITIAL_STATE__?.passport?.user?.uid,
    win.__INITIAL_STATE__?.user?.uid,
    win.passport?.user?.uid,
  ];

  for (const val of candidates) {
    if (val !== undefined && val !== null && /^\d+$/.test(String(val))) {
      return String(val);
    }
  }

  try {
    if (typeof document !== 'undefined' && document.cookie) {
      const match =
        document.cookie.match(/Session_id=[\w.:|-]+?(\d+)\./) ??
        document.cookie.match(/L=[\w.:|-]+?\.(\d+)\./);
      if (match?.[1]) return match[1];
    }
  } catch {
    // Ignore cookie access errors
  }

  return null;
}
