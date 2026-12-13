import { injectStyle } from '@bym/ui';
import { YM_SELECTORS, currentTrack } from '@bym/ym-bridge';
import { effect } from '@preact/signals';
import { render } from 'preact';
import { fullscreenRootSignal } from '../fullscreen/state.ts';
import { lyricsStateSignal } from '../lyrics/state.ts';
import type { BymFeature } from '../registry.ts';
import { TranslateControls } from './TranslateControls.tsx';
import { TranslationClient } from './client.ts';
import { targetLangSignal, translatedLyricsSignal, translationEnabledSignal } from './state.ts';
import translationCss from './translation.css?inline';

const STYLE_ID = 'bym-translation-styles';
const CONTROLS_MOUNT_ATTR = 'data-bym-translate-controls-mount';

function applyTranslationsToNativeLines(
  nativeLines: NodeListOf<HTMLElement>,
  translations: readonly string[],
): void {
  if (translations.length === 0) return;
  nativeLines.forEach((lineEl, idx) => {
    if (lineEl.style.position !== 'relative') {
      lineEl.style.position = 'relative';
    }
    let translationEl = lineEl.querySelector<HTMLDivElement>('.ym-native-lyrics-translation');
    if (!translationEl) {
      translationEl = document.createElement('div');
      translationEl.className = 'ym-native-lyrics-translation';
      lineEl.appendChild(translationEl);
    }
    const text = translations[idx % translations.length] ?? '';
    if (text) {
      if (translationEl.textContent !== text) {
        translationEl.textContent = text;
      }
      translationEl.style.display = 'block';
    } else {
      translationEl.style.display = 'none';
    }
  });
}

/**
 * Lyrics translation feature:
 * - Translates custom lyrics and Yandex Music's native synced lyrics via Google Translate
 * - Injects a circular translate button + language/toggle popover in fullscreen player controls
 * - Preserves legacy `ymTranslationEnabled` & `ymTargetLang` storage keys
 */
export const translationFeature: BymFeature = {
  id: 'translation',
  name: 'Перевод текстов',
  description: 'Перевод синхронизированных и нативных текстов песен в полноэкранном плеере',
  init(ctx) {
    const removeCss = injectStyle(STYLE_ID, translationCss);
    const client = new TranslationClient(ctx.platform.net);

    let customSeq = 0;
    let nativeSeq = 0;
    let mountedControlsHost: HTMLElement | null = null;
    let nativeObserver: MutationObserver | null = null;
    let nativeScheduled = false;

    const unmountControls = () => {
      if (mountedControlsHost) {
        render(null, mountedControlsHost);
        mountedControlsHost.remove();
        mountedControlsHost = null;
      }
    };

    const detachNativeObserver = () => {
      if (nativeObserver) {
        nativeObserver.disconnect();
        nativeObserver = null;
      }
    };

    const syncNativeLyricsTranslation = () => {
      const fsRoot = fullscreenRootSignal.value;
      if (!fsRoot || !document.contains(fsRoot)) return;
      const contentRoot = fsRoot.querySelector<HTMLElement>(YM_SELECTORS.fullscreenContentRoot);
      if (!contentRoot) return;

      const enabled = translationEnabledSignal.value;
      const lang = targetLangSignal.value;

      if (!enabled) {
        contentRoot.classList.remove('ym-translation-active');
        for (const el of contentRoot.querySelectorAll<HTMLElement>(
          '.ym-native-lyrics-translation',
        )) {
          el.style.display = 'none';
        }
        return;
      }

      const nativeLines = contentRoot.querySelectorAll<HTMLElement>(
        '[class*="SyncLyricsScroller_line"]',
      );
      if (nativeLines.length === 0) return;

      contentRoot.classList.add('ym-translation-active');

      const trackId = currentTrack.value?.id ?? 'unknown';
      const cacheKey = `native:${trackId}:${lang}`;
      const cached = client.getCached(cacheKey);
      if (cached && cached.length === nativeLines.length) {
        applyTranslationsToNativeLines(nativeLines, cached);
        return;
      }

      const sourceTexts = Array.from(nativeLines).map((lineEl) => {
        const span = lineEl.querySelector('[class*="SyncLyricsLine_root"]');
        return (span?.textContent ?? '').trim();
      });
      if (!sourceTexts.some(Boolean)) return;

      const seq = ++nativeSeq;
      void client
        .translateLines(cacheKey, sourceTexts, lang)
        .then((translated) => {
          if (seq !== nativeSeq || !translationEnabledSignal.value) return;
          const freshLines = contentRoot.querySelectorAll<HTMLElement>(
            '[class*="SyncLyricsScroller_line"]',
          );
          if (freshLines.length > 0) {
            applyTranslationsToNativeLines(freshLines, translated);
          }
        })
        .catch(() => {});
    };

    const scheduleNativeSync = () => {
      if (nativeScheduled) return;
      nativeScheduled = true;
      requestAnimationFrame(() => {
        nativeScheduled = false;
        syncNativeLyricsTranslation();
      });
    };

    // 1. Translate custom lyrics reactively whenever lyrics/lang/enabled changes
    const stopCustomEffect = effect(() => {
      const seq = ++customSeq;
      const enabled = translationEnabledSignal.value;
      const lang = targetLangSignal.value;
      const state = lyricsStateSignal.value;

      if (!enabled || !state.trackId || !state.result) {
        translatedLyricsSignal.value = null;
        return;
      }

      const rawLines =
        state.status === 'synced'
          ? state.result.synced.map((l) => l.text)
          : state.status === 'plain'
            ? state.result.plain
            : [];

      if (rawLines.length === 0) {
        translatedLyricsSignal.value = null;
        return;
      }

      const trackId = state.trackId;
      const cacheKey = `custom:${trackId}:${lang}:${JSON.stringify(rawLines)}`;
      const cached = client.getCached(cacheKey);
      if (cached && cached.length === rawLines.length) {
        translatedLyricsSignal.value = { trackId, lang, lines: cached };
        return;
      }

      translatedLyricsSignal.value = null;
      void client
        .translateLines(cacheKey, rawLines, lang)
        .then((translated) => {
          if (seq !== customSeq || !translationEnabledSignal.value) return;
          translatedLyricsSignal.value = { trackId, lang, lines: translated };
        })
        .catch(() => {
          if (seq === customSeq) {
            translatedLyricsSignal.value = null;
          }
        });
    });

    // 2. Mount TranslateControls into fullscreen controls & watch native lyrics DOM
    const stopFsEffect = effect(() => {
      const fsRoot = fullscreenRootSignal.value;
      void translationEnabledSignal.value;
      void targetLangSignal.value;
      void currentTrack.value?.id;

      if (!fsRoot || !document.contains(fsRoot)) {
        detachNativeObserver();
        unmountControls();
        return;
      }

      const controlsRoot = fsRoot.querySelector<HTMLElement>(YM_SELECTORS.fullscreenControlsRoot);
      if (controlsRoot) {
        if (window.getComputedStyle(controlsRoot).position === 'static') {
          controlsRoot.style.position = 'relative';
        }
        if (!mountedControlsHost || !controlsRoot.contains(mountedControlsHost)) {
          unmountControls();
          const host = document.createElement('div');
          host.setAttribute(CONTROLS_MOUNT_ATTR, 'true');
          host.style.display = 'contents';
          controlsRoot.appendChild(host);
          mountedControlsHost = host;
          render(<TranslateControls />, host);
        }
      }

      if (!nativeObserver) {
        nativeObserver = new MutationObserver((mutations) => {
          const isInternal = mutations.every((m) => {
            const target = m.target instanceof Element ? m.target : m.target.parentElement;
            return Boolean(
              target?.closest(`[${CONTROLS_MOUNT_ATTR}="true"], .ym-native-lyrics-translation`),
            );
          });
          if (isInternal) return;
          scheduleNativeSync();
        });
        nativeObserver.observe(fsRoot, { childList: true, subtree: true });
      }

      scheduleNativeSync();
    });

    return () => {
      customSeq++;
      nativeSeq++;
      stopCustomEffect();
      stopFsEffect();
      detachNativeObserver();
      unmountControls();
      translatedLyricsSignal.value = null;
      removeCss();
    };
  },
};
