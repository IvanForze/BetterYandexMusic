import { seekNativePlayback } from '@bym/ym-bridge';
import { useEffect, useRef } from 'preact/hooks';
import {
  activeLyricIndexSignal,
  lyricsPopoverAnchorSignal,
  lyricsPopoverForceSearchSignal,
  lyricsPopoverOpenSignal,
  lyricsStateSignal,
} from '../lyrics/state.ts';

const SCROLL_PAUSE_MS = 7000;
const CLICK_PAUSE_MS = 1000;

export function FullscreenLyricsView() {
  const lyricsState = lyricsStateSignal.value;
  const activeIdx = activeLyricIndexSignal.value;

  const containerRef = useRef<HTMLDivElement>(null);
  const pauseUntilRef = useRef<number>(0);
  const hasScrolledTrackRef = useRef<string | null>(null);

  const openManualSearch = (event: MouseEvent) => {
    event.stopPropagation();
    const target = event.currentTarget instanceof HTMLElement ? event.currentTarget : null;
    lyricsPopoverAnchorSignal.value = target;
    lyricsPopoverForceSearchSignal.value = true;
    lyricsPopoverOpenSignal.value = true;
  };

  useEffect(() => {
    if (lyricsState.status !== 'synced' || activeIdx < 0) return;
    const container = containerRef.current;
    if (!container) return;

    const isFirstScrollForTrack = hasScrolledTrackRef.current !== lyricsState.trackId;
    if (!isFirstScrollForTrack && Date.now() < pauseUntilRef.current) return;

    const activeEl = container.querySelector<HTMLElement>(`[data-idx="${activeIdx}"]`);
    if (!activeEl) return;

    const containerRect = container.getBoundingClientRect();
    const activeRect = activeEl.getBoundingClientRect();
    const targetTop =
      activeRect.top -
      containerRect.top +
      container.scrollTop -
      container.clientHeight / 2 +
      activeEl.clientHeight / 2;

    container.scrollTo({
      top: Math.max(0, targetTop),
      behavior: isFirstScrollForTrack ? 'auto' : 'smooth',
    });
    hasScrolledTrackRef.current = lyricsState.trackId;
  }, [lyricsState.status, lyricsState.trackId, activeIdx]);

  const onUserScroll = () => {
    pauseUntilRef.current = Date.now() + SCROLL_PAUSE_MS;
  };

  const onUserMouseDown = () => {
    pauseUntilRef.current = Date.now() + CLICK_PAUSE_MS;
  };

  if (lyricsState.status === 'loading') {
    return (
      <div
        ref={containerRef}
        class="ym-fullscreen-lyrics-container ym-fullscreen-lyrics-container--static"
      >
        <div class="ym-fullscreen-lyrics-empty">Загрузка текста...</div>
      </div>
    );
  }

  if (lyricsState.status === 'synced' && lyricsState.result) {
    return (
      <div
        ref={containerRef}
        class="ym-fullscreen-lyrics-container"
        data-track-id={lyricsState.trackId ?? ''}
        onWheel={onUserScroll}
        onTouchMove={onUserScroll}
        onMouseDown={onUserMouseDown}
      >
        {lyricsState.result.synced.map((line, idx) => (
          <button
            key={`${line.time}-${idx}`}
            type="button"
            data-idx={idx}
            data-time={line.time}
            class={
              idx === activeIdx ? 'ym-fullscreen-lyric-line active' : 'ym-fullscreen-lyric-line'
            }
            onClick={(event) => {
              event.stopPropagation();
              pauseUntilRef.current = 0;
              seekNativePlayback(line.time, true);
            }}
          >
            <div class="ym-fullscreen-lyric-original">{line.text || '...'}</div>
          </button>
        ))}

        <div class="ym-fullscreen-lyrics-footer">
          <button type="button" class="ym-fullscreen-lyrics-search-btn" onClick={openManualSearch}>
            Неверный текст? Найти в LRCLib
          </button>
        </div>
      </div>
    );
  }

  if (lyricsState.status === 'plain' && lyricsState.result) {
    return (
      <div
        ref={containerRef}
        class="ym-fullscreen-lyrics-container ym-fullscreen-lyrics-container--static"
        data-track-id={lyricsState.trackId ?? ''}
      >
        {lyricsState.result.plain.map((line, idx) => (
          <div key={`${idx}-${line}`} class="ym-fullscreen-lyric-line static">
            <div class="ym-fullscreen-lyric-original">{line || '\u00A0'}</div>
          </div>
        ))}

        <div class="ym-fullscreen-lyrics-footer">
          <button type="button" class="ym-fullscreen-lyrics-search-btn" onClick={openManualSearch}>
            Найти другую версию в LRCLib
          </button>
        </div>
      </div>
    );
  }

  if (lyricsState.status === 'instrumental') {
    return (
      <div
        ref={containerRef}
        class="ym-fullscreen-lyrics-container ym-fullscreen-lyrics-container--static"
      >
        <div class="ym-fullscreen-lyrics-empty">
          <div>Инструментальный трек</div>
          <button type="button" class="ym-fullscreen-lyrics-search-btn" onClick={openManualSearch}>
            Найти вручную в LRCLib
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      class="ym-fullscreen-lyrics-container ym-fullscreen-lyrics-container--static"
    >
      <div class="ym-fullscreen-lyrics-empty">
        <div>Текст песни отсутствует</div>
        <button type="button" class="ym-fullscreen-lyrics-search-btn" onClick={openManualSearch}>
          Найти вручную в LRCLib
        </button>
      </div>
    </div>
  );
}
