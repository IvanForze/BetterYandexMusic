import { currentTrack } from '@bym/ym-bridge';
import { GeniusLyricsRenderer } from '../genius/GeniusLyricsRenderer.tsx';
import { findGeniusReferentForLine } from '../genius/sanitize.ts';
import {
  geniusModeSignal,
  geniusStateSignal,
  selectedGeniusAnnotationSignal,
} from '../genius/state.ts';
import { SyncedLyrics } from '../lyrics/SyncedLyrics.tsx';
import {
  lyricsPopoverAnchorSignal,
  lyricsPopoverForceSearchSignal,
  lyricsPopoverOpenSignal,
  lyricsStateSignal,
} from '../lyrics/state.ts';
import { translatedLyricsSignal, translationEnabledSignal } from '../translation/state.ts';

export function FullscreenLyricsView() {
  const lyricsState = lyricsStateSignal.value;
  const isGeniusMode = geniusModeSignal.value;
  const geniusState = geniusStateSignal.value;
  const selectedAnnotation = selectedGeniusAnnotationSignal.value;
  const translationEnabled = translationEnabledSignal.value;
  const translatedEntry = translatedLyricsSignal.value;

  const openManualSearch = (event: MouseEvent) => {
    event.stopPropagation();
    const target = event.currentTarget instanceof HTMLElement ? event.currentTarget : null;
    lyricsPopoverAnchorSignal.value = target;
    lyricsPopoverForceSearchSignal.value = true;
    lyricsPopoverOpenSignal.value = true;
  };

  if (isGeniusMode && geniusState.lyricsHtml) {
    return <GeniusLyricsRenderer />;
  }

  const translatedLines =
    translationEnabled && translatedEntry && translatedEntry.trackId === lyricsState.trackId
      ? translatedEntry.lines
      : null;

  const hasTranslationClass = translationEnabled ? ' ym-has-translation' : '';

  if (lyricsState.status === 'loading') {
    return (
      <div
        class={`ym-fullscreen-lyrics-container ym-fullscreen-lyrics-container--static${hasTranslationClass}`}
      >
        <div class="ym-fullscreen-lyrics-empty">Загрузка текста...</div>
      </div>
    );
  }

  if (lyricsState.status === 'synced' && lyricsState.result && lyricsState.trackId) {
    const track = currentTrack.value;
    return (
      <SyncedLyrics
        variant="fullscreen"
        trackId={lyricsState.trackId}
        lines={lyricsState.result.synced}
        artist={track?.artist ?? lyricsState.result.artistName}
        coverUrl={track?.coverUrl}
        hasTranslation={translationEnabled}
        getLinePresentation={(line, index) => {
          const geniusRef = isGeniusMode
            ? findGeniusReferentForLine(line.text, geniusState.referents)
            : null;
          const isSelectedRef = Boolean(
            geniusRef && selectedAnnotation?.referentId === geniusRef.id,
          );

          const classes = [];
          if (geniusRef) classes.push('ym-lyric-annotated');
          if (isSelectedRef) classes.push('ym-genius-annotation-selected');

          return {
            className: classes.join(' '),
            translation: translatedLines?.[index],
            onClick: isGeniusMode
              ? () => {
                  selectedGeniusAnnotationSignal.value = {
                    referentId: geniusRef?.id ?? null,
                    quote: line.text,
                  };
                }
              : undefined,
          };
        }}
      >
        <div class="ym-fullscreen-lyrics-footer">
          {lyricsState.result.source === 'better-lyrics' && (
            <a
              class="bym-lyrics-source"
              href="https://better-lyrics.boidu.dev/"
              target="_blank"
              rel="noreferrer"
            >
              Better Lyrics
            </a>
          )}
          <button type="button" class="ym-fullscreen-lyrics-search-btn" onClick={openManualSearch}>
            Неверный текст? Найти в LRCLib
          </button>
        </div>
      </SyncedLyrics>
    );
  }

  if (lyricsState.status === 'plain' && lyricsState.result) {
    return (
      <div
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
      <div class="ym-fullscreen-lyrics-container ym-fullscreen-lyrics-container--static">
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
    <div class="ym-fullscreen-lyrics-container ym-fullscreen-lyrics-container--static">
      <div class="ym-fullscreen-lyrics-empty">
        <div>Текст песни отсутствует</div>
        <button type="button" class="ym-fullscreen-lyrics-search-btn" onClick={openManualSearch}>
          Найти вручную в LRCLib
        </button>
      </div>
    </div>
  );
}
