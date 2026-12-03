import { isAllowedProxyUrl } from '@bym/platform';
import { useEffect, useRef } from 'preact/hooks';
import type { GeniusClient } from './client.ts';
import { renderSafeHtmlInto } from './sanitize.ts';
import { geniusStateSignal, saveGeniusMode, selectedGeniusAnnotationSignal } from './state.ts';

export interface GeniusAnnotationPanelProps {
  client: GeniusClient;
}

export function GeniusAnnotationPanel({ client }: GeniusAnnotationPanelProps) {
  const geniusState = geniusStateSignal.value;
  const selected = selectedGeniusAnnotationSignal.value;
  const bodyHtmlRef = useRef<HTMLDivElement>(null);

  const referent = selected?.referentId
    ? (geniusState.referents.find((r) => r.id === selected.referentId) ?? null)
    : null;

  const referentHtml = referent?.html;

  useEffect(() => {
    const container = bodyHtmlRef.current;
    if (!container) return;
    if (!referentHtml) {
      container.replaceChildren();
      return;
    }

    let cancelled = false;
    renderSafeHtmlInto(container, referentHtml, { deferImageLoad: true });

    const images = Array.from(
      container.querySelectorAll<HTMLImageElement>('img[data-bym-img-src]'),
    );
    for (const img of images) {
      const src = img.getAttribute('data-bym-img-src');
      if (!src) continue;

      const normalized = src.startsWith('http://') ? `https://${src.slice(7)}` : src;
      if (isAllowedProxyUrl(normalized)) {
        img.style.display = 'none';
        void client.fetchImageAsDataUrl(normalized).then((dataUrl) => {
          if (cancelled || !img.isConnected) return;
          if (dataUrl) {
            img.src = dataUrl;
            img.style.display = '';
          } else {
            img.remove();
          }
        });
      } else {
        img.src = src;
        img.addEventListener(
          'error',
          () => {
            if (img.isConnected) img.remove();
          },
          { once: true },
        );
      }
    }

    return () => {
      cancelled = true;
    };
  }, [client, referentHtml]);

  return (
    <div class="ym-genius-annotation-panel">
      <div class="ym-genius-panel-header">
        <div class="ym-genius-panel-title">Genius</div>
        <button
          type="button"
          class="ym-genius-panel-exit-btn"
          onClick={(event) => {
            event.stopPropagation();
            saveGeniusMode(false);
          }}
        >
          Вернуться
        </button>
      </div>

      <div class="ym-genius-panel-body">
        {geniusState.status === 'loading' ? (
          <div class="ym-genius-annotation-welcome">
            <div class="ym-genius-annotation-welcome-title">Загрузка Genius...</div>
            <div class="ym-genius-annotation-welcome-desc">
              Ищем аннотации и разборы строчек для этого трека.
            </div>
          </div>
        ) : !selected ? (
          <div class="ym-genius-annotation-welcome">
            <div class="ym-genius-annotation-welcome-title">Смыслы и отсылки</div>
            <div class="ym-genius-annotation-welcome-desc">
              Нажмите на любую выделенную строчку текста песни слева, чтобы прочитать описание
              отсылки.
            </div>
          </div>
        ) : referent ? (
          <>
            <div class="ym-genius-annotation-kicker">Объяснение строчки</div>
            {selected.quote && <div class="ym-genius-annotation-quote">«{selected.quote}»</div>}
            <div ref={bodyHtmlRef} class="ym-genius-annotation-body" />
            {referent.authorNames && (
              <div class="ym-genius-annotation-authors">
                Контрибьюторы Genius: <strong>{referent.authorNames}</strong>
              </div>
            )}
          </>
        ) : (
          <div class="ym-genius-annotation-welcome">
            <div class="ym-genius-annotation-welcome-desc">Нет описания для этой строчки.</div>
          </div>
        )}
      </div>
    </div>
  );
}
