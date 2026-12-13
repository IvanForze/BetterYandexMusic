import type {
  ObservableBox,
  PlayerSnapshot,
  SonataPlayer,
  SonataTrackData,
  TrackSnapshot,
} from '@bym/types';

const DEFAULT_COVER_URL = 'https://music.yandex.ru/blocks/playlist-cover/playlist-cover_like.png';

function unwrap<T>(maybeBox: ObservableBox<T> | T | undefined): T | undefined {
  if (maybeBox !== null && typeof maybeBox === 'object' && 'value' in maybeBox) {
    return (maybeBox as ObservableBox<T>).value;
  }
  return maybeBox as T | undefined;
}

function normalizeCoverUrl(coverUri?: string): string {
  if (!coverUri) return DEFAULT_COVER_URL;
  const resized = coverUri.replace('%%', '400x400');
  if (resized.startsWith('https://') || resized.startsWith('http://')) {
    return resized;
  }
  if (resized.startsWith('//')) {
    return `https:${resized}`;
  }
  return `https://${resized}`;
}

function resolveTrackId(
  playerStateTrack: SonataTrackData | undefined,
  entityData: SonataTrackData | undefined,
): string | null {
  const raw =
    playerStateTrack?.id ?? entityData?.id ?? entityData?.meta?.id ?? playerStateTrack?.realId;
  if (raw === undefined || raw === null) return null;
  const str = String(raw).trim();
  if (!str || str === 'undefined' || str === 'null') return null;

  const filename = entityData?.meta?.filename ?? entityData?.filename ?? '';
  const trackSource = entityData?.meta?.trackSource ?? entityData?.trackSource;
  if (trackSource === 'UGC' && filename.startsWith('soundcloud_')) {
    const match = filename.match(/soundcloud_(\d+)\.(?:mp3|m4a)/);
    if (match?.[1]) return `soundcloud:${match[1]}`;
  }
  return str;
}

export function extractTrackSnapshot(player: SonataPlayer): TrackSnapshot | null {
  const playerStateTrack = unwrap(player.playbackState?.playerState?.track);
  const currentEntity = player.queueController?.queue?.state?.currentEntity?.value;
  const entityData = currentEntity?.entity?.data ?? currentEntity?.entity?.entityData;

  const trackId = resolveTrackId(playerStateTrack, entityData);
  const dataObj = playerStateTrack ?? entityData?.meta ?? entityData;
  if (!trackId || !dataObj) return null;

  const baseTitle = dataObj.title ?? 'Неизвестный трек';
  const title = dataObj.version ? `${baseTitle} (${dataObj.version})` : baseTitle;

  const ugcArtist =
    entityData?.meta?.ugcArtistName ?? entityData?.ugcArtistName ?? dataObj.ugcArtistName;
  let artist = 'Неизвестный исполнитель';
  if (ugcArtist) {
    artist = ugcArtist;
  } else if (Array.isArray(dataObj.artists) && dataObj.artists.length > 0) {
    const joined = dataObj.artists
      .map((item) => (typeof item === 'string' ? item : (item?.name ?? '')))
      .filter(Boolean)
      .join(', ');
    if (joined) artist = joined;
  } else if (dataObj.artist) {
    artist = dataObj.artist;
  }

  const album = dataObj.albums?.[0]?.title ?? dataObj.album?.title ?? '';

  const progress = player.playbackState?.playerState?.progress?.value;
  const durationMs =
    dataObj.durationMs ?? (progress?.duration ? Math.round(progress.duration * 1000) : 0);

  const mediaData = currentEntity?.entity?.mediaSourceData?.data;
  const hasLyrics = Boolean(
    dataObj.hasLyrics ||
      dataObj.lyricsInfo?.hasAvailableText ||
      dataObj.lyricsInfo?.hasAvailableTextSync ||
      dataObj.lyricsInfo?.hasAvailableTextLyrics ||
      dataObj.lyricsInfo?.hasAvailableSyncLyrics ||
      dataObj.lyrics,
  );

  return {
    id: trackId,
    title,
    artist,
    album,
    durationMs,
    coverUrl: normalizeCoverUrl(dataObj.coverUri ?? dataObj.ogImage),
    quality: mediaData?.quality ?? '',
    codec: mediaData?.codec ?? '',
    bitrate: mediaData?.bitrate ?? 0,
    hasLyrics,
  };
}

export function extractPlayerSnapshot(player: SonataPlayer | null): PlayerSnapshot {
  if (!player) {
    return {
      ready: false,
      isPlaying: false,
      positionSec: 0,
      durationSec: 0,
      track: null,
    };
  }

  const timing = readPlaybackTiming(player);
  const track = extractTrackSnapshot(player);

  return {
    ready: true,
    isPlaying: timing.isPlaying,
    positionSec: timing.positionSec,
    durationSec: timing.durationSec ?? (track ? track.durationMs / 1000 : 0),
    track,
  };
}

export function readPlaybackTiming(player: SonataPlayer) {
  const state = player.playbackState?.playerState;
  const status = unwrap(state?.status);
  const isPlaying = status !== undefined ? status === 'playing' : unwrap(state?.isPause) === false;
  const progress = state?.progress?.value;
  return {
    isPlaying,
    positionSec: progress?.position ?? 0,
    durationSec: progress?.duration,
    speed: unwrap(state?.speed) ?? 1,
  };
}
