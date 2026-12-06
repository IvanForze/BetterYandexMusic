import type { SonataContext, SonataPlayer } from '@bym/types';
import { getActivePlayer, getRootModel, getSonataCore } from './fiber.ts';

type UnknownRecord = Record<string, unknown>;

function asRecord(val: unknown): UnknownRecord | null {
  return typeof val === 'object' && val !== null ? (val as UnknownRecord) : null;
}

function unwrapVal(val: unknown): unknown {
  if (typeof val === 'object' && val !== null && 'value' in val) {
    return (val as { value: unknown }).value;
  }
  return val;
}

export interface PlaybackMatchState {
  isMatch: boolean;
  isPlaying: boolean;
}

export interface VibeStationTarget {
  stationId?: string;
  seeds?: string[];
  title?: string;
}

export interface PlaylistReference {
  id?: string | number;
  uuid?: string;
  playlistUuid?: string;
  uid?: string | number;
  kind?: string | number;
  playlistKind?: string | number;
  owner?: { uid?: string | number; login?: string; name?: string };
  title?: string;
  from?: string;
  playlist?: PlaylistReference;
}

export interface TrailerTargetObject {
  type?: string;
  id?: string | number;
  albumId?: string | number;
  uuid?: string;
  playlistUuid?: string;
  uid?: string | number;
  kind?: string | number;
  album?: { id?: string | number };
  playlist?: PlaylistReference;
}

export type TrailerTarget = string | number | TrailerTargetObject;

export interface YmRouterLike {
  push: (url: string) => void;
  replace: (url: string) => void;
  back?: () => void;
  prefetch?: (url: string) => void;
}

export interface UserPlaylistSummary {
  kind: number | string;
  title: string;
  revision?: number;
}

/**
 * Returns the MAIN Sonata player instance when available, falling back to `getActivePlayer()`.
 */
export function getSafeActivePlayer(): SonataPlayer | null {
  const core = getSonataCore();
  if (core?.playbackController) {
    if (typeof core.playbackController.getPlayback === 'function') {
      try {
        const mainPlayer =
          core.playbackController.getPlayback('MAIN') ?? core.playbackController.getPlayback();
        if (mainPlayer && typeof mainPlayer.playContext === 'function') {
          return mainPlayer;
        }
      } catch {
        // Ignore getPlayback failures
      }
    }
    const activeVal = unwrapVal(core.playbackController.activePlayback) as SonataPlayer | null;
    if (activeVal && typeof activeVal.playContext === 'function') {
      return activeVal;
    }
  }
  const active = getActivePlayer();
  if (active && typeof active.playContext === 'function') {
    return active;
  }
  return active;
}

/**
 * Returns true if the Sonata player is actively playing (not paused or idle).
 */
export function isSonataPlaying(player?: SonataPlayer | null): boolean {
  const core = getSonataCore();
  const activePlayback = asRecord(unwrapVal(core?.playbackController?.activePlayback));
  const targetPlayer = asRecord(player ?? getSafeActivePlayer() ?? activePlayback);

  const playerState = asRecord(asRecord(targetPlayer?.playbackState)?.playerState);
  const apPlayerState = asRecord(asRecord(activePlayback?.playbackState)?.playerState);

  const pStatus =
    unwrapVal(playerState?.status) ??
    unwrapVal(apPlayerState?.status) ??
    unwrapVal(asRecord(targetPlayer?.playbackState)?.status);
  if (pStatus === 'playing') return true;
  if (pStatus === 'paused' || pStatus === 'idle' || pStatus === 'stopped') return false;

  if (playerState) {
    const isPauseVal = unwrapVal(playerState.isPause);
    if (typeof isPauseVal === 'boolean') return !isPauseVal;
  }
  if (apPlayerState) {
    const isPauseVal = unwrapVal(apPlayerState.isPause);
    if (typeof isPauseVal === 'boolean') return !isPauseVal;
  }

  if (activePlayback?.status === 'playing') return true;
  if (activePlayback?.status === 'paused' || activePlayback?.status === 'idle') return false;

  if (targetPlayer) {
    if (typeof targetPlayer.isPlaying === 'function') {
      try {
        if ((targetPlayer.isPlaying as () => boolean)()) return true;
      } catch {
        // Ignore
      }
    }
    if (targetPlayer.isPlaying === true) return true;
  }

  const root = asRecord(getRootModel());
  const rootPlayer = asRecord(root?.player);
  if (rootPlayer) {
    const rpStatus = unwrapVal(asRecord(rootPlayer.state)?.status) ?? unwrapVal(rootPlayer.status);
    if (rpStatus === 'playing' || rootPlayer.isPlaying === true) return true;
  }

  return false;
}

/**
 * Plays a Sonata context through `playbackController.callIfUnblocked` with lifecycle hooks.
 */
export async function safePlaySonataContext(
  ctx: SonataContext,
  playOptions: Record<string, unknown> = { loadContextMeta: true },
): Promise<boolean> {
  const core = getSonataCore();
  const player = getSafeActivePlayer();
  if (!player || !ctx) return false;

  const pc = core?.playbackController;

  const doPlay = async (): Promise<boolean> => {
    if (pc) {
      if (typeof pc.beforePlayHandler === 'function') {
        try {
          pc.beforePlayHandler(player);
        } catch {
          // Ignore hook error
        }
      }
      if (
        pc.activePlayback &&
        typeof pc.activePlayback === 'object' &&
        'value' in pc.activePlayback
      ) {
        try {
          (pc.activePlayback as { value: SonataPlayer | null }).value = player;
        } catch {
          // Ignore readonly box
        }
      }
    }

    await player.playContext({ context: ctx, ...playOptions });

    try {
      if (!isSonataPlaying(player)) {
        if (typeof player.play === 'function') await player.play();
        else if (typeof player.resume === 'function') await player.resume();
      }
    } catch {
      // Ignore autoplay errors
    }

    if (pc && typeof pc.afterPlayHandler === 'function') {
      try {
        pc.afterPlayHandler(player);
      } catch {
        // Ignore hook error
      }
    }
    return true;
  };

  if (pc && typeof pc.callIfUnblocked === 'function') {
    try {
      return await pc.callIfUnblocked(doPlay);
    } catch {
      return doPlay();
    }
  }

  return doPlay();
}

export async function toggleCurrentPlayback(player?: SonataPlayer | null): Promise<void> {
  const p = player ?? getSafeActivePlayer();
  if (!p) return;
  if (typeof p.togglePause === 'function') {
    await p.togglePause();
  } else if (isSonataPlaying(p) && typeof p.pause === 'function') {
    p.pause();
  } else if (typeof p.resume === 'function') {
    await p.resume();
  } else if (typeof p.play === 'function') {
    await p.play();
  }
}

export function getTrailerService(): UnknownRecord | null {
  const root = asRecord(getRootModel());
  const direct = asRecord(root?.trailer);
  if (direct && typeof direct.openAlbumTrailer === 'function') {
    return direct;
  }
  const fromServices = asRecord(asRecord(root?.services)?.trailerService);
  return fromServices ?? direct ?? null;
}

export function getCurrentlyPlayingTrackId(player?: SonataPlayer | null): string | null {
  const p = player ?? getSafeActivePlayer();
  if (!p) return null;

  const psTrack = asRecord(unwrapVal(p.playbackState?.playerState?.track));
  if (psTrack?.id !== undefined || psTrack?.realId !== undefined) {
    const id = psTrack.id ?? psTrack.realId;
    if (id !== undefined && id !== null) return String(id);
  }

  const currentEntity = asRecord(unwrapVal(p.queueController?.queue?.state?.currentEntity));
  const entity = asRecord(currentEntity?.entity);
  const entityData = asRecord(entity?.data);
  const meta = asRecord(entityData?.meta);
  const qId = entityData?.id ?? entityData?.realId ?? meta?.id ?? meta?.realId ?? entity?.id;
  if (qId !== undefined && qId !== null) return String(qId);

  const curCtx = asRecord(p.contextController?.currentContext);
  const qp = asRecord(curCtx?.queueParams);
  const ctxTrackId = qp?.entityId ?? qp?.trackId;
  if (ctxTrackId !== undefined && ctxTrackId !== null) return String(ctxTrackId);

  return null;
}

export function isTrackCurrentlyPlaying(trackId: string | number | undefined): PlaybackMatchState {
  if (trackId === undefined || trackId === null || trackId === '') {
    return { isMatch: false, isPlaying: false };
  }
  const player = getSafeActivePlayer();
  if (!player) return { isMatch: false, isPlaying: false };

  const currentId = getCurrentlyPlayingTrackId(player);
  const isMatch = Boolean(currentId && currentId === String(trackId));
  return { isMatch, isPlaying: isMatch && isSonataPlaying(player) };
}

export function isTrailerCurrentlyPlaying(target: TrailerTarget | undefined): boolean {
  if (!target) return false;
  const svc = getTrailerService();
  const targetObj = typeof target === 'object' ? target : null;
  const targetKey = targetObj
    ? targetObj.uid && targetObj.kind
      ? `${targetObj.uid}:${targetObj.kind}`
      : String(targetObj.id ?? targetObj.albumId ?? targetObj.uuid ?? targetObj.kind ?? '')
    : String(target);
  const targetIdStr = targetObj
    ? String(targetObj.id ?? targetObj.albumId ?? targetObj.uuid ?? targetObj.kind ?? '')
    : String(target);

  const modal = asRecord(svc?.modal);
  if (svc && modal?.isOpened) {
    const activeId = String(svc.id ?? '');
    if (activeId && (activeId === targetKey || activeId === targetIdStr)) {
      return true;
    }
  }

  const player = getSafeActivePlayer();
  if (!player) return false;
  const ctx = asRecord(player.contextController?.currentContext);
  const ctxData = asRecord(ctx?.contextData ?? ctx?.data);
  const isTrailer = ctxData?.trailer === true || player.id === 'TRAILER';
  if (!isTrailer || !isSonataPlaying(player)) return false;

  const meta = asRecord(ctxData?.meta ?? ctx?.meta);
  const metaId = String(meta?.id ?? meta?.uuid ?? '');
  if (metaId && (metaId === targetIdStr || metaId === targetKey)) return true;

  if (targetObj?.uid && targetObj.kind) {
    const metaUid = String(meta?.uid ?? '');
    const metaKind = String(meta?.kind ?? '');
    if (metaUid === String(targetObj.uid) && metaKind === String(targetObj.kind)) return true;
  }
  return false;
}

export function isAlbumCurrentlyPlaying(albumId: string | number | undefined): PlaybackMatchState {
  if (albumId === undefined || albumId === null || albumId === '') {
    return { isMatch: false, isPlaying: false };
  }
  const targetIdStr = String(albumId).trim();
  const svc = getTrailerService();
  if (asRecord(svc?.modal)?.isOpened) {
    return { isMatch: false, isPlaying: false };
  }

  const core = getSonataCore();
  const player = getSafeActivePlayer();
  const fallbackPlayer = core?.playbackController?.getPlayback?.();
  const currentEntity = asRecord(
    unwrapVal(player?.queueController?.queue?.state?.currentEntity) ??
      unwrapVal(fallbackPlayer?.queueController?.queue?.state?.currentEntity),
  );
  const ctx = asRecord(
    currentEntity?.context ??
      player?.contextController?.currentContext ??
      fallbackPlayer?.contextController?.currentContext,
  );
  const ctxData = asRecord(ctx?.contextData ?? ctx?.data);
  if (ctxData?.trailer === true || player?.id === 'TRAILER') {
    return { isMatch: false, isPlaying: false };
  }

  let isMatch = false;

  const activePlayback = asRecord(unwrapVal(core?.playbackController?.activePlayback));
  if (activePlayback) {
    const apType = activePlayback.type ?? asRecord(activePlayback.data)?.type;
    const apId = String(
      activePlayback.id ?? activePlayback.albumId ?? asRecord(activePlayback.meta)?.id ?? '',
    );
    if (
      (apType === 'album' || !apType) &&
      (apId === targetIdStr || apId.endsWith(`:${targetIdStr}`))
    ) {
      isMatch = true;
    }
  }

  if (!isMatch && (ctx || ctxData)) {
    const ctxType = ctx?.type ?? asRecord(ctx?.data)?.type ?? ctxData?.type;
    const ctxId = String(ctx?.id ?? asRecord(ctx?.data)?.id ?? ctxData?.id ?? '');
    const ctxMetaId = String(
      asRecord(ctx?.meta)?.id ??
        asRecord(asRecord(ctx?.data)?.meta)?.id ??
        asRecord(ctxData?.meta)?.id ??
        '',
    );
    if (ctxType === 'album' || ctxId.startsWith('album:')) {
      if (ctxMetaId === targetIdStr || ctxId === targetIdStr || ctxId === `album:${targetIdStr}`) {
        isMatch = true;
      }
    } else if (ctxMetaId === targetIdStr) {
      isMatch = true;
    }
  }

  if (!isMatch) {
    const entity = asRecord(currentEntity?.entity);
    const track = asRecord(
      entity?.data ??
        entity?.entityData ??
        unwrapVal(player?.playbackState?.playerState?.track) ??
        unwrapVal(fallbackPlayer?.playbackState?.playerState?.track) ??
        activePlayback?.track,
    );
    if (track) {
      const meta = asRecord(track.meta);
      const albums = (track.albums ?? meta?.albums) as unknown[] | undefined;
      const tAlbumId = track.albumId ?? meta?.albumId ?? asRecord(track.album)?.id;
      if (Array.isArray(albums)) {
        if (albums.some((a) => String(asRecord(a)?.id ?? a) === targetIdStr)) {
          isMatch = true;
        }
      } else if (tAlbumId !== undefined && String(tAlbumId) === targetIdStr) {
        isMatch = true;
      } else if (
        track.album !== undefined &&
        String(asRecord(track.album)?.id ?? track.album) === targetIdStr
      ) {
        isMatch = true;
      }
    }
  }

  return { isMatch, isPlaying: isMatch && isSonataPlaying(player) };
}

export function isStationCurrentlyPlaying(item: VibeStationTarget | undefined): PlaybackMatchState {
  if (!item) return { isMatch: false, isPlaying: false };
  const player = getSafeActivePlayer();
  if (!player) return { isMatch: false, isPlaying: false };

  const ctx = asRecord(player.contextController?.currentContext);
  if (!ctx) return { isMatch: false, isPlaying: false };

  const ctxData = asRecord(ctx.data);
  const ctxMetaId = String(asRecord(ctx.meta)?.id ?? asRecord(ctxData?.meta)?.id ?? '');
  const rawSeeds = (asRecord(ctx.meta)?.seeds ?? ctxData?.seeds ?? []) as unknown[];
  const ctxSeeds = Array.isArray(rawSeeds) ? rawSeeds.map(String) : [];

  const targetStationId = item.stationId ? String(item.stationId) : '';
  const itemSeeds = Array.isArray(item.seeds) ? item.seeds.map(String) : [];

  let isMatch = false;
  if (targetStationId && (ctxMetaId === targetStationId || ctxSeeds.includes(targetStationId))) {
    isMatch = true;
  } else if (itemSeeds.length > 0 && ctxSeeds.length > 0) {
    if (itemSeeds.some((s) => ctxSeeds.includes(s))) {
      isMatch = true;
    }
  }

  return { isMatch, isPlaying: isMatch && isSonataPlaying(player) };
}

export function isPlaylistCurrentlyPlaying(
  playlistId: string | number | undefined,
  playlistObj?: PlaylistReference,
): PlaybackMatchState {
  if (!playlistId && !playlistObj) return { isMatch: false, isPlaying: false };
  const core = getSonataCore();
  const player = getSafeActivePlayer();
  const fallbackPlayer = core?.playbackController?.getPlayback?.();

  const currentEntity = asRecord(
    unwrapVal(player?.queueController?.queue?.state?.currentEntity) ??
      unwrapVal(fallbackPlayer?.queueController?.queue?.state?.currentEntity),
  );
  const ctx = asRecord(
    currentEntity?.context ??
      player?.contextController?.currentContext ??
      fallbackPlayer?.contextController?.currentContext,
  );
  const ctxData = asRecord(ctx?.contextData ?? ctx?.data);
  if (ctxData?.trailer === true || player?.id === 'TRAILER') {
    return { isMatch: false, isPlaying: false };
  }

  const uuid = String(playlistObj?.playlistUuid ?? playlistObj?.uuid ?? playlistId ?? '');
  const kind = playlistObj?.kind !== undefined ? String(playlistObj.kind) : null;
  const uid = playlistObj?.uid !== undefined ? String(playlistObj.uid) : null;
  const key = uid && kind ? `${uid}:${kind}` : null;

  let isMatch = false;

  const activePlayback = asRecord(unwrapVal(core?.playbackController?.activePlayback));
  if (activePlayback) {
    const apType = activePlayback.type ?? asRecord(activePlayback.data)?.type;
    const apId = String(activePlayback.id ?? asRecord(activePlayback.meta)?.id ?? '');
    if (apType === 'playlist' || !apType) {
      if (uuid && (apId === uuid || apId.endsWith(`:${uuid}`))) isMatch = true;
      else if (key && (apId === key || apId.endsWith(`:${kind}`))) isMatch = true;
      else if (kind && apId.endsWith(`:${kind}`)) isMatch = true;
    }
  }

  if (!isMatch && (ctx || ctxData)) {
    const ctxType = ctx?.type ?? asRecord(ctx?.data)?.type ?? ctxData?.type;
    const meta = asRecord(ctx?.meta ?? asRecord(ctx?.data)?.meta ?? ctxData?.meta);
    const ctxMetaId = String(meta?.id ?? ctx?.id ?? ctxData?.id ?? '');
    const ctxUuid = String(meta?.uuid ?? meta?.playlistUuid ?? '');
    const ctxKind = String(meta?.kind ?? '');
    const ctxUid = String(meta?.uid ?? '');

    if (ctxType === 'playlist' || ctxMetaId.includes(':') || ctxUuid) {
      if (uuid && (ctxMetaId === uuid || ctxUuid === uuid || ctxMetaId.endsWith(`:${uuid}`))) {
        isMatch = true;
      } else if (
        key &&
        (ctxMetaId === key ||
          ctxMetaId === `playlist:${key}` ||
          ctxMetaId.endsWith(`:${key}`) ||
          ctxMetaId.endsWith(`:${kind}`))
      ) {
        isMatch = true;
      } else if (kind && (ctxKind === kind || ctxMetaId.endsWith(`:${kind}`))) {
        if (!uid || !ctxUid || ctxUid === uid) isMatch = true;
      }
    }
  }

  return { isMatch, isPlaying: isMatch && isSonataPlaying(player) };
}

export function isArtistCurrentlyPlaying(
  artistId: string | number | undefined,
): PlaybackMatchState {
  if (artistId === undefined || artistId === null || artistId === '') {
    return { isMatch: false, isPlaying: false };
  }
  const core = getSonataCore();
  const player = getSafeActivePlayer();
  const ctx = asRecord(
    player?.contextController?.currentContext ??
      core?.playbackController?.getPlayback?.()?.contextController?.currentContext,
  );
  const ctxData = asRecord(ctx?.contextData ?? ctx?.data);
  if (ctxData?.trailer === true || player?.id === 'TRAILER') {
    return { isMatch: false, isPlaying: false };
  }

  const targetIdStr = String(artistId);
  let isMatch = false;

  const activePlayback = asRecord(unwrapVal(core?.playbackController?.activePlayback));
  if (activePlayback?.type === 'artist' && String(activePlayback.id ?? '') === targetIdStr) {
    isMatch = true;
  }

  if (!isMatch && (ctx || ctxData)) {
    const ctxType = ctx?.type ?? asRecord(ctx?.data)?.type ?? ctxData?.type;
    const ctxMetaId = String(
      asRecord(ctx?.meta)?.id ??
        asRecord(asRecord(ctx?.data)?.meta)?.id ??
        asRecord(ctxData?.meta)?.id ??
        '',
    );
    if (ctxType === 'artist' && ctxMetaId === targetIdStr) {
      isMatch = true;
    } else if (
      ctxType === 'vibe' &&
      (ctxMetaId.includes(`artist:${targetIdStr}`) || ctxMetaId === targetIdStr)
    ) {
      isMatch = true;
    }
  }

  return { isMatch, isPlaying: isMatch && isSonataPlaying(player) };
}

export async function playVibeStation(item: VibeStationTarget): Promise<boolean> {
  const itemSeeds = Array.isArray(item.seeds) ? item.seeds.filter(Boolean).map(String) : [];
  const stationId = String(item.stationId ?? itemSeeds[0] ?? '').trim();
  const finalSeeds =
    itemSeeds.length > 0 ? itemSeeds : stationId ? [stationId] : ['user:onyourwave'];
  const finalStationId = stationId || finalSeeds[0] || 'user:onyourwave';

  const core = getSonataCore();
  const player = getSafeActivePlayer();

  if (core?.factory?.createContext && player) {
    try {
      const ctx = core.factory.createContext({
        data: {
          type: 'vibe',
          meta: {
            id: finalStationId,
            session: {
              wave: {
                name: item.title || finalStationId,
                stationId: finalStationId,
                seeds: finalSeeds,
              },
            },
          },
          seeds: finalSeeds,
          from: 'web-landing-discovery_block-sets_by_waves-radio-default',
          includeTracksInResponse: true,
          interactive: true,
        },
      });
      if (await safePlaySonataContext(ctx, { loadContextMeta: true })) {
        return true;
      }
    } catch {
      // Fall through to queueController fallback
    }
  }

  try {
    const qc = asRecord(player?.queueController);
    if (typeof qc?.playRadio === 'function') {
      await (qc.playRadio as (opts: unknown) => Promise<void>)({
        seeds: finalSeeds,
        autoPlay: true,
      });
      return true;
    }
    if (typeof qc?.setRadioQueue === 'function') {
      await (qc.setRadioQueue as (opts: unknown) => Promise<void>)({
        seeds: finalSeeds,
        autoPlay: true,
      });
      return true;
    }
  } catch {
    // Ignore queueController fallback errors
  }

  return false;
}

export async function playAlbumContext(albumId: string | number): Promise<boolean> {
  if (!albumId) return false;
  const core = getSonataCore();
  const player = getSafeActivePlayer();
  if (!core?.factory?.createContext || !player) return false;

  try {
    const ctx = core.factory.createContext({
      data: {
        type: 'album',
        meta: { id: String(albumId) },
        from: 'web-landing-discovery_block-new_releases-default',
      },
    });
    return await safePlaySonataContext(ctx, { loadContextMeta: true });
  } catch {
    return false;
  }
}

export async function playArtistWave(artistId: string | number): Promise<boolean> {
  if (!artistId) return false;
  const core = getSonataCore();
  const player = getSafeActivePlayer();
  if (!core?.factory?.createContext || !player) return false;

  try {
    const ctx = core.factory.createContext({
      data: {
        type: 'artist',
        wave: true,
        meta: { id: String(artistId) },
        from: 'web-artist-wave-default',
        includeTracksInResponse: true,
        interactive: true,
      },
    });
    return await safePlaySonataContext(ctx, { loadContextMeta: true });
  } catch {
    return false;
  }
}

export function getYmUserId(): string | number | null {
  const root = asRecord(getRootModel());
  const user = asRecord(root?.user);
  const accountData = asRecord(asRecord(user?.account)?.data);
  const uid =
    accountData?.uid ??
    user?.uid ??
    asRecord(root?.userState)?.uid ??
    (window as unknown as { __ym_user_id?: string | number }).__ym_user_id ??
    null;
  return typeof uid === 'string' || typeof uid === 'number' ? uid : null;
}

export async function playPlaylistTrackContext(
  playlistData: PlaylistReference | string | null | undefined,
  trackId?: string | number,
  trackObj?: UnknownRecord,
  options: { from?: string; index?: number } = {},
): Promise<boolean> {
  if (!playlistData && !trackId) return false;

  const core = getSonataCore();
  const player = getSafeActivePlayer();

  const playlistObj: PlaylistReference =
    typeof playlistData === 'object' && playlistData !== null ? playlistData : {};
  const uuid =
    playlistObj.playlistUuid ??
    playlistObj.uuid ??
    (typeof playlistData === 'string' ? playlistData : '');
  const uid = playlistObj.uid ?? playlistObj.owner?.uid ?? getYmUserId();
  const kind = playlistObj.kind ?? playlistObj.playlistKind ?? null;

  let albumId: string | number | null = null;
  if (trackObj) {
    const albums = trackObj.albums as Array<{ id?: string | number }> | undefined;
    const rawAlbum = trackObj.album;
    const candidate =
      albums?.[0]?.id ??
      (trackObj.albumId as string | number | undefined) ??
      (asRecord(rawAlbum)?.id as string | number | undefined) ??
      (typeof rawAlbum === 'string' || typeof rawAlbum === 'number' ? rawAlbum : null);
    if (candidate !== undefined && candidate !== null) albumId = candidate;
  }

  if (core?.factory?.createContext && player) {
    if ((uid && kind) || uuid) {
      try {
        const playlistIdStr = uid && kind ? `${uid}:${kind}` : String(uuid);
        const meta: UnknownRecord = {
          id: playlistIdStr,
          playlistId: playlistIdStr,
          key: playlistIdStr,
        };
        if (uuid) {
          meta.uuid = String(uuid);
          meta.playlistUuid = String(uuid);
        }
        if (uid) meta.uid = Number(uid) || uid;
        if (kind) meta.kind = Number(kind) || kind;
        if (playlistObj.owner) meta.owner = playlistObj.owner;
        if (playlistObj.title) meta.title = playlistObj.title;

        const ctx = core.factory.createContext({
          data: {
            type: 'playlist',
            meta,
            from: options.from ?? playlistObj.from ?? 'web-landing-all_chart-default',
            includeTracksInResponse: true,
            interactive: true,
          },
        });

        const queueParams = trackId
          ? {
              entityId: String(trackId),
              initialTrackId: String(trackId),
              trackId: String(trackId),
              index: typeof options.index === 'number' ? options.index : 0,
            }
          : undefined;

        if (await safePlaySonataContext(ctx, { loadContextMeta: true, queueParams })) {
          return true;
        }
      } catch {
        // Fall through to album fallback
      }
    }

    if (!albumId && trackId) {
      try {
        const resp = await fetch(
          `https://api.music.yandex.ru/tracks/${encodeURIComponent(String(trackId))}`,
          { credentials: 'include' },
        );
        if (resp.ok) {
          const json = (await resp.json()) as {
            result?: Array<{ albums?: Array<{ id?: string | number }>; albumId?: string | number }>;
          };
          const item = json.result?.[0];
          albumId = item?.albums?.[0]?.id ?? item?.albumId ?? null;
        }
      } catch {
        // Ignore lookup errors
      }
    }

    if (albumId) {
      try {
        const albumCtx = core.factory.createContext({
          data: {
            type: 'album',
            meta: { id: String(albumId) },
            from: 'web-landing-discovery_block-premiere-default',
            includeTracksInResponse: true,
            interactive: true,
          },
        });
        const played = await safePlaySonataContext(albumCtx, {
          loadContextMeta: true,
          queueParams: trackId
            ? {
                initialTrackId: String(trackId),
                trackId: String(trackId),
                entityId: String(trackId),
              }
            : undefined,
        });
        if (played) return true;
      } catch {
        // Fall through to queue fallback
      }
    }
  }

  if (player && trackId && typeof player.setEntityByIndex === 'function') {
    try {
      const list = unwrapVal(player.queueController?.queue?.state?.entityList) as
        | UnknownRecord[]
        | undefined;
      if (Array.isArray(list)) {
        const idx = list.findIndex((e) => {
          const ent = asRecord(e.entity);
          const id = ent?.id ?? e.id ?? asRecord(ent?.data)?.id;
          return String(id) === String(trackId);
        });
        if (idx !== -1) {
          player.setEntityByIndex(idx);
          if (typeof player.play === 'function') void player.play();
          return true;
        }
      }
    } catch {
      // Ignore
    }
  }

  return false;
}

export async function playAlbumTrailer(albumId: string | number): Promise<boolean> {
  if (!albumId) return false;
  const targetIdStr = String(albumId);

  try {
    const svc = getTrailerService();
    if (svc && typeof svc.openAlbumTrailer === 'function') {
      (svc.openAlbumTrailer as (id: string) => void)(targetIdStr);
      return true;
    }
  } catch {
    // Fall through to Sonata trailer context
  }

  const core = getSonataCore();
  const player = getSafeActivePlayer();
  if (core?.factory?.createContext && player) {
    try {
      const ctx = core.factory.createContext({
        data: {
          type: 'album',
          trailer: true,
          meta: { id: targetIdStr },
          from: 'web-album-trailer-default',
          includeTracksInResponse: true,
          interactive: true,
        },
      });
      return await safePlaySonataContext(ctx, { loadContextMeta: true });
    } catch {
      return false;
    }
  }
  return false;
}

export async function playPlaylistTrailer(target: TrailerTarget): Promise<boolean> {
  if (!target) return false;
  const targetObj = typeof target === 'object' ? (target.playlist ?? target) : null;
  const uuid = String(
    targetObj?.playlistUuid ?? targetObj?.uuid ?? (typeof target === 'string' ? target : ''),
  );
  let uid = targetObj?.uid ?? null;
  let kind = targetObj?.kind ?? null;

  if ((!uid || !kind) && uuid) {
    const escapedUuid = typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(uuid) : uuid;
    const el = document.querySelector(
      `[data-item-id="${escapedUuid}"][data-playlist-uid], [data-item-id="${escapedUuid}"] [data-playlist-uid]`,
    );
    const holder = el?.hasAttribute('data-playlist-uid')
      ? el
      : el?.querySelector('[data-playlist-uid]');
    if (holder) {
      uid = holder.getAttribute('data-playlist-uid') ?? uid;
      kind = holder.getAttribute('data-playlist-kind') ?? kind;
    }
  }

  const playlistKey = uid && kind ? `${uid}:${kind}` : uuid;
  if (!playlistKey) return false;

  try {
    const svc = getTrailerService();
    if (svc && typeof svc.openPlaylistTrailer === 'function') {
      (svc.openPlaylistTrailer as (key: string) => void)(playlistKey);
      return true;
    }
    if (svc && typeof svc.playPlaylistTrailer === 'function') {
      await (svc.playPlaylistTrailer as (opts: unknown) => Promise<void>)({
        uid: Number(uid) || uid,
        kind: Number(kind) || kind,
        uuid,
      });
      return true;
    }
    if (svc && typeof svc.playTrailer === 'function') {
      await (svc.playTrailer as (opts: unknown) => Promise<void>)({
        type: 'playlist',
        id: playlistKey,
        uid,
        kind,
        uuid,
      });
      return true;
    }
  } catch {
    // Fall through to Sonata trailer context
  }

  const core = getSonataCore();
  const player = getSafeActivePlayer();
  if (core?.factory?.createContext && player) {
    try {
      const meta: UnknownRecord = { id: playlistKey };
      if (uid) meta.uid = Number(uid) || uid;
      if (kind) meta.kind = Number(kind) || kind;
      if (uuid) meta.uuid = uuid;
      const ctx = core.factory.createContext({
        data: {
          type: 'playlist',
          trailer: true,
          meta,
          from: 'web-playlist-trailer-default',
          includeTracksInResponse: true,
          interactive: true,
        },
      });
      return await safePlaySonataContext(ctx, { loadContextMeta: true });
    } catch {
      return false;
    }
  }
  return false;
}

export async function handleTrailerPlay(target: TrailerTarget, trackIndex = 0): Promise<boolean> {
  if (!target) return false;
  const isPlaylist =
    (typeof target === 'object' &&
      (target.type === 'liked_playlist_item' ||
        Boolean(target.playlist) ||
        Boolean(target.kind) ||
        Boolean(target.playlistUuid))) ||
    (typeof target === 'string' &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(target.trim()));

  if (isPlaylist) {
    return playPlaylistTrailer(target);
  }

  const albumId =
    typeof target === 'object' ? (target.albumId ?? target.id ?? target.album?.id) : target;
  if (!albumId) return false;

  const svc = getTrailerService();
  if (svc) {
    if (typeof svc.openAlbumTrailer === 'function') {
      try {
        (svc.openAlbumTrailer as (id: string) => void)(String(albumId));
        return true;
      } catch {
        // Ignore
      }
    }
    if (typeof svc.playTrailer === 'function') {
      try {
        await (svc.playTrailer as (opts: unknown) => Promise<void>)({
          albumId: Number(albumId) || albumId,
          startTrackIndex: trackIndex,
        });
        return true;
      } catch {
        // Ignore
      }
    }
  }

  return playAlbumTrailer(albumId);
}

/**
 * Opens Yandex Music's native TrackModal sidebar for a trackId/albumId.
 */
export function openTrackInfoModal(
  trackId: string | number,
  albumId?: string | number | null,
): boolean {
  if (!trackId) return false;
  const root = getRootModel();
  const trackModel = root?.track;
  if (trackModel && typeof trackModel.open === 'function') {
    try {
      trackModel.open({
        trackId: Number(trackId) || (trackId as unknown as number),
        albumId: albumId ? Number(albumId) || null : null,
      });
      return true;
    } catch {
      return false;
    }
  }
  return false;
}

function getPinsCollection(): UnknownRecord | null {
  const root = asRecord(getRootModel());
  return asRecord(root?.pinsCollection ?? asRecord(root?.collections)?.pins);
}

function mapLikeHasTrue(items: unknown, idStr: string): boolean {
  const rec = asRecord(items);
  if (!rec || typeof rec.has !== 'function') return false;
  try {
    if ((rec.has as (k: string) => boolean)(idStr)) {
      const val = typeof rec.get === 'function' ? (rec.get as (k: string) => unknown)(idStr) : true;
      return val === '1' || val === 1 || val === true;
    }
  } catch {
    return false;
  }
  return false;
}

export function isTrackLiked(trackId: string | number | undefined): boolean {
  if (!trackId) return false;
  const idStr = String(trackId);
  const root = getRootModel();
  try {
    if (typeof root?.library?.isTrackLiked === 'function') {
      const res = root.library.isTrackLiked(idStr);
      if (typeof res === 'boolean') return res;
    }
  } catch {
    // Fallback to map check
  }
  return mapLikeHasTrue(root?.library?.tracks?.items, idStr);
}

export function isAlbumLiked(albumId: string | number | undefined): boolean {
  if (!albumId) return false;
  const idStr = String(albumId);
  const root = getRootModel();
  try {
    if (typeof root?.library?.isAlbumLiked === 'function') {
      const res = root.library.isAlbumLiked(idStr);
      if (typeof res === 'boolean') return res;
    }
  } catch {
    // Fallback
  }
  return mapLikeHasTrue(root?.library?.albums?.items, idStr);
}

export function isArtistLiked(artistId: string | number | undefined): boolean {
  if (!artistId) return false;
  const idStr = String(artistId);
  const root = getRootModel();
  try {
    if (typeof root?.library?.isArtistLiked === 'function') {
      const res = root.library.isArtistLiked(idStr);
      if (typeof res === 'boolean') return res;
    }
  } catch {
    // Fallback
  }
  return mapLikeHasTrue(root?.library?.artists?.items, idStr);
}

export function isAlbumPinned(albumId: string | number | undefined): boolean {
  if (!albumId) return false;
  const pins = getPinsCollection();
  if (!pins) return false;
  const idStr = String(albumId);
  const pinKey = `album_item${idStr}`;

  try {
    if (typeof pins.isPinned === 'function' && (pins.isPinned as (k: string) => boolean)(pinKey)) {
      return true;
    }
    const idx = asRecord(pins.index);
    if (typeof idx?.has === 'function' && (idx.has as (k: string) => boolean)(pinKey)) {
      return true;
    }
    if (Array.isArray(pins.items)) {
      return pins.items.some((it) => {
        const r = asRecord(it);
        const itId =
          asRecord(r?.data)?.id ??
          r?.id ??
          r?.entityId ??
          asRecord(r?.album)?.id ??
          asRecord(r?.meta)?.id;
        return String(itId) === idStr;
      });
    }
  } catch {
    // Ignore
  }
  return false;
}

export function isArtistPinned(artistId: string | number | undefined): boolean {
  if (!artistId) return false;
  const pins = getPinsCollection();
  if (!pins) return false;
  const idStr = String(artistId);
  const numId = Number(artistId) || artistId;
  const pinKey = `artist_item${idStr}`;

  try {
    if (typeof pins.isArtistPinned === 'function') {
      const fn = pins.isArtistPinned as (id: string | number) => boolean;
      if (fn(idStr) || fn(numId)) return true;
    }
    if (typeof pins.isPinned === 'function') {
      const fn = pins.isPinned as (k: string | number) => boolean;
      if (fn(pinKey) || fn(idStr) || fn(numId)) return true;
    }
    const idx = asRecord(pins.index);
    if (typeof idx?.has === 'function') {
      const fn = idx.has as (k: string | number) => boolean;
      if (fn(pinKey) || fn(idStr) || fn(numId)) return true;
    }
    if (Array.isArray(pins.pinnedArtists)) {
      if (pins.pinnedArtists.some((a) => String(asRecord(a)?.id) === idStr)) return true;
    }
    if (Array.isArray(pins.items)) {
      return pins.items.some((it) => {
        const r = asRecord(it);
        const itId =
          asRecord(r?.data)?.id ??
          r?.id ??
          r?.entityId ??
          asRecord(r?.artist)?.id ??
          asRecord(r?.meta)?.id;
        return String(itId) === idStr;
      });
    }
  } catch {
    // Ignore
  }
  return false;
}

export function isPlaylistPinned(
  playlistId: string | number | undefined,
  playlistObj?: PlaylistReference,
): boolean {
  if (!playlistId && !playlistObj) return false;
  const pins = getPinsCollection();
  if (!pins) return false;
  const uuid = String(playlistObj?.playlistUuid ?? playlistObj?.uuid ?? playlistId ?? '');
  const kind = playlistObj?.kind !== undefined ? String(playlistObj.kind) : null;
  const uid = playlistObj?.uid !== undefined ? String(playlistObj.uid) : null;
  const key = uid && kind ? `${uid}:${kind}` : null;

  try {
    if (typeof pins.isPinned === 'function') {
      const fn = pins.isPinned as (k: string) => boolean;
      if (uuid && fn(`playlist_item${uuid}`)) return true;
      if (key && fn(`playlist_item${key}`)) return true;
    }
    const idx = asRecord(pins.index);
    if (typeof idx?.has === 'function') {
      const fn = idx.has as (k: string) => boolean;
      if (uuid && fn(`playlist_item${uuid}`)) return true;
      if (key && fn(`playlist_item${key}`)) return true;
    }
    if (Array.isArray(pins.items)) {
      return pins.items.some((it) => {
        const r = asRecord(it);
        const itId = String(
          asRecord(r?.data)?.id ??
            asRecord(r?.data)?.uuid ??
            r?.id ??
            r?.entityId ??
            asRecord(r?.meta)?.id ??
            '',
        );
        return (Boolean(uuid) && itId === uuid) || (Boolean(key) && itId === key);
      });
    }
  } catch {
    // Ignore
  }
  return false;
}

export async function togglePinAlbum(
  albumId: string | number,
  shouldBePinned?: boolean,
): Promise<boolean> {
  if (!albumId) return false;
  const numId = Number(albumId) || albumId;
  const pins = getPinsCollection();
  const isCurrentlyPinned =
    typeof shouldBePinned === 'boolean' ? !shouldBePinned : isAlbumPinned(albumId);
  const method = isCurrentlyPinned ? 'DELETE' : 'PUT';

  if (!isCurrentlyPinned && typeof pins?.toggleAlbumPin === 'function') {
    try {
      await (pins.toggleAlbumPin as (opts: { id: string | number }) => Promise<unknown>)({
        id: numId,
      });
      return true;
    } catch {
      // Fallback to REST
    }
  }

  try {
    const res = await fetch('https://api.music.yandex.ru/pin/album', {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: numId }),
      credentials: 'include',
    });
    if (typeof pins?.getData === 'function') {
      void (pins.getData as () => Promise<unknown>)().catch(() => {});
    }
    return res.ok;
  } catch {
    return false;
  }
}

export async function togglePinArtist(
  artistId: string | number,
  shouldBePinned?: boolean,
): Promise<boolean> {
  if (!artistId) return false;
  const numId = Number(artistId) || artistId;
  const pinKey = `artist_item${artistId}`;
  const pins = getPinsCollection();
  const isCurrentlyPinned =
    typeof shouldBePinned === 'boolean' ? !shouldBePinned : isArtistPinned(artistId);

  if (typeof pins?.toggleArtistPin === 'function') {
    try {
      await (
        pins.toggleArtistPin as (opts: { id: string | number }, key: string) => Promise<unknown>
      )({ id: numId }, pinKey);
      return true;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('no longer part of a state tree') || msg.includes('AnonymousModel')) {
        return true;
      }
    }
  }

  const method = isCurrentlyPinned ? 'DELETE' : 'POST';
  try {
    let resp = await fetch('https://api.music.yandex.ru/pin/artist', {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: numId }),
      credentials: 'include',
    });
    if (!resp.ok && !isCurrentlyPinned && (resp.status === 405 || resp.status === 404)) {
      resp = await fetch('https://api.music.yandex.ru/pin/artist', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: numId }),
        credentials: 'include',
      });
    }
    if (isCurrentlyPinned && typeof pins?.deletePin === 'function') {
      try {
        (pins.deletePin as (key: string) => void)(pinKey);
      } catch {
        // Ignore
      }
    }
    return resp.ok;
  } catch {
    return false;
  }
}

export async function togglePinPlaylist(
  playlistId: string | number | undefined,
  shouldBePinned?: boolean,
  playlistObj?: PlaylistReference,
): Promise<boolean> {
  if (!playlistId && !playlistObj) return false;
  const pins = getPinsCollection();
  const isCurrentlyPinned =
    typeof shouldBePinned === 'boolean'
      ? !shouldBePinned
      : isPlaylistPinned(playlistId, playlistObj);
  const method = isCurrentlyPinned ? 'DELETE' : 'PUT';
  const uuid = playlistObj?.playlistUuid ?? playlistObj?.uuid ?? playlistId;
  const uid = playlistObj?.uid ?? getYmUserId();
  const kind = playlistObj?.kind;

  if (!isCurrentlyPinned && typeof pins?.togglePlaylistPin === 'function') {
    try {
      await (pins.togglePlaylistPin as (opts: unknown) => Promise<unknown>)({ uuid, uid, kind });
      return true;
    } catch {
      // Fallback to REST
    }
  }

  try {
    const bodyObj =
      uid && kind
        ? { uid: Number(uid) || uid, kind: Number(kind) || kind }
        : { uuid: String(uuid) };
    const res = await fetch('https://api.music.yandex.ru/pin/playlist', {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(bodyObj),
      credentials: 'include',
    });
    if (typeof pins?.getData === 'function') {
      void (pins.getData as () => Promise<unknown>)().catch(() => {});
    }
    return res.ok;
  } catch {
    return false;
  }
}

function buildYmAjaxHeaders(uid: string | number): Record<string, string> {
  return {
    'accept-language': 'ru',
    'x-requested-with': 'XMLHttpRequest',
    'x-yandex-music-client': 'YandexMusicWebNext/1.0.0',
    'x-yandex-music-multi-auth-user-id': String(uid),
    'x-yandex-music-without-invocation-info': '1',
  };
}

export async function toggleLikeTrack(
  trackId: string | number,
  isCurrentlyLiked?: boolean,
  albumId?: string | number,
): Promise<boolean> {
  if (!trackId) return false;
  const liked = isCurrentlyLiked ?? isTrackLiked(trackId);
  const root = getRootModel();
  const idStr = String(trackId);
  const uid = getYmUserId();

  if (typeof root?.library?.toggleTrackLike === 'function' && uid) {
    try {
      const res = await root.library.toggleTrackLike({
        entityId: idStr,
        userId: Number(uid) || (uid as unknown as number),
        albumId: albumId ? String(albumId) : undefined,
      });
      if (res === 'ok' || (res as unknown) === true) return true;
    } catch {
      // Fallback to REST
    }
  }

  if (!uid) return false;
  const targetEntity = albumId ? `${idStr}:${albumId}` : idStr;
  const url = !liked
    ? `https://api.music.yandex.ru/users/${uid}/likes/tracks/add?track-id=${encodeURIComponent(targetEntity)}`
    : `https://api.music.yandex.ru/users/${uid}/likes/tracks/${encodeURIComponent(targetEntity)}/remove`;

  try {
    const resp = await fetch(url, {
      method: 'POST',
      headers: buildYmAjaxHeaders(uid),
      credentials: 'include',
    });
    if (resp.ok && typeof root?.library?.getData === 'function') {
      void root.library.getData().catch(() => {});
    }
    return resp.ok;
  } catch {
    return false;
  }
}

export async function dislikeTrack(trackId: string | number): Promise<boolean> {
  const uid = getYmUserId();
  if (!uid || !trackId) return false;
  try {
    const resp = await fetch(
      `https://api.music.yandex.ru/users/${uid}/dislikes/tracks/add?track-id=${encodeURIComponent(String(trackId))}`,
      {
        method: 'POST',
        headers: buildYmAjaxHeaders(uid),
        credentials: 'include',
      },
    );
    return resp.ok;
  } catch {
    return false;
  }
}

export async function toggleLikeAlbum(
  albumId: string | number,
  isCurrentlyLiked: boolean,
): Promise<boolean> {
  if (!albumId) return false;
  const root = getRootModel();
  const idStr = String(albumId);
  const uid = getYmUserId();

  if (typeof root?.library?.toggleAlbumLike === 'function' && uid) {
    try {
      const res = await root.library.toggleAlbumLike({
        entityId: idStr,
        userId: Number(uid) || (uid as unknown as number),
      });
      if (res === 'ok' || (res as unknown) === true) return true;
    } catch {
      // Fallback to REST
    }
  }

  if (!uid) return false;
  const url = !isCurrentlyLiked
    ? `https://api.music.yandex.ru/users/${uid}/likes/albums/add?album-id=${encodeURIComponent(idStr)}`
    : `https://api.music.yandex.ru/users/${uid}/likes/albums/${encodeURIComponent(idStr)}/remove`;

  try {
    const resp = await fetch(url, {
      method: 'POST',
      headers: buildYmAjaxHeaders(uid),
      credentials: 'include',
    });
    if (resp.ok && typeof root?.library?.getData === 'function') {
      void root.library.getData().catch(() => {});
    }
    return resp.ok;
  } catch {
    return false;
  }
}

export async function toggleLikeArtist(
  artistId: string | number,
  isCurrentlyLiked: boolean,
): Promise<boolean> {
  if (!artistId) return false;
  const root = getRootModel();
  const idStr = String(artistId);
  const uid = getYmUserId();

  if (typeof root?.library?.toggleArtistLike === 'function' && uid) {
    try {
      const res = await root.library.toggleArtistLike({
        entityId: idStr,
        userId: Number(uid) || (uid as unknown as number),
      });
      if (res === 'ok' || (res as unknown) === true) return true;
    } catch {
      // Fallback to REST
    }
  }

  if (!uid) return false;
  const url = !isCurrentlyLiked
    ? `https://api.music.yandex.ru/users/${uid}/likes/artists/add?artist-id=${encodeURIComponent(idStr)}`
    : `https://api.music.yandex.ru/users/${uid}/likes/artists/${encodeURIComponent(idStr)}/remove`;

  try {
    const resp = await fetch(url, {
      method: 'POST',
      headers: buildYmAjaxHeaders(uid),
      credentials: 'include',
    });
    if (resp.ok && typeof root?.library?.getData === 'function') {
      void root.library.getData().catch(() => {});
    }
    return resp.ok;
  } catch {
    return false;
  }
}

export async function fetchUserPlaylists(): Promise<UserPlaylistSummary[]> {
  const uid = getYmUserId();
  if (!uid) return [];
  try {
    const res = await fetch(`https://api.music.yandex.ru/users/${uid}/playlists/list`, {
      headers: buildYmAjaxHeaders(uid),
      credentials: 'include',
    });
    if (!res.ok) return [];
    const json = (await res.json()) as { result?: UserPlaylistSummary[] };
    return Array.isArray(json.result) ? json.result : [];
  } catch {
    return [];
  }
}

export async function addTrackToUserPlaylist(
  kind: string | number,
  trackId: string | number,
  albumId?: string | number,
): Promise<boolean> {
  const uid = getYmUserId();
  if (!uid || !kind || !trackId) return false;
  try {
    const getRes = await fetch(
      `https://api.music.yandex.ru/users/${uid}/playlists/${encodeURIComponent(String(kind))}`,
      { headers: buildYmAjaxHeaders(uid), credentials: 'include' },
    );
    if (!getRes.ok) return false;
    const plData = (await getRes.json()) as { result?: { revision?: number } };
    const revision = plData.result?.revision ?? 0;
    const diff = JSON.stringify([
      {
        op: 'insert',
        at: 0,
        tracks: [{ id: String(trackId), albumId: albumId ? String(albumId) : undefined }],
      },
    ]);
    const postRes = await fetch(
      `https://api.music.yandex.ru/users/${uid}/playlists/${encodeURIComponent(String(kind))}/change-relative`,
      {
        method: 'POST',
        headers: {
          ...buildYmAjaxHeaders(uid),
          'content-type': 'application/x-www-form-urlencoded; charset=UTF-8',
        },
        body: `diff=${encodeURIComponent(diff)}&revision=${revision}`,
        credentials: 'include',
      },
    );
    return postRes.ok;
  } catch {
    return false;
  }
}

// =========================================================================
// Next.js App Router & Universal SPA Navigation (Electron & Web)
// =========================================================================

let cachedYmRouter: YmRouterLike | null = null;
let isNavigating = false;

function isStrictAppRouter(val: unknown): val is YmRouterLike {
  const r = asRecord(val);
  return Boolean(
    r &&
      typeof r.push === 'function' &&
      typeof r.replace === 'function' &&
      typeof r.back === 'function' &&
      (typeof r.prefetch === 'function' || typeof r.refresh === 'function'),
  );
}

function isRouterLike(val: unknown): val is YmRouterLike {
  const r = asRecord(val);
  if (!r || typeof r.push !== 'function' || typeof r.replace !== 'function') {
    return false;
  }
  return (
    typeof r.back === 'function' ||
    typeof r.prefetch === 'function' ||
    typeof r.refresh === 'function'
  );
}

function isSpaRouterInstance(val: unknown): val is YmRouterLike {
  const r = asRecord(val);
  return Boolean(r && !Array.isArray(r) && typeof r.push === 'function');
}

function extractYmSpaRouter(val: unknown): YmRouterLike | null {
  const rec = asRecord(val);
  if (!rec || !('core' in rec)) return null;
  return isSpaRouterInstance(rec.router) ? rec.router : null;
}

function extractRouterFromFiberNode(
  node: UnknownRecord,
  extractor: (val: unknown) => YmRouterLike | null,
): YmRouterLike | null {
  const props = asRecord(node.memoizedProps);
  const fromValue = extractor(props?.value);
  if (fromValue) return fromValue;
  const fromRouterProp = extractor(props?.router);
  if (fromRouterProp) return fromRouterProp;

  // React 18/19 context dependencies linked list
  const deps = asRecord(node.dependencies);
  let ctxItem = asRecord(deps?.firstContext);
  let guard = 0;
  while (ctxItem && guard < 30) {
    guard++;
    const ctx = asRecord(ctxItem.context);
    const val = ctx?._currentValue ?? ctx?._currentValue2;
    const fromCtx = extractor(val);
    if (fromCtx) return fromCtx;
    ctxItem = asRecord(ctxItem.next);
  }
  return null;
}

function findRouterViaDomFibers(
  extractor: (val: unknown) => YmRouterLike | null,
): YmRouterLike | null {
  try {
    const anchors = Array.from(
      document.querySelectorAll(
        'aside a, nav a, [class*="Navbar"] a, [class*="Sidebar"] a, header a, [class*="PlayerBar"] button, [data-test-id="CONCERT_CARD"], main a, main button, main [role="button"]',
      ),
    ).filter(
      (el) =>
        !el.closest('#ym-vibe-live-landing-feed') &&
        !el.closest('#ym-vibe-landing-container') &&
        !el.closest('#bym-vibe-overlays-root'),
    );
    for (const anchor of anchors) {
      const rec = anchor as unknown as UnknownRecord;
      const fKey = Object.keys(rec).find((k) => k.startsWith('__reactFiber$'));
      if (!fKey) continue;
      let cur = asRecord(rec[fKey]);
      let depth = 0;
      while (cur && depth < 1000) {
        depth++;
        const found = extractRouterFromFiberNode(cur, extractor);
        if (found) return found;
        cur = asRecord(cur.return);
      }
    }
  } catch {
    // Ignore fiber walk errors
  }

  try {
    const roots: unknown[] = [
      document,
      document.documentElement,
      document.querySelector('#__next'),
      document.querySelector('#root'),
      document.querySelector('[class*="App_root"]'),
      document.body,
    ];
    for (const rootEl of roots) {
      if (!rootEl) continue;
      const rec = rootEl as unknown as UnknownRecord;
      const cKey = Object.keys(rec).find(
        (k) => k.startsWith('__reactContainer$') || k.startsWith('__reactFiber$'),
      );
      if (!cKey || !rec[cKey]) continue;
      const rawStart = asRecord(rec[cKey]);
      const startNode = asRecord(rawStart?.current) ?? rawStart;
      if (!startNode) continue;

      const queue: UnknownRecord[] = [startNode];
      let visited = 0;
      while (queue.length > 0 && visited < 6000) {
        const node = queue.shift();
        visited++;
        if (!node) continue;
        const found = extractRouterFromFiberNode(node, extractor);
        if (found) return found;
        let child = asRecord(node.child);
        while (child) {
          queue.push(child);
          child = asRecord(child.sibling);
        }
      }
    }
  } catch {
    // Ignore root traversal errors
  }

  return null;
}

function findRouterViaWebpack(
  webpackChunks: unknown[] | undefined,
  matcher: (val: unknown) => val is YmRouterLike,
): YmRouterLike | null {
  if (!Array.isArray(webpackChunks)) return null;
  try {
    let webpackReq: { c?: Record<string, { exports?: unknown }> } | null = null;
    webpackChunks.push([
      [`__bym_router_probe__${Math.random()}`],
      {},
      (r: { c?: Record<string, { exports?: unknown }> }) => {
        webpackReq = r;
      },
    ]);
    const cache = (webpackReq as { c?: Record<string, { exports?: unknown }> } | null)?.c;
    if (!cache) return null;

    for (const mId of Object.keys(cache)) {
      const exp = asRecord(cache[mId]?.exports);
      if (!exp) continue;

      const candidates: unknown[] = [exp];
      const pub = exp.publicAppRouterInstance;
      const def = asRecord(exp.default);
      if (typeof pub === 'function') {
        try {
          candidates.push((pub as () => unknown)());
        } catch {
          // Ignore
        }
      } else if (pub) {
        candidates.push(pub);
      }
      if (typeof def?.publicAppRouterInstance === 'function') {
        try {
          candidates.push((def.publicAppRouterInstance as () => unknown)());
        } catch {
          // Ignore
        }
      }

      for (const val of Object.values(exp)) {
        if (val && (typeof val === 'object' || typeof val === 'function')) {
          candidates.push(val);
        }
      }

      for (const cand of candidates) {
        if (matcher(cand)) return cand;
      }
    }
  } catch {
    // Ignore webpack runtime errors
  }
  return null;
}

export function getYmRouter(): YmRouterLike | null {
  if (cachedYmRouter) return cachedYmRouter;

  const win = window as unknown as {
    __ym_spa_router?: unknown;
    __ym_router?: unknown;
    next?: { router?: unknown };
    webpackChunk_N_E?: unknown[];
  };
  if (isSpaRouterInstance(win.__ym_spa_router)) {
    cachedYmRouter = win.__ym_spa_router;
    return cachedYmRouter;
  }

  // Pass 0: Yandex Music's inner SPA router ({ router, core } React Context provider in music-spa).
  // Must take priority over Next.js's outer AppRouter, because calling the outer AppRouter in Web
  // music-spa triggers missing RSC chunk 404s and forces a full page reload.
  const spaRouter = findRouterViaDomFibers(extractYmSpaRouter);
  if (spaRouter) {
    cachedYmRouter = spaRouter;
    win.__ym_spa_router = spaRouter;
    win.__ym_router = spaRouter;
    return spaRouter;
  }

  if (isStrictAppRouter(win.__ym_router)) {
    cachedYmRouter = win.__ym_router;
    return cachedYmRouter;
  }
  if (isRouterLike(win.next?.router)) {
    cachedYmRouter = win.next.router;
    return cachedYmRouter;
  }

  // Pass 1: Strict Next.js AppRouter lookup (Electron / standard Next.js builds)
  const strictExtractor = (val: unknown): YmRouterLike | null =>
    isStrictAppRouter(val) ? val : null;
  const strict =
    findRouterViaDomFibers(strictExtractor) ??
    findRouterViaWebpack(win.webpackChunk_N_E, isStrictAppRouter);
  if (strict) {
    cachedYmRouter = strict;
    win.__ym_router = strict;
    return strict;
  }

  // Pass 2: Relaxed router fallback
  const relaxedExtractor = (val: unknown): YmRouterLike | null => (isRouterLike(val) ? val : null);
  const relaxed =
    findRouterViaDomFibers(relaxedExtractor) ??
    findRouterViaWebpack(win.webpackChunk_N_E, isRouterLike);
  if (relaxed) {
    cachedYmRouter = relaxed;
    win.__ym_router = relaxed;
    return relaxed;
  }

  return null;
}

export function isElectronMusicApp(): boolean {
  return typeof window !== 'undefined' && window.location.protocol === 'music-application:';
}

export function buildYmConcertUrl(concertId?: string | number | null): string {
  if (!concertId) return '/concerts';
  const encoded = encodeURIComponent(String(concertId));
  return isElectronMusicApp() ? `/concert?concertId=${encoded}` : `/concert/${encoded}`;
}

export function buildYmArtistUrl(artistId?: string | number | null): string {
  if (!artistId) return '#';
  const encoded = encodeURIComponent(String(artistId));
  return isElectronMusicApp() ? `/artist?artistId=${encoded}` : `/artist/${encoded}`;
}

export function buildYmAlbumUrl(
  albumId?: string | number | null,
  trackId?: string | number | null,
): string {
  if (!albumId) return '#';
  const encodedAlbum = encodeURIComponent(String(albumId));
  if (trackId) {
    const encodedTrack = encodeURIComponent(String(trackId));
    return isElectronMusicApp()
      ? `/album?albumId=${encodedAlbum}&trackId=${encodedTrack}`
      : `/album/${encodedAlbum}/track/${encodedTrack}`;
  }
  return isElectronMusicApp() ? `/album?albumId=${encodedAlbum}` : `/album/${encodedAlbum}`;
}

export function buildYmPlaylistUrl(
  playlistUuid?: string | null,
  uid?: string | number | null,
  kind?: string | number | null,
): string {
  if (playlistUuid) {
    const encodedUuid = encodeURIComponent(String(playlistUuid));
    return isElectronMusicApp()
      ? `/playlists?playlistUuid=${encodedUuid}`
      : `/playlists/${encodedUuid}`;
  }
  if (uid && kind) {
    const encodedUid = encodeURIComponent(String(uid));
    const encodedKind = encodeURIComponent(String(kind));
    return isElectronMusicApp()
      ? `/users/playlists?userId=${encodedUid}&kind=${encodedKind}`
      : `/users/${encodedUid}/playlists/${encodedKind}`;
  }
  return '/playlists';
}

export function buildYmTagUrl(tagId?: string | null): string {
  if (!tagId) return '/mixes';
  const encoded = encodeURIComponent(String(tagId));
  return isElectronMusicApp() ? `/tag?tagId=${encoded}` : `/tag/${encoded}`;
}

/**
 * Normalizes a Yandex Music internal navigation href into a safe relative pathname+query.
 * Rejects external origins and dangerous schemes (`javascript:`, `data:`).
 * Adapts entity routes between Web (`/artist/<id>`, `/album/<id>`, `/concert/<id>`, `/playlists/<uuid>`, `/tag/<id>`)
 * and Electron (`music-application:`, query-param routes).
 */
export function normalizeInternalYmPath(rawUrl: string): string | null {
  const trimmed = String(rawUrl ?? '').trim();
  if (!trimmed || trimmed.startsWith('#')) return null;
  if (/^(javascript|data|vbscript):/i.test(trimmed)) return null;

  let path = trimmed
    .replace(/^https?:\/\/music\.yandex\.(?:ru|com|by|kz)/i, '')
    .replace(/^music-application:\/\/desktop/i, '');

  // Reject any remaining external URLs
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(path) || path.startsWith('//')) {
    return null;
  }

  if (!path.startsWith('/')) {
    path = `/${path}`;
  }

  if (isElectronMusicApp()) {
    const webConcert = /^\/concert\/([^?#/]+)/.exec(path);
    if (webConcert?.[1]) return `/concert?concertId=${webConcert[1]}`;

    const webArtist = /^\/artist\/([^?#/]+)/.exec(path);
    if (webArtist?.[1]) return `/artist?artistId=${webArtist[1]}`;

    const webAlbumTrack = /^\/album\/([^?#/]+)\/track\/([^?#/]+)/.exec(path);
    if (webAlbumTrack?.[1] && webAlbumTrack?.[2]) {
      return `/album?albumId=${webAlbumTrack[1]}&trackId=${webAlbumTrack[2]}`;
    }

    const webAlbum = /^\/album\/([^?#/]+)/.exec(path);
    if (webAlbum?.[1]) return `/album?albumId=${webAlbum[1]}`;

    const webPlaylist = /^\/playlists\/([^?#/]+)/.exec(path);
    if (webPlaylist?.[1]) return `/playlists?playlistUuid=${webPlaylist[1]}`;

    const webUserPlaylist = /^\/users\/([^?#/]+)\/playlists\/([^?#/]+)/.exec(path);
    if (webUserPlaylist?.[1] && webUserPlaylist?.[2]) {
      return `/users/playlists?userId=${webUserPlaylist[1]}&kind=${webUserPlaylist[2]}`;
    }

    const webTag = /^\/tag\/([^?#/]+)/.exec(path);
    if (webTag?.[1]) return `/tag?tagId=${webTag[1]}`;
  } else {
    const qConcert = /^\/concert\?(?:[^#]*&)?concertId=([^&#]+)/.exec(path);
    if (qConcert?.[1]) return `/concert/${qConcert[1]}`;

    const qArtist = /^\/artist\?(?:[^#]*&)?artistId=([^&#]+)/.exec(path);
    if (qArtist?.[1]) return `/artist/${qArtist[1]}`;

    const qAlbum = /^\/album\?(.+)$/.exec(path);
    if (qAlbum?.[1]) {
      const params = new URLSearchParams(qAlbum[1].split('#')[0] ?? '');
      const albumId = params.get('albumId');
      const trackId = params.get('trackId');
      if (albumId && trackId) {
        return `/album/${encodeURIComponent(albumId)}/track/${encodeURIComponent(trackId)}`;
      }
      if (albumId) return `/album/${encodeURIComponent(albumId)}`;
    }

    const qPlaylist = /^\/playlists\?(?:[^#]*&)?playlistUuid=([^&#]+)/.exec(path);
    if (qPlaylist?.[1]) return `/playlists/${qPlaylist[1]}`;

    const qUserPlaylist = /^\/users\/playlists\?(.+)$/.exec(path);
    if (qUserPlaylist?.[1]) {
      const params = new URLSearchParams(qUserPlaylist[1].split('#')[0] ?? '');
      const uid = params.get('userId');
      const kind = params.get('kind');
      if (uid && kind) {
        return `/users/${encodeURIComponent(uid)}/playlists/${encodeURIComponent(kind)}`;
      }
    }

    const qTag = /^\/tag\?(?:[^#]*&)?tagId=([^&#]+)/.exec(path);
    if (qTag?.[1]) return `/tag/${qTag[1]}`;
  }

  return path;
}

export function spaNavigate(url: string, event?: Event): void {
  if (event) {
    const me = event as MouseEvent;
    if (me.ctrlKey || me.metaKey || me.shiftKey) return;
    try {
      event.preventDefault();
      event.stopPropagation();
    } catch {
      // Ignore
    }
  }
  if (!url || isNavigating) return;

  const targetPath = normalizeInternalYmPath(url);
  if (!targetPath) return;

  isNavigating = true;
  try {
    const router = getYmRouter();
    if (router) {
      try {
        router.push(targetPath);
        return;
      } catch {
        // Fallback below
      }
    }

    try {
      const escaped =
        typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(targetPath) : targetPath;
      const selector = `nav a[href="${escaped}"], aside a[href="${escaped}"], [class*="Navbar"] a[href="${escaped}"], header a[href="${escaped}"]`;
      for (const link of document.querySelectorAll<HTMLElement>(selector)) {
        if (!link.closest('#ym-vibe-live-landing-feed')) {
          link.click();
          return;
        }
      }
    } catch {
      // Ignore
    }

    try {
      window.history.pushState({}, '', targetPath);
      window.dispatchEvent(new PopStateEvent('popstate'));
    } catch {
      // Ignore
    }
  } finally {
    window.setTimeout(() => {
      isNavigating = false;
    }, 200);
  }
}

export function resetYmRouterCache(): void {
  cachedYmRouter = null;
  isNavigating = false;
}
