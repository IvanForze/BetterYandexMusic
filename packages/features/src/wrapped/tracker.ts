import type { CleanupFn, ObservableBox, SonataPlayer, SonataTrackData } from '@bym/types';
import { getActivePlayer } from '@bym/ym-bridge';
import type { WrappedDatabase } from './db.ts';
import type { WrappedArtistRecord, WrappedTrackInput } from './types.ts';

interface RawArtistObj {
  id?: string | number;
  name?: string;
  cover?: string | { uri?: string };
  coverUri?: string;
}

interface RawAlbumObj {
  genre?: string;
  year?: number;
}

function unwrap<T>(box: ObservableBox<T> | T | undefined): T | undefined {
  if (box !== null && typeof box === 'object' && 'value' in box) {
    return (box as ObservableBox<T>).value;
  }
  return box as T | undefined;
}

function extractCoverUri(raw?: string | { uri?: string }): string {
  if (!raw) return '';
  const uri = typeof raw === 'string' ? raw : (raw.uri ?? '');
  if (!uri) return '';
  const sized = uri.replace('%%', '200x200');
  if (sized.startsWith('http://') || sized.startsWith('https://') || sized.startsWith('//')) {
    return sized;
  }
  return `https://${sized}`;
}

export function extractRichTrackForWrapped(player: SonataPlayer): WrappedTrackInput | null {
  try {
    const playerStateTrack = unwrap(player.playbackState?.playerState?.track);
    const currentEntity = player.queueController?.queue?.state?.currentEntity?.value;
    const entityData = currentEntity?.entity?.data ?? currentEntity?.entity?.entityData;
    const dataObj = (playerStateTrack ?? entityData?.meta ?? entityData) as
      | (SonataTrackData & {
          artists?: Array<RawArtistObj | string>;
          albums?: RawAlbumObj[];
          album?: RawAlbumObj;
        })
      | undefined;

    if (!dataObj) return null;

    const rawId = dataObj.id ?? entityData?.id ?? entityData?.meta?.id;
    if (rawId === undefined || rawId === null) return null;
    const trackId = String(rawId).trim();
    if (!trackId || trackId === 'undefined' || trackId === 'null') return null;

    const progress = player.playbackState?.playerState?.progress?.value;
    const duration = dataObj.durationMs ? dataObj.durationMs / 1000 : (progress?.duration ?? 0);

    const entArtists = (entityData?.meta?.artists ?? entityData?.artists ?? []) as Array<
      RawArtistObj | string
    >;
    const rawArtists = dataObj.artists ?? entArtists;

    const artists: WrappedArtistRecord[] = Array.isArray(rawArtists)
      ? rawArtists.map((a) => {
          let id = '';
          let name = '';
          let cover = '';

          if (a && typeof a === 'object') {
            id = String(a.id ?? a.name ?? '');
            name = a.name ?? '';
            cover = extractCoverUri(a.cover ?? a.coverUri);
          } else {
            id = String(a);
          }

          if ((!name || name === id) && id && Array.isArray(entArtists)) {
            const match = entArtists.find(
              (ea): ea is RawArtistObj =>
                typeof ea === 'object' && ea !== null && String(ea.id) === id,
            );
            if (match?.name) {
              name = match.name;
              if (!cover) {
                cover = extractCoverUri(match.cover ?? match.coverUri);
              }
            }
          }

          const finalName = name || id || 'Неизвестный исполнитель';
          return {
            id: id || finalName,
            name: finalName,
            cover,
          };
        })
      : [];

    const albumObj = dataObj.albums?.[0] ?? dataObj.album;
    const genre = albumObj?.genre ?? null;
    const year = typeof albumObj?.year === 'number' ? albumObj.year : null;
    const explicit = dataObj.contentWarning === 'explicit';
    const cover = dataObj.coverUri ? dataObj.coverUri.replace('%%', '400x400') : null;

    return {
      id: trackId,
      title: dataObj.title || 'Неизвестный трек',
      cover,
      duration,
      artists,
      genre,
      year,
      explicit,
    };
  } catch {
    return null;
  }
}

/**
 * Tracks real active listening time through Sonata and records a listen once
 * playback reaches >= 30s AND >= min(50% of duration, 240s).
 */
export function startWrappedTracker(db: WrappedDatabase, onListenSaved: () => void): CleanupFn {
  let currentTrackId: string | null = null;
  let listenLogged = false;
  let activePlaytimeMs = 0;
  let lastCheckTime = Date.now();
  let wasPlaying = false;

  const tick = async () => {
    const activePlayer = getActivePlayer();
    if (!activePlayer) return;

    const track = extractRichTrackForWrapped(activePlayer);
    if (!track) return;

    const now = Date.now();
    const status = unwrap(activePlayer.playbackState?.playerState?.status);
    const isPause = unwrap(activePlayer.playbackState?.playerState?.isPause);
    const playing = status !== undefined ? status === 'playing' : isPause === false;

    if (currentTrackId !== track.id) {
      currentTrackId = track.id;
      listenLogged = false;
      activePlaytimeMs = 0;
      lastCheckTime = now;
      wasPlaying = playing;
      return;
    }

    if (wasPlaying && playing) {
      const delta = now - lastCheckTime;
      if (delta > 0 && delta < 5000) {
        activePlaytimeMs += delta;
      }
    }

    wasPlaying = playing;
    lastCheckTime = now;

    if (listenLogged || track.duration <= 0) return;

    const progress = activePlayer.playbackState?.playerState?.progress?.value;
    if (!progress || !progress.position) return;

    const playtimeSec = activePlaytimeMs / 1000;
    const threshold = Math.min(track.duration / 2, 240);

    if (playtimeSec >= 30 && playtimeSec >= threshold && threshold > 0) {
      listenLogged = true;
      try {
        await db.addListen(track);
        onListenSaved();
      } catch (err) {
        console.error('[BYM Wrapped] Failed to record listen:', err);
      }
    }
  };

  const timer = window.setInterval(() => {
    void tick();
  }, 1000);

  return () => {
    window.clearInterval(timer);
  };
}

/**
 * Plays a track ID inside Yandex Music's Sonata player (used by Wrapped Stories).
 * Returns false if Sonata player is not yet initialized.
 */
export function playTrackInSonata(trackId: string): boolean {
  try {
    const activePlayer = getActivePlayer();
    if (!activePlayer) return false;

    const queueState = activePlayer.playbackState?.queueState;
    const list = queueState?.entityList?.value ?? [];

    const existingIndex = list.findIndex((item) => {
      const data = item?.entity?.data ?? item?.entity?.entityData;
      const id = data?.meta?.id ?? data?.id;
      return String(id) === String(trackId);
    });

    const resumePlayer = () => {
      window.setTimeout(() => {
        if (typeof activePlayer.resume === 'function') {
          void Promise.resolve(activePlayer.resume()).catch(() => {});
        } else if (typeof activePlayer.play === 'function') {
          void Promise.resolve(activePlayer.play()).catch(() => {});
        }
      }, 150);
    };

    if (existingIndex !== -1 && typeof activePlayer.setEntityByIndex === 'function') {
      activePlayer.setEntityByIndex(existingIndex);
      resumePlayer();
      return true;
    }

    if (activePlayer.queueController && typeof activePlayer.queueController.inject === 'function') {
      const currentIndex =
        typeof queueState?.index === 'number' ? queueState.index : (queueState?.index?.value ?? 0);
      const insertIndex = currentIndex + 1;

      activePlayer.queueController.inject({
        entitiesData: [{ type: 'unloaded', meta: { id: String(trackId) } }],
        position: insertIndex,
        silent: false,
      });

      window.setTimeout(() => {
        const updatedList = queueState?.entityList?.value ?? [];
        let targetIndex = -1;
        for (let i = 0; i < updatedList.length; i++) {
          const d = updatedList[i]?.entity?.data ?? updatedList[i]?.entity?.entityData;
          const id = d?.meta?.id ?? d?.id;
          if (String(id) === String(trackId)) {
            if (
              targetIndex === -1 ||
              Math.abs(i - insertIndex) < Math.abs(targetIndex - insertIndex)
            ) {
              targetIndex = i;
            }
          }
        }
        const finalIndex = targetIndex !== -1 ? targetIndex : insertIndex;
        if (typeof activePlayer.setEntityByIndex === 'function') {
          activePlayer.setEntityByIndex(finalIndex);
          resumePlayer();
        }
      }, 500);
      return true;
    }

    return false;
  } catch {
    return false;
  }
}
