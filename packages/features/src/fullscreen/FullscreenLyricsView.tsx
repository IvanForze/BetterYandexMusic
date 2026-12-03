import { seekNativePlayback } from '@bym/ym-bridge';
import { useEffect, useRef } from 'preact/hooks';
import { GeniusLyricsRenderer } from '../genius/GeniusLyricsRenderer.tsx';
import { findGeniusReferentForLine } from '../genius/sanitize.ts';
import {
  geniusModeSignal,
  geniusStateSignal,
  selectedGeniusAnnotationSignal,
} from '../genius/state.ts';
import {
  activeLyricIndexSignal,
  lyricsPopoverAnchorSignal,
  lyricsPopoverForceSearchSignal,
  lyricsPopoverOpenSignal,
  lyricsStateSignal,
} from '../lyrics/state.ts';
import { translatedLyricsSignal, translationEnabledSignal } from '../translation/state.ts';

const SCROLL_PAUSE_MS = 7000;
const CLICK_PAUSE_MS = 1000;

export function FullscreenLyricsView() {
  const lyricsState = lyricsStateSignal.value;
  const activeIdx = activeLyricIndexSignal.value;
  const isGeniusMode = geniusModeSignal.value;
  const geniusState = geniusStateSignal.value;
  const selectedAnnotation = selectedGeniusAnnotationSignal.value;
  const translationEnabled = translationEnabledSignal.value;
  const translatedEntry = translatedLyricsSignal.value;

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
    if (isGeniusMode && geniusState.lyricsHtml) return;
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
  }, [isGeniusMode, geniusState.lyricsHtml, lyricsState.status, lyricsState.trackId, activeIdx]);

  if (isGeniusMode && geniusState.lyricsHtml) {
    return <GeniusLyricsRenderer />;
  }

  const onUserScroll = () => {
    pauseUntilRef.current = Date.now() + SCROLL_PAUSE_MS;
  };

  const onUserMouseDown = () => {
    pauseUntilRef.current = Date.now() + CLICK_PAUSE_MS;
  };

  const translatedLines =
    translationEnabled && translatedEntry && translatedEntry.trackId === lyricsState.trackId
      ? translatedEntry.lines
      : null;

  const hasTranslationClass = translationEnabled ? ' ym-has-translation' : '';

  if (lyricsState.status === 'loading') {
    return (
      <div
        ref={containerRef}
        class={`ym-fullscreen-lyrics-container ym-fullscreen-lyrics-container--static${hasTranslationClass}`}
      >
        <div class="ym-fullscreen-lyrics-empty">Загрузка текста...</div>
      </div>
    );
  }

  if (lyricsState.status === 'synced' && lyricsState.result) {
    return (
      <div
        ref={containerRef}
        class={`ym-fullscreen-lyrics-container${hasTranslationClass}`}
        data-track-id={lyricsState.trackId ?? ''}
        onWheel={onUserScroll}
        onTouchMove={onUserScroll}
        onMouseDown={onUserMouseDown}
      >
        {lyricsState.result.synced.map((line, idx) => {
          const translatedText = translatedLines?.[idx] ?? '';
          const geniusRef = isGeniusMode
            ? findGeniusReferentForLine(line.text, geniusState.referents)
            : null;
          const isSelectedRef = Boolean(
            geniusRef && selectedAnnotation?.referentId === geniusRef.id,
          );

          const classes = ['ym-fullscreen-lyric-line'];
          if (idx === activeIdx) classes.push('active');
          if (geniusRef) classes.push('ym-lyric-annotated');
          if (isSelectedRef) classes.push('ym-genius-annotation-selected');

          return (
            <button
              key={`${line.time}-${idx}`}
              type="button"
              data-idx={idx}
              data-time={line.time}
              class={classes.join(' ')}
              onClick={(event) => {
                event.stopPropagation();
                pauseUntilRef.current = 0;
                if (isGeniusMode) {
                  selectedGeniusAnnotationSignal.value = {
                    referentId: geniusRef?.id ?? null,
                    quote: line.text,
                  };
                } else {
                  seekNativePlayback(line.time, true);
                }
              }}
            >
              <div class="ym-fullscreen-lyric-original">{line.text || '...'}</div>
              {translatedText && (
                <div class="ym-fullscreen-lyric-translation">{translatedText}</div>
              )}
            </button>
          );
        })}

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
        class={`ym-fullscreen-lyrics-container ym-fullscreen-lyrics-container--static${hasTranslationClass}`}
        data-track-id={lyricsState.trackId ?? ''}
      >
        {lyricsState.result.plain.map((line, idx) => {
          const translatedText = translatedLines?.[idx] ?? '';
          return (
            <div key={`${idx}-${line}`} class="ym-fullscreen-lyric-line static">
              <div class="ym-fullscreen-lyric-original">{line || '\u00A0'}</div>
              {translatedText && (
                <div class="ym-fullscreen-lyric-translation">{translatedText}</div>
              )}
            </div>
          );
        })}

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
