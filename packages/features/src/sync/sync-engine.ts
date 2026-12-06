import type { PlatformBridge } from '@bym/platform';
import type { SonataPlayer, SonataQueueEntity, SonataTrackData, SyncPlayerState } from '@bym/types';
import { getActivePlayer } from '@bym/ym-bridge';
import { type SoundCloudRuntime, getSoundCloudRuntime } from '../soundcloud/index.tsx';
import { customAudioStateSignal } from '../soundcloud/state.ts';
import {
  syncControlModeSignal,
  syncRoleSignal,
  syncRoomIdSignal,
  syncStatusSignal,
} from './state.ts';

const SYNC_POLL_INTERVAL_MS = 500;
const SYNC_SAFETY_TIMEOUT_MS = 4_000;
const SETTLE_WINDOW_MS = 1_600;
const DRIFT_THRESHOLD_SEC = 2;
const SETTLE_POSITION_TOLERANCE_SEC = 2.5;
const UGC_SC_FILENAME_RE = /soundcloud_(\d+)\.(?:mp3|m4a)/i;

export interface SyncEngineDeps {
  getPlayer?: () => SonataPlayer | null;
  getSoundCloud?: () => SoundCloudRuntime | null;
  now?: () => number;
}

interface SettleTarget {
  trackId: string;
  isPause: boolean;
  time: number;
  startedAt: number;
  untilMs: number;
}

function unwrapBox<T>(val: { value: T } | T | undefined): T | undefined {
  if (val && typeof val === 'object' && 'value' in val) {
    return (val as { value: T }).value;
  }
  return val as T | undefined;
}

export function resolveEntityTrackId(entityData: SonataTrackData | undefined): string | null {
  if (!entityData) return null;
  const meta = entityData.meta;
  const rawId = meta?.id ?? entityData.id;
  if (rawId === undefined || rawId === null) return null;

  const filename = meta?.filename ?? entityData.filename ?? '';
  const trackSource = meta?.trackSource ?? entityData.trackSource;
  if (trackSource === 'UGC' && filename.startsWith('soundcloud_')) {
    const match = filename.match(UGC_SC_FILENAME_RE);
    if (match?.[1]) {
      return `soundcloud:${match[1]}`;
    }
  }

  return String(rawId);
}

function extractAlbumId(entityData: SonataTrackData | undefined): string | number | undefined {
  if (!entityData) return undefined;
  const firstAlbum = entityData.albums?.[0]?.id ?? entityData.meta?.albums?.[0]?.id;
  if (firstAlbum !== undefined) return firstAlbum;
  const singleAlbum = entityData.album?.id ?? entityData.meta?.album?.id;
  return singleAlbum;
}

function extractTrackMetadata(entityData: SonataTrackData | undefined) {
  if (!entityData) return undefined;
  const dataObj = entityData.meta ?? entityData;
  const title = dataObj.title
    ? dataObj.version
      ? `${dataObj.title} (${dataObj.version})`
      : dataObj.title
    : undefined;

  let artist: string | undefined;
  const ugcArtist =
    entityData.meta?.ugcArtistName ?? entityData.ugcArtistName ?? dataObj.ugcArtistName;
  if (ugcArtist) {
    artist = ugcArtist;
  } else if (Array.isArray(dataObj.artists) && dataObj.artists.length > 0) {
    const joined = dataObj.artists
      .map((a) => (typeof a === 'object' && a !== null ? (a.name ?? '') : String(a)))
      .filter(Boolean)
      .join(', ');
    if (joined) artist = joined;
  } else if (dataObj.artist) {
    artist = dataObj.artist;
  }

  let cover: string | undefined;
  const coverUri = dataObj.coverUri ?? dataObj.ogImage;
  if (coverUri) {
    const sized = coverUri.replace('%%', '400x400');
    if (sized.startsWith('http://') || sized.startsWith('https://')) {
      cover = sized;
    } else if (sized.startsWith('//')) {
      cover = `https:${sized}`;
    } else {
      cover = `https://${sized}`;
    }
  }

  if (!title && !artist && !cover) return undefined;
  return {
    ...(title ? { title } : {}),
    ...(artist ? { artist } : {}),
    ...(cover ? { cover } : {}),
  };
}

function isPlayerPlaying(player: SonataPlayer): boolean {
  const status = unwrapBox(player.playbackState?.playerState?.status);
  if (status !== undefined) return status === 'playing';
  const isPause = unwrapBox(player.playbackState?.playerState?.isPause);
  if (typeof isPause === 'boolean') return !isPause;
  return false;
}

function getPlayerPositionSec(player: SonataPlayer): number {
  const progress = unwrapBox(player.playbackState?.playerState?.progress);
  return typeof progress?.position === 'number' && Number.isFinite(progress.position)
    ? progress.position
    : 0;
}

function getCurrentEntityData(player: SonataPlayer): SonataTrackData | undefined {
  const currentEntity = unwrapBox(player.queueController?.queue?.state?.currentEntity);
  return currentEntity?.entity?.data ?? currentEntity?.entity?.entityData;
}

function findTrackIndexInQueue(list: readonly SonataQueueEntity[], targetTrackId: string): number {
  return list.findIndex((wrapper) => {
    const data = wrapper?.entity?.data ?? wrapper?.entity?.entityData;
    const id = resolveEntityTrackId(data);
    return id !== null && id === targetTrackId;
  });
}

function isServerTrackIdValid(trackId: string | undefined): trackId is string {
  if (!trackId) return false;
  const trimmed = trackId.trim();
  return trimmed.length > 0 && trimmed !== 'undefined' && trimmed !== 'null';
}

/**
 * Bi-directional playback synchronization engine supporting BOTH:
 * - Native Yandex Music Sonata player (queue switch + seamless `queueController.inject`)
 * - Custom SoundCloud player (`soundcloud:<id>` & UGC SoundCloud tracks)
 *
 * Anti-echo architecture:
 * 1. Monotonic `rev` filtering drops stale/out-of-order server frames.
 * 2. Post-apply settle window (`1600ms`) suppresses outgoing emissions until Sonata/Audio
 *    finishes asynchronous pause/seek buffering, then re-anchors `lastSent*` to settled state.
 * 3. In `host-only` DJ mode, non-host listeners never emit local changes back to the room.
 */
export class SyncPlaybackEngine {
  private readonly platform: PlatformBridge;
  private readonly getPlayer: () => SonataPlayer | null;
  private readonly getSoundCloud: () => SoundCloudRuntime | null;
  private readonly now: () => number;

  private pollTimer: ReturnType<typeof setInterval> | null = null;
  private safetyTimer: ReturnType<typeof setTimeout> | null = null;
  private injectTimer: ReturnType<typeof setTimeout> | null = null;

  private isSyncingFromServer = false;
  private targetTrackIdToSync: string | null = null;
  private targetServerStateToSync: SyncPlayerState | null = null;
  private settleTarget: SettleTarget | null = null;
  private lastAppliedRev = 0;

  private lastSentTrackId: string | null = null;
  private lastSentIsPause: boolean | null = null;
  private lastSentTime = 0;
  private lastSentTimestamp = 0;

  constructor(platform: PlatformBridge, deps: SyncEngineDeps = {}) {
    this.platform = platform;
    this.getPlayer = deps.getPlayer ?? getActivePlayer;
    this.getSoundCloud = deps.getSoundCloud ?? getSoundCloudRuntime;
    this.now = deps.now ?? Date.now;
  }

  start(): void {
    if (this.pollTimer !== null) return;
    this.pollTimer = setInterval(() => {
      this.tick();
    }, SYNC_POLL_INTERVAL_MS);
  }

  stop(): void {
    if (this.pollTimer !== null) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
    this.clearTimers();
    this.isSyncingFromServer = false;
    this.targetTrackIdToSync = null;
    this.targetServerStateToSync = null;
    this.settleTarget = null;
    this.resetOutgoingCache();
  }

  resetOutgoingCache(): void {
    this.lastSentTrackId = null;
    this.lastSentIsPause = null;
    this.lastSentTime = 0;
    this.lastSentTimestamp = 0;
    this.lastAppliedRev = 0;
    this.settleTarget = null;
  }

  private clearTimers(): void {
    if (this.safetyTimer !== null) {
      clearTimeout(this.safetyTimer);
      this.safetyTimer = null;
    }
    if (this.injectTimer !== null) {
      clearTimeout(this.injectTimer);
      this.injectTimer = null;
    }
  }

  private clearSyncLock(): void {
    this.clearTimers();
    this.isSyncingFromServer = false;
    this.targetTrackIdToSync = null;
    this.targetServerStateToSync = null;
  }

  private beginSettleWindow(state: SyncPlayerState): void {
    const now = this.now();
    this.settleTarget = {
      trackId: state.trackId,
      isPause: state.isPause,
      time: state.time,
      startedAt: now,
      untilMs: now + SETTLE_WINDOW_MS,
    };
  }

  /**
   * Returns `true` if the engine is still within a post-apply settle window (and must not emit).
   * Once the player reaches the applied state OR the window expires, re-anchors `lastSent*`
   * to the player's actual settled state so no stale pre-seek/pre-pause echo is ever broadcast.
   */
  private consumeSettleWindow(trackId: string, isPause: boolean, position: number): boolean {
    const target = this.settleTarget;
    if (!target) return false;

    const now = this.now();
    const expectedTime = target.isPause
      ? target.time
      : target.time + Math.max(0, (now - target.startedAt) / 1000);
    const settled =
      trackId === target.trackId &&
      isPause === target.isPause &&
      Math.abs(position - expectedTime) <= SETTLE_POSITION_TOLERANCE_SEC;

    if (settled || now >= target.untilMs) {
      this.lastSentTrackId = trackId;
      this.lastSentIsPause = isPause;
      this.lastSentTime = position;
      this.lastSentTimestamp = now;
      this.settleTarget = null;
    }

    return true;
  }

  private canEmitLocalChanges(): boolean {
    if (syncControlModeSignal.peek() === 'host-only' && syncRoleSignal.peek() !== 'host') {
      return false;
    }
    return true;
  }

  private startSafetyTimeout(): void {
    if (this.safetyTimer !== null) clearTimeout(this.safetyTimer);
    this.safetyTimer = setTimeout(() => {
      if (this.isSyncingFromServer) {
        console.warn('[BYM Sync] Track switch timeout (4s), releasing sync lock.');
        this.clearSyncLock();
      }
    }, SYNC_SAFETY_TIMEOUT_MS);
  }

  private updateEchoCache(state: SyncPlayerState): void {
    this.lastSentTrackId = state.trackId;
    this.lastSentIsPause = state.isPause;
    this.lastSentTime = state.time;
    this.lastSentTimestamp = this.now();
  }

  private getCurrentLocalTrackId(): string | null {
    const customState = customAudioStateSignal.peek();
    if (customState.active && customState.track) {
      return `soundcloud:${customState.track.id}`;
    }

    const player = this.getPlayer();
    if (!player) return null;
    return resolveEntityTrackId(getCurrentEntityData(player));
  }

  private syncNativeControls(player: SonataPlayer, serverState: SyncPlayerState): void {
    const currentlyPlaying = isPlayerPlaying(player);
    const currentlyPaused = !currentlyPlaying;

    if (serverState.isPause !== currentlyPaused) {
      if (serverState.isPause) {
        if (typeof player.pause === 'function') {
          player.pause();
        }
      } else if (typeof player.resume === 'function') {
        void Promise.resolve(player.resume()).catch(() => {});
      } else if (typeof player.play === 'function') {
        void Promise.resolve(player.play()).catch(() => {});
      }
    }

    const currentPos = getPlayerPositionSec(player);
    if (Math.abs(currentPos - serverState.time) > DRIFT_THRESHOLD_SEC) {
      if (typeof player.setProgress === 'function') {
        player.setProgress(Math.max(0, serverState.time));
      }
    }

    this.updateEchoCache(serverState);
    this.beginSettleWindow(serverState);
  }

  /**
   * Applies an incoming `syncState` payload from the Socket.IO room.
   */
  applyServerState(serverState: SyncPlayerState): void {
    if (typeof serverState.rev === 'number') {
      if (serverState.rev <= this.lastAppliedRev) {
        return;
      }
      this.lastAppliedRev = serverState.rev;
    }

    if (this.isSyncingFromServer) {
      // Allow a newer state for the same pending track switch to update the target controls
      if (
        this.targetTrackIdToSync &&
        isServerTrackIdValid(serverState.trackId) &&
        serverState.trackId === this.targetTrackIdToSync
      ) {
        this.targetServerStateToSync = serverState;
      }
      return;
    }

    // Newer server state preempts any previous settle window cleanly
    this.settleTarget = null;

    const localTrackId = this.getCurrentLocalTrackId();
    const validTrack = isServerTrackIdValid(serverState.trackId);

    this.isSyncingFromServer = true;
    this.startSafetyTimeout();

    // 1. Track switch (or SoundCloud playback)
    if (validTrack && serverState.trackId !== localTrackId) {
      if (serverState.trackId.startsWith('soundcloud:')) {
        const scRuntime = this.getSoundCloud();
        if (!scRuntime) {
          this.clearSyncLock();
          return;
        }
        this.updateEchoCache(serverState);
        void scRuntime.controller
          .syncPlay(serverState.trackId, {
            isPause: serverState.isPause,
            time: serverState.time,
          })
          .catch((err) => {
            console.error('[BYM Sync] Failed to sync SoundCloud track:', err);
          })
          .finally(() => {
            this.beginSettleWindow(serverState);
            this.clearSyncLock();
          });
        return;
      }

      // Switching to a native Yandex Music track: stop custom SoundCloud audio if active
      this.getSoundCloud()?.controller.stop();

      const player = this.getPlayer();
      if (!player) {
        this.clearSyncLock();
        return;
      }

      this.targetTrackIdToSync = serverState.trackId;
      this.targetServerStateToSync = serverState;

      try {
        const queueState = player.playbackState?.queueState;
        const entityList = unwrapBox(queueState?.entityList) ?? [];

        // Strategy A: Track already exists in current queue
        const existingIdx = findTrackIndexInQueue(entityList, serverState.trackId);
        if (existingIdx !== -1) {
          if (typeof player.setEntityByIndex === 'function') {
            player.setEntityByIndex(existingIdx);
          } else if (queueState?.index && typeof queueState.index === 'object') {
            queueState.index.value = existingIdx;
          }
          return;
        }

        // Strategy B: Inject track seamlessly into queue and switch to it
        if (typeof player.queueController?.inject === 'function') {
          const currentIndex = unwrapBox(queueState?.index) ?? 0;
          const insertIndex = currentIndex + 1;

          player.queueController.inject({
            entitiesData: [{ type: 'unloaded', meta: { id: serverState.trackId } }],
            position: insertIndex,
            silent: false,
          });

          if (this.injectTimer !== null) clearTimeout(this.injectTimer);
          this.injectTimer = setTimeout(() => {
            this.injectTimer = null;
            if (!this.isSyncingFromServer || this.targetTrackIdToSync !== serverState.trackId) {
              return;
            }
            const refreshedList = unwrapBox(player.playbackState?.queueState?.entityList) ?? [];
            let bestIndex = -1;
            for (let i = 0; i < refreshedList.length; i++) {
              const item = refreshedList[i];
              const id = resolveEntityTrackId(item?.entity?.data ?? item?.entity?.entityData);
              if (id === serverState.trackId) {
                if (
                  bestIndex === -1 ||
                  Math.abs(i - insertIndex) < Math.abs(bestIndex - insertIndex)
                ) {
                  bestIndex = i;
                }
              }
            }
            const finalIndex = bestIndex !== -1 ? bestIndex : insertIndex;
            if (typeof player.setEntityByIndex === 'function') {
              player.setEntityByIndex(finalIndex);
            }
          }, 500);
          return;
        }
      } catch (err) {
        console.error('[BYM Sync] Sonata track switch error:', err);
      }

      this.clearSyncLock();
      return;
    }

    // 2. Same track: synchronize play/pause and seek position
    if (validTrack && serverState.trackId.startsWith('soundcloud:')) {
      const scRuntime = this.getSoundCloud();
      if (scRuntime) {
        this.updateEchoCache(serverState);
        void scRuntime.controller
          .syncPlay(serverState.trackId, {
            isPause: serverState.isPause,
            time: serverState.time,
          })
          .finally(() => {
            this.beginSettleWindow(serverState);
            this.clearSyncLock();
          });
        return;
      }
      this.clearSyncLock();
      return;
    }

    const player = this.getPlayer();
    if (player) {
      this.syncNativeControls(player, serverState);
    }
    this.clearSyncLock();
  }

  /**
   * Periodic monitor tick (500ms):
   * 1. Completes pending incoming track switches once Sonata reports the target track.
   * 2. Waits out any post-apply settle window without emitting stale echoes.
   * 3. Detects local track changes, play/pause toggles, or >2s seeks and emits `updateState`.
   */
  tick(): void {
    const connected = syncStatusSignal.peek() === 'connected';
    const roomId = syncRoomIdSignal.peek();

    // Case 1: SoundCloud custom player is active
    const customState = customAudioStateSignal.peek();
    if (customState.active && customState.track) {
      if (this.isSyncingFromServer || !connected || !roomId) return;

      const track = customState.track;
      const trackId = `soundcloud:${track.id}`;
      const isPause = !customState.isPlaying;
      const scRuntime = this.getSoundCloud();
      const position = scRuntime?.controller.audioElement?.currentTime ?? customState.currentTime;

      if (this.consumeSettleWindow(trackId, isPause, position)) {
        return;
      }
      if (!this.canEmitLocalChanges()) {
        return;
      }

      const now = this.now();
      let shouldEmit = false;
      if (trackId !== this.lastSentTrackId || isPause !== this.lastSentIsPause) {
        shouldEmit = true;
      } else if (!isPause) {
        const expectedPos = this.lastSentTime + (now - this.lastSentTimestamp) / 1000;
        if (Math.abs(position - expectedPos) > DRIFT_THRESHOLD_SEC) {
          shouldEmit = true;
        }
      }

      if (shouldEmit) {
        const state: SyncPlayerState = {
          trackId,
          albumId: '',
          isPause,
          time: position,
          metadata: {
            title: track.title,
            artist: track.user?.username ?? 'SoundCloud Artist',
            ...(track.artwork_url ? { cover: track.artwork_url } : {}),
          },
        };
        this.updateEchoCache(state);
        void this.platform.sync.emitState(roomId, state).catch(() => {});
      }
      return;
    }

    // Case 2: Native Yandex Music Sonata player
    const player = this.getPlayer();
    if (!player) return;

    const entityData = getCurrentEntityData(player);
    const trackId = resolveEntityTrackId(entityData);
    if (!trackId) return;

    // Complete pending incoming track switch once Sonata lands on the target track
    if (this.isSyncingFromServer) {
      if (
        this.targetTrackIdToSync &&
        this.targetServerStateToSync &&
        trackId === this.targetTrackIdToSync
      ) {
        const pendingState = this.targetServerStateToSync;
        this.syncNativeControls(player, pendingState);
        this.clearSyncLock();
      }
      return;
    }

    if (!connected || !roomId) return;

    const playing = isPlayerPlaying(player);
    const isPause = !playing;
    const position = getPlayerPositionSec(player);

    if (this.consumeSettleWindow(trackId, isPause, position)) {
      return;
    }
    if (!this.canEmitLocalChanges()) {
      return;
    }

    const now = this.now();
    let shouldEmit = false;
    if (trackId !== this.lastSentTrackId || isPause !== this.lastSentIsPause) {
      shouldEmit = true;
    } else if (playing) {
      const expectedPos = this.lastSentTime + (now - this.lastSentTimestamp) / 1000;
      if (Math.abs(position - expectedPos) > DRIFT_THRESHOLD_SEC) {
        shouldEmit = true;
      }
    }

    if (shouldEmit) {
      const albumId = extractAlbumId(entityData);
      const metadata = extractTrackMetadata(entityData);
      const state: SyncPlayerState = {
        trackId,
        ...(albumId !== undefined ? { albumId } : {}),
        isPause,
        time: position,
        ...(metadata ? { metadata } : {}),
      };
      this.updateEchoCache(state);
      void this.platform.sync.emitState(roomId, state).catch(() => {});
    }
  }
}
