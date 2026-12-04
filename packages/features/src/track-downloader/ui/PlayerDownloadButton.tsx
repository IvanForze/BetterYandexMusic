import { currentTrack } from '@bym/ym-bridge';
import { streamInfoCache } from '../api.ts';
import { currentTrackDownloadStatusSignal, streamCacheRevisionSignal } from '../state.ts';
import { CheckIcon, CrossIcon, DownloadIcon, SpinnerIcon } from './Icons.tsx';

export interface PlayerDownloadButtonProps {
  onDownload: () => void;
}

export function PlayerDownloadButton({ onDownload }: PlayerDownloadButtonProps) {
  const status = currentTrackDownloadStatusSignal.value;
  const track = currentTrack.value;
  // Subscribe to cache updates so tooltip updates when a new stream is captured
  void streamCacheRevisionSignal.value;

  let qualitySuffix = '';
  if (track?.id) {
    const cached = streamInfoCache.get(track.id);
    if (cached) {
      const isLossless = cached.codec.toLowerCase().includes('flac');
      qualitySuffix = isLossless
        ? ' [FLAC Lossless]'
        : cached.bitrate
          ? ` [${cached.bitrate} kbps]`
          : ` [${(cached.codec || 'MP3').toUpperCase()}]`;
    }
  }

  const tooltip = `Скачать текущий трек${qualitySuffix}`;
  const btnClass = [
    'ym-player-download-btn',
    status === 'loading' ? 'ym-downloading' : '',
    status === 'success' ? 'ym-download-success' : '',
    status === 'error' ? 'ym-download-error' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <button
      id="ym-player-download-btn"
      type="button"
      class={btnClass}
      aria-label="Скачать текущий трек"
      title={tooltip}
      onClick={(e) => {
        e.stopPropagation();
        e.preventDefault();
        onDownload();
      }}
    >
      {status === 'loading' ? (
        <SpinnerIcon size={16} />
      ) : status === 'success' ? (
        <CheckIcon size={16} color="#ffdb4d" />
      ) : status === 'error' ? (
        <CrossIcon size={16} color="#ff4d4d" />
      ) : (
        <DownloadIcon size={16} strokeWidth={2} />
      )}
    </button>
  );
}
