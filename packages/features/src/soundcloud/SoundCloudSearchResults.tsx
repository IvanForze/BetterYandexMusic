import { useEffect, useState } from 'preact/hooks';
import type { SoundCloudClient } from './api.ts';
import type { CustomAudioController } from './audio-controller.ts';
import type { SoundCloudTrackImporter } from './importer.ts';
import {
  customAudioStateSignal,
  formatPlaybackCount,
  formatTrackDurationMs,
  importStatusMapSignal,
  searchResultsStateSignal,
  setTrackImportStatus,
} from './state.ts';
import type { SoundCloudTrack } from './types.ts';

export interface SoundCloudSearchResultsProps {
  api: SoundCloudClient;
  controller: CustomAudioController;
  importer: SoundCloudTrackImporter;
}

function ScBadge() {
  return (
    <svg width="26" height="13" viewBox="0 0 26 13" fill="none" aria-hidden="true">
      <rect width="26" height="13" rx="3" fill="#ff5500" />
      <text
        x="13"
        y="9.5"
        text-anchor="middle"
        fill="white"
        font-size="7.5"
        font-weight="bold"
        font-family="Arial,sans-serif"
      >
        SC
      </text>
    </svg>
  );
}

interface SearchTrackRowProps {
  track: SoundCloudTrack;
  api: SoundCloudClient;
  controller: CustomAudioController;
  importer: SoundCloudTrackImporter;
}

function SearchTrackRow({ track, api, controller, importer }: SearchTrackRowProps) {
  const [artUrl, setArtUrl] = useState<string | null>(null);
  const trackKey = String(track.id);
  const audioState = customAudioStateSignal.value;
  const searchState = searchResultsStateSignal.value;
  const importStatus = importStatusMapSignal.value[trackKey] ?? { state: 'idle' };

  const isActiveTrack = audioState.active && String(audioState.track?.id ?? '') === trackKey;
  const isRowLoading =
    searchState.loadingTrackId === trackKey || (isActiveTrack && audioState.isLoading);

  useEffect(() => {
    let cancelled = false;
    let createdBlobUrl: string | null = null;
    const rawUrl = track.artwork_url || track.user?.avatar_url || '';
    if (!rawUrl) {
      setArtUrl(null);
      return;
    }

    const thumbUrl = rawUrl.replace('-large', '-t200x200');
    void api.fetchImageBlobUrl(thumbUrl).then((blobUrl) => {
      if (cancelled) {
        if (blobUrl) URL.revokeObjectURL(blobUrl);
        return;
      }
      createdBlobUrl = blobUrl;
      setArtUrl(blobUrl);
    });

    return () => {
      cancelled = true;
      if (createdBlobUrl) {
        URL.revokeObjectURL(createdBlobUrl);
      }
    };
  }, [api, track.artwork_url, track.user?.avatar_url]);

  const handlePlay = async () => {
    if (isActiveTrack && !audioState.isLoading) {
      controller.togglePlayPause();
      return;
    }

    searchResultsStateSignal.value = {
      ...searchResultsStateSignal.value,
      loadingTrackId: trackKey,
    };
    try {
      await controller.playTrack(track);
    } finally {
      if (searchResultsStateSignal.value.loadingTrackId === trackKey) {
        searchResultsStateSignal.value = {
          ...searchResultsStateSignal.value,
          loadingTrackId: null,
        };
      }
    }
  };

  const handleImport = async (e: MouseEvent) => {
    e.stopPropagation();
    if (importStatus.state === 'loading' || importStatus.state === 'success') return;

    setTrackImportStatus(trackKey, { state: 'loading' });
    try {
      await importer.importTrack(track);
      setTrackImportStatus(trackKey, { state: 'success' });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Ошибка импорта';
      console.error('[BYM SoundCloud] Import failed:', msg);
      setTrackImportStatus(trackKey, { state: 'error', message: msg });
      window.setTimeout(() => {
        const current = importStatusMapSignal.value[trackKey];
        if (current?.state === 'error') {
          setTrackImportStatus(trackKey, { state: 'idle' });
        }
      }, 5000);
    }
  };

  const duration = formatTrackDurationMs(track.duration);
  const plays = formatPlaybackCount(track.playback_count);

  const rowClass = [
    'ym-sync-sc-track',
    isActiveTrack ? 'is-active' : '',
    isRowLoading ? 'is-loading' : '',
  ]
    .filter(Boolean)
    .join(' ');

  const addBtnClass = [
    'ym-sync-sc-add-btn',
    importStatus.state === 'loading' ? 'is-loading' : '',
    importStatus.state === 'success' ? 'is-success' : '',
    importStatus.state === 'error' ? 'is-error' : '',
  ]
    .filter(Boolean)
    .join(' ');

  const addBtnTitle =
    importStatus.state === 'success'
      ? 'Добавлено в плейлист BetterYandexMusic!'
      : importStatus.state === 'error'
        ? `Ошибка: ${importStatus.message}`
        : importStatus.state === 'loading'
          ? 'Импорт в плейлист BetterYandexMusic...'
          : 'Добавить в плейлист BetterYandexMusic';

  return (
    <div class={rowClass}>
      <button type="button" class="ym-sync-sc-play-btn" onClick={() => void handlePlay()}>
        <div class="ym-sync-sc-art">
          {artUrl ? (
            <img class="ym-sync-sc-art-img" src={artUrl} alt="" />
          ) : (
            <svg
              class="ym-sync-sc-placeholder-icon"
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="currentColor"
              style={{ opacity: 0.3 }}
              aria-hidden="true"
            >
              <path d="M12 3v10.55A4 4 0 1 0 14 17V7h4V3z" />
            </svg>
          )}
          <div class="ym-sync-sc-play-overlay">
            {isRowLoading ? (
              <svg
                class="bym-sc-spinner"
                width="16"
                height="16"
                viewBox="0 0 24 24"
                aria-hidden="true"
              >
                <circle
                  cx="12"
                  cy="12"
                  r="10"
                  stroke="white"
                  stroke-width="3"
                  stroke-dasharray="32 10"
                  fill="none"
                  stroke-linecap="round"
                />
              </svg>
            ) : isActiveTrack && audioState.isPlaying ? (
              <svg width="12" height="14" viewBox="0 0 12 14" fill="white" aria-hidden="true">
                <rect x="1" y="1" width="3.5" height="12" rx="1" />
                <rect x="7.5" y="1" width="3.5" height="12" rx="1" />
              </svg>
            ) : (
              <svg width="12" height="14" viewBox="0 0 10 12" fill="white" aria-hidden="true">
                <path d="M0 0l10 6-10 6V0z" />
              </svg>
            )}
          </div>
        </div>

        <div class="bym-sc-track-meta">
          <div class="bym-sc-track-title">{track.title}</div>
          <div class="bym-sc-track-sub">
            {track.user?.username || ''}
            {plays ? ` · ${plays}` : ''}
          </div>
        </div>

        {duration && <div class="bym-sc-track-duration">{duration}</div>}
      </button>

      <button
        type="button"
        class={addBtnClass}
        title={addBtnTitle}
        aria-label={addBtnTitle}
        disabled={importStatus.state === 'loading' || importStatus.state === 'success'}
        onClick={(e) => void handleImport(e)}
      >
        {importStatus.state === 'loading' ? (
          <svg class="bym-sc-spinner" width="14" height="14" viewBox="0 0 24 24" aria-hidden="true">
            <circle
              cx="12"
              cy="12"
              r="10"
              stroke="currentColor"
              stroke-width="3"
              stroke-dasharray="32 10"
              fill="none"
              stroke-linecap="round"
            />
          </svg>
        ) : importStatus.state === 'success' ? (
          <svg
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="none"
            stroke="#22c55e"
            stroke-width="3"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <polyline points="20 6 9 17 4 12" />
          </svg>
        ) : importStatus.state === 'error' ? (
          <svg
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="none"
            stroke="#ef4444"
            stroke-width="2.5"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <circle cx="12" cy="12" r="10" />
            <line x1="12" y1="8" x2="12" y2="12" />
            <line x1="12" y1="16" x2="12.01" y2="16" />
          </svg>
        ) : (
          <svg
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2.5"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <line x1="12" y1="5" x2="12" y2="19" />
            <line x1="5" y1="12" x2="19" y2="12" />
          </svg>
        )}
      </button>
    </div>
  );
}

export function SoundCloudSearchResults({
  api,
  controller,
  importer,
}: SoundCloudSearchResultsProps) {
  const state = searchResultsStateSignal.value;

  if (state.status === 'idle') {
    return null;
  }

  if (state.status === 'loading') {
    return (
      <div class="bym-sc-search-header">
        <span class="bym-sc-search-title">SoundCloud</span>
        <span class="bym-sc-search-status">загрузка...</span>
      </div>
    );
  }

  if (state.status === 'error') {
    return (
      <div class="bym-sc-search-empty">
        SoundCloud — <span class="bym-sc-search-error">ошибка загрузки</span>
      </div>
    );
  }

  if (state.tracks.length === 0) {
    return <div class="bym-sc-search-empty">SoundCloud — ничего не найдено</div>;
  }

  return (
    <div>
      <div class="bym-sc-search-header">
        <span class="bym-sc-search-title">Результаты из SoundCloud</span>
        <ScBadge />
      </div>
      <div id="ym-sync-sc-tracks" class="bym-sc-tracks-list">
        {state.tracks.map((track) => (
          <SearchTrackRow
            key={track.id}
            track={track}
            api={api}
            controller={controller}
            importer={importer}
          />
        ))}
      </div>
    </div>
  );
}
