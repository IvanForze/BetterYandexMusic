import { useEffect, useRef } from 'preact/hooks';
import { activeLyricIndexSignal, lyricsStateSignal } from '../lyrics/state.ts';
import { alignGeniusDomWithLyrics, renderSafeHtmlInto } from './sanitize.ts';
import { geniusStateSignal, selectedGeniusAnnotationSignal } from './state.ts';

const SCROLL_PAUSE_MS = 7000;
const CLICK_PAUSE_MS = 1000;

export function GeniusLyricsRenderer() {
  const geniusState = geniusStateSignal.value;
  const lyricsState = lyricsStateSignal.value;
  const activeIdx = activeLyricIndexSignal.value;
  const selected = selectedGeniusAnnotationSignal.value;

  const containerRef = useRef<HTMLDivElement>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const pauseUntilRef = useRef<number>(0);

  const syncedLines = lyricsState.result?.synced;
  const lyricsHtml = geniusState.lyricsHtml;
  const trackId = geniusState.trackId;

  // Render sanitized Genius HTML & align text nodes with LRCLib lines
  useEffect(() => {
    const wrapper = wrapperRef.current;
    if (!wrapper || !lyricsHtml) return;

    renderSafeHtmlInto(wrapper, lyricsHtml);
    alignGeniusDomWithLyrics(wrapper, syncedLines ?? []);

    const onClick = (event: MouseEvent) => {
      const target = event.target as Element | null;
      const linkEl = target?.closest<HTMLElement>('.ym-lyric-annotated');
      if (!linkEl || !wrapper.contains(linkEl)) return;

      event.preventDefault();
      event.stopPropagation();
      pauseUntilRef.current = Date.now() + CLICK_PAUSE_MS;

      const refId = linkEl.getAttribute('data-id');
      const quote = (linkEl.textContent ?? '').trim();
      selectedGeniusAnnotationSignal.value = {
        referentId: refId,
        quote,
      };
    };

    wrapper.addEventListener('click', onClick);
    return () => {
      wrapper.removeEventListener('click', onClick);
    };
  }, [lyricsHtml, syncedLines]);

  // Sync selected referent highlight classes
  useEffect(() => {
    const wrapper = wrapperRef.current;
    if (!wrapper || !lyricsHtml) return;
    for (const el of wrapper.querySelectorAll('.ym-genius-annotation-selected')) {
      el.classList.remove('ym-genius-annotation-selected');
    }
    const refId = selected?.referentId;
    if (!refId) return;
    for (const el of wrapper.querySelectorAll('.ym-lyric-annotated')) {
      if (el.getAttribute('data-id') === refId) {
        el.classList.add('ym-genius-annotation-selected');
      }
    }
  }, [selected?.referentId, lyricsHtml]);

  // Sync active lyric line highlight & auto-scroll
  useEffect(() => {
    const container = containerRef.current;
    const wrapper = wrapperRef.current;
    if (!container || !wrapper || !lyricsHtml) return;

    for (const el of wrapper.querySelectorAll('.ym-genius-lyric-line.active')) {
      el.classList.remove('active');
    }
    if (activeIdx < 0) return;

    const matching = wrapper.querySelectorAll<HTMLElement>(
      `.ym-genius-lyric-line[data-idx="${activeIdx}"]`,
    );
    if (matching.length === 0) return;
    for (const el of matching) {
      el.classList.add('active');
    }

    if (Date.now() < pauseUntilRef.current) return;
    const firstActive = matching[0];
    if (!firstActive) return;

    const containerRect = container.getBoundingClientRect();
    const activeRect = firstActive.getBoundingClientRect();
    const targetTop =
      activeRect.top -
      containerRect.top +
      container.scrollTop -
      container.clientHeight / 2 +
      firstActive.clientHeight / 2;

    container.scrollTo({
      top: Math.max(0, targetTop),
      behavior: 'smooth',
    });
  }, [activeIdx, lyricsHtml]);

  const onUserScroll = () => {
    pauseUntilRef.current = Date.now() + SCROLL_PAUSE_MS;
  };

  return (
    <div
      ref={containerRef}
      class="ym-fullscreen-lyrics-container"
      data-track-id={trackId ?? ''}
      onWheel={onUserScroll}
      onTouchMove={onUserScroll}
    >
      <div ref={wrapperRef} class="ym-genius-lyrics-rendered" />
    </div>
  );
}
