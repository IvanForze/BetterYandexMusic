import { injectStyle, mountPreact } from '@bym/ui';
import { YM_SELECTORS } from '@bym/ym-bridge';
import type { BymFeature } from '../registry.ts';
import { ScaleSettingsControl, ScaleToastHud } from './ScaleControls.tsx';
import scaleCss from './scale-changer.css?inline';
import {
  SCALE_STEP,
  clampScale,
  persistScale,
  readSavedScale,
  scaleSignal,
  scaleToastVisible,
} from './state.ts';

const ZOOM_STYLE_ID = 'ym-scale-changer-style';
const UI_STYLE_ID = 'bym-scale-changer-ui-styles';
const TOAST_ROOT_ID = 'bym-scale-toast-root';
const TOAST_DURATION_MS = 1200;

function applyZoomCss(scale: number): void {
  const hasKnownLayout = Boolean(document.querySelector(YM_SELECTORS.layoutRoots));
  const targetSelector = hasKnownLayout
    ? YM_SELECTORS.layoutRoots
    : `#root > div:first-child, #root, ${YM_SELECTORS.layoutRoots}`;

  injectStyle(
    ZOOM_STYLE_ID,
    `
      ${targetSelector} {
        zoom: ${scale} !important;
      }
    `,
  );
}

/**
 * UI Zoom & Scaling controller:
 * - Persists user scale across sessions (`ym-interface-scale` + legacy key)
 * - Hotkeys: Ctrl/Cmd + (+ / - / 0) and Ctrl/Cmd + Mouse Wheel
 * - Floating HUD toast & modular Settings section
 */
export const scaleChangerFeature: BymFeature = {
  id: 'scale-changer',
  name: 'Масштаб интерфейса',
  description: 'Масштабирование интерфейса (горячие клавиши, колесо мыши, слайдер в настройках)',
  init(ctx) {
    let toastTimer: ReturnType<typeof setTimeout> | null = null;

    const removeUiCss = injectStyle(UI_STYLE_ID, scaleCss);
    const unmountToast = mountPreact(TOAST_ROOT_ID, <ScaleToastHud />);

    const showToast = () => {
      scaleToastVisible.value = true;
      if (toastTimer) clearTimeout(toastTimer);
      toastTimer = setTimeout(() => {
        scaleToastVisible.value = false;
        toastTimer = null;
      }, TOAST_DURATION_MS);
    };

    const setScale = (rawScale: number, shouldShowToast = false) => {
      const clamped = clampScale(rawScale);
      scaleSignal.value = clamped;
      persistScale(clamped);
      applyZoomCss(clamped);
      if (shouldShowToast) {
        showToast();
      }
    };

    // Initial load & apply
    setScale(readSavedScale(), false);

    // Re-apply targeted zoom selector once Yandex Music finishes mounting its layout root
    const stopLayoutWatch = ctx.dom.onElement(YM_SELECTORS.layoutRoots, () => {
      applyZoomCss(scaleSignal.value);
    });

    // Keyboard shortcuts: Ctrl/Cmd + Plus, Minus, 0
    const onKeyDown = (event: KeyboardEvent) => {
      if (!event.ctrlKey && !event.metaKey) return;

      const target = event.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || target?.isContentEditable) {
        if (event.key !== '+' && event.key !== '=' && event.key !== '-' && event.key !== '0') {
          return;
        }
      }

      if (
        event.key === '+' ||
        event.key === '=' ||
        event.key === 'Add' ||
        event.code === 'NumpadAdd'
      ) {
        event.preventDefault();
        setScale(scaleSignal.value + SCALE_STEP, true);
      } else if (
        event.key === '-' ||
        event.key === '_' ||
        event.key === 'Subtract' ||
        event.code === 'NumpadSubtract'
      ) {
        event.preventDefault();
        setScale(scaleSignal.value - SCALE_STEP, true);
      } else if (event.key === '0' || event.code === 'Numpad0') {
        event.preventDefault();
        setScale(1.0, true);
      }
    };

    // Ctrl/Cmd + Mouse Wheel zoom
    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      if (event.deltaY < 0) {
        setScale(scaleSignal.value + SCALE_STEP, true);
      } else if (event.deltaY > 0) {
        setScale(scaleSignal.value - SCALE_STEP, true);
      }
    };

    window.addEventListener('keydown', onKeyDown, { passive: false });
    window.addEventListener('wheel', onWheel, { passive: false });

    const unregisterSetting = ctx.registerSettingsItem({
      id: 'scale-changer',
      groupId: 'general',
      order: 10,
      title: 'Масштаб интерфейса',
      description:
        'Увеличение или уменьшение размера элементов приложения (Ctrl +, Ctrl -, Ctrl 0 или Ctrl + колесо мыши)',
      render: () => <ScaleSettingsControl onSetScale={setScale} />,
    });

    return () => {
      unregisterSetting();
      stopLayoutWatch();
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('wheel', onWheel);
      if (toastTimer) clearTimeout(toastTimer);
      scaleToastVisible.value = false;
      unmountToast();
      removeUiCss();
      document.getElementById(ZOOM_STYLE_ID)?.remove();
    };
  },
};
