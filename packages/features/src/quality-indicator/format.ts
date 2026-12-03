import type { TrackSnapshot } from '@bym/types';

export type QualityTier = 'lossless' | 'hq' | 'standard';

export interface FormattedTrackQuality {
  codecLabel: string;
  bitrateLabel: string;
  tierLabel: 'Lossless' | 'HQ' | 'Standard';
  tier: QualityTier;
}

export function formatTrackQuality(track: TrackSnapshot | null): FormattedTrackQuality | null {
  if (!track?.codec) return null;

  const codecLower = track.codec.toLowerCase();
  const isLossless =
    codecLower === 'flac' || codecLower === 'flac-mp4' || track.quality === 'lossless';

  let codecLabel: string;
  if (isLossless) {
    codecLabel = 'FLAC';
  } else if (codecLower.includes('aac')) {
    codecLabel = 'AAC';
  } else if (codecLower.includes('mp3')) {
    codecLabel = 'MP3';
  } else {
    codecLabel = track.codec.toUpperCase();
  }

  let bitrateLabel: string;
  if (track.bitrate > 0) {
    bitrateLabel = `${track.bitrate} kbps`;
  } else if (isLossless) {
    bitrateLabel = 'Lossless';
  } else if (track.quality === 'hq') {
    bitrateLabel = '320 kbps';
  } else {
    bitrateLabel = '192 kbps';
  }

  const tier: QualityTier = isLossless
    ? 'lossless'
    : track.quality === 'hq' || track.bitrate >= 320
      ? 'hq'
      : 'standard';

  const tierLabel =
    track.quality === 'lossless' || isLossless
      ? 'Lossless'
      : track.quality === 'hq' || tier === 'hq'
        ? 'HQ'
        : 'Standard';

  return {
    codecLabel,
    bitrateLabel,
    tierLabel,
    tier,
  };
}
