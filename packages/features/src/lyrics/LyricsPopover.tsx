import { currentTrack, seekNativePlayback } from '@bym/ym-bridge';
import { useEffect, useRef, useState } from 'preact/hooks';
import type { LrclibApiRecord, LrclibClient } from './client.ts';
import { formatDurationLabel } from './lrc.ts';
import {
  activeLyricIndexSignal,
  lyricsPopoverAnchorSignal,
  lyricsPopoverForceSearchSignal,
  lyricsPopoverOpenSignal,
  lyricsStateSignal,
} from './state.ts';

const USER_SCROLL_PAUSE_MS = 7000;
const POPOVER_WIDTH = 340;
const POPOVER_HEIGHT = 500;

export interface LyricsPopoverProps {
  client: LrclibClient;
  onSelectManual: (record: LrclibApiRecord) => void;
}

function computePopoverCoords(anchor: HTMLElement | null): { left: number; top: number } {
  const margin = 12;
  const maxWidth = Math.min(POPOVER_WIDTH, window.innerWidth - margin * 2);
  const maxHeight = Math.min(POPOVER_HEIGHT, window.innerHeight - 120);

  if (!anchor || !document.contains(anchor)) {
    return {
      left: Math.max(margin, window.innerWidth - maxWidth - 24),
      top: Math.max(margin, window.innerHeight - maxHeight - 104),
    };
  }

  const rect = anchor.getBoundingClientRect();
  const desiredLeft = rect.left + rect.width / 2 - maxWidth / 2;
  const left = Math.max(margin, Math.min(desiredLeft, window.innerWidth - maxWidth - margin));
  const top = Math.max(margin, rect.top - maxHeight - 14);
  return { left, top };
}

export function LyricsPopover({ client, onSelectManual }: LyricsPopoverProps) {
  const isOpen = lyricsPopoverOpenSignal.value;
  const anchor = lyricsPopoverAnchorSignal.value;
  const forceSearch = lyricsPopoverForceSearchSignal.value;
  const track = currentTrack.value;
  const lyricsState = lyricsStateSignal.value;
  const activeIdx = activeLyricIndexSignal.value;

  const dialogRef = useRef<HTMLDialogElement>(null);
  const linesContainerRef = useRef<HTMLDivElement>(null);
  const userScrollingUntilRef = useRef<number>(0);

  const [manualMode, setManualMode] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [searchResults, setSearchResults] = useState<LrclibApiRecord[] | null>(null);

  const trackId = track?.id ?? null;
  const trackArtist = track?.artist ?? '';
  const trackTitle = track?.title ?? '';

  // Sync default search query when track changes
  useEffect(() => {
    if (trackId) {
      setSearchQuery(`${trackArtist} ${trackTitle}`.trim());
    }
    setSearchResults(null);
    setSearchError(null);
    setManualMode(false);
  }, [trackId, trackArtist, trackTitle]);

  // Close on outside click or Escape
  useEffect(() => {
    if (!isOpen) return;

    const onPointerDown = (event: MouseEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (dialogRef.current?.contains(target)) return;
      if (anchor?.contains(target)) return;
      if (
        target instanceof Element &&
        target.closest('[data-bym-lyrics-overlay="true"], [data-bym-lyrics-patched="true"]')
      ) {
        return;
      }
      lyricsPopoverForceSearchSignal.value = false;
      lyricsPopoverOpenSignal.value = false;
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        lyricsPopoverForceSearchSignal.value = false;
        lyricsPopoverOpenSignal.value = false;
      }
    };

    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [isOpen, anchor]);

  // Auto-scroll active synced line into center unless user recently scrolled manually
  useEffect(() => {
    if (!isOpen || manualMode || lyricsState.status !== 'synced' || activeIdx < 0) return;
    if (Date.now() < userScrollingUntilRef.current) return;

    const container = linesContainerRef.current;
    if (!container) return;
    const activeEl = container.querySelector<HTMLElement>(`[data-lyric-index="${activeIdx}"]`);
    if (activeEl) {
      activeEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [isOpen, manualMode, lyricsState.status, activeIdx]);

  if (!isOpen) return null;

  const coords = computePopoverCoords(anchor);

  const pauseAutoScroll = () => {
    userScrollingUntilRef.current = Date.now() + USER_SCROLL_PAUSE_MS;
  };

  const runSearch = async (event?: Event) => {
    event?.preventDefault();
    const q = searchQuery.trim();
    if (!q || searching) return;

    setSearching(true);
    setSearchError(null);
    try {
      const results = await client.search(q);
      setSearchResults(results);
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : 'Ошибка запроса к LRCLib');
      setSearchResults([]);
    } finally {
      setSearching(false);
    }
  };

  const handlePickResult = (record: LrclibApiRecord) => {
    onSelectManual(record);
    setManualMode(false);
    if (forceSearch) {
      lyricsPopoverForceSearchSignal.value = false;
      lyricsPopoverOpenSignal.value = false;
    }
  };

  const showSearchView =
    forceSearch ||
    manualMode ||
    lyricsState.status === 'not_found' ||
    lyricsState.status === 'error';

  const statusBadge =
    lyricsState.status === 'synced'
      ? 'Синхр.'
      : lyricsState.status === 'plain'
        ? 'Текст'
        : 'LRCLib';

  return (
    <dialog
      ref={dialogRef}
      open
      aria-label="Текст песни"
      class="bym-popover bym-lyrics-popover"
      style={{
        left: `${coords.left}px`,
        top: `${coords.top}px`,
      }}
    >
      <div class="bym-lyrics-header">
        <div class="bym-lyrics-header-title">
          <h3>Текст песни</h3>
          <span class="bym-lyrics-badge">{statusBadge}</span>
        </div>
        <div class="bym-lyrics-header-actions">
          <button
            type="button"
            class="bym-lyrics-icon-btn"
            aria-pressed={manualMode}
            title="Ручной поиск в LRCLib"
            onClick={() => setManualMode((prev) => !prev)}
          >
            Поиск
          </button>
          <button
            type="button"
            class="bym-lyrics-icon-btn bym-lyrics-close-btn"
            aria-label="Закрыть текст песни"
            onClick={() => {
              lyricsPopoverForceSearchSignal.value = false;
              lyricsPopoverOpenSignal.value = false;
            }}
          >
            ×
          </button>
        </div>
      </div>

      <div class="bym-lyrics-body">
        {track && (
          <div class="bym-lyrics-track-info" title={`${track.title} — ${track.artist}`}>
            <strong>{track.title}</strong> — {track.artist}
          </div>
        )}

        {!track ? (
          <div class="bym-lyrics-empty">Сейчас ничего не играет.</div>
        ) : showSearchView ? (
          <div class="bym-lyrics-search-box">
            {!manualMode && lyricsState.status === 'not_found' && (
              <div
                style={{
                  textAlign: 'center',
                  fontSize: '12px',
                  color: 'var(--bym-popover-text-muted)',
                }}
              >
                Текст не найден автоматически. Попробуйте найти вручную:
              </div>
            )}
            {!manualMode && lyricsState.status === 'error' && (
              <div style={{ textAlign: 'center', fontSize: '12px', color: '#f87171' }}>
                {lyricsState.errorMessage ?? 'Не удалось загрузить текст с LRCLib'}
              </div>
            )}

            <form class="bym-lyrics-search-form" onSubmit={(e) => void runSearch(e)}>
              <input
                type="text"
                class="bym-lyrics-search-input"
                placeholder="Исполнитель и название..."
                value={searchQuery}
                onInput={(e) => setSearchQuery((e.target as HTMLInputElement).value)}
              />
              <button type="submit" class="bym-lyrics-search-submit" disabled={searching}>
                {searching ? '...' : 'Найти'}
              </button>
            </form>

            {searchError && (
              <div style={{ fontSize: '12px', color: '#f87171', textAlign: 'center' }}>
                {searchError}
              </div>
            )}

            <div class="bym-lyrics-search-results">
              {searchResults !== null && searchResults.length === 0 && !searching && (
                <div class="bym-lyrics-empty">Ничего не найдено в базе LRCLib</div>
              )}

              {searchResults?.map((item, idx) => {
                const dur = formatDurationLabel(item.duration);
                const kind = item.syncedLyrics ? 'Синхр.' : 'Текст';
                return (
                  <button
                    key={item.id ?? idx}
                    type="button"
                    class="bym-lyrics-search-item"
                    onClick={() => handlePickResult(item)}
                  >
                    <div class="bym-lyrics-search-item-row">
                      <span class="bym-lyrics-search-item-title">
                        {item.trackName || 'Без названия'}
                      </span>
                      <span class="bym-lyrics-search-item-meta">
                        {kind}
                        {dur ? ` · ${dur}` : ''}
                      </span>
                    </div>
                    <div class="bym-lyrics-search-item-artist">
                      {item.artistName || 'Неизвестный исполнитель'}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        ) : lyricsState.status === 'loading' ? (
          <div class="bym-lyrics-empty">Поиск текста на LRCLib...</div>
        ) : lyricsState.status === 'instrumental' ? (
          <div class="bym-lyrics-empty">
            <div>Инструментальный трек</div>
            <button
              type="button"
              class="bym-lyrics-search-submit"
              onClick={() => setManualMode(true)}
            >
              Найти вручную
            </button>
          </div>
        ) : lyricsState.status === 'synced' && lyricsState.result ? (
          <div
            ref={linesContainerRef}
            class="bym-lyric-lines-container"
            onWheel={pauseAutoScroll}
            onTouchMove={pauseAutoScroll}
            onMouseDown={pauseAutoScroll}
          >
            {lyricsState.result.synced.map((line, idx) => (
              <button
                key={`${line.time}-${idx}`}
                type="button"
                data-lyric-index={idx}
                class={idx === activeIdx ? 'bym-lyric-line active' : 'bym-lyric-line'}
                onClick={() => {
                  userScrollingUntilRef.current = 0;
                  seekNativePlayback(line.time, true);
                }}
              >
                {line.text}
              </button>
            ))}
          </div>
        ) : lyricsState.status === 'plain' && lyricsState.result ? (
          <div class="bym-lyric-lines-container bym-lyric-lines-container--plain">
            {lyricsState.result.plain.map((line, idx) => (
              <p key={`${idx}-${line}`} class="bym-lyric-plain-line">
                {line || '\u00A0'}
              </p>
            ))}
          </div>
        ) : (
          <div class="bym-lyrics-empty">
            <div>Нажмите «Поиск», чтобы найти текст в LRCLib</div>
          </div>
        )}
      </div>
    </dialog>
  );
}
