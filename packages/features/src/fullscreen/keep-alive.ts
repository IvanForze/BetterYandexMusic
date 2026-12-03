import { YM_SELECTORS } from '@bym/ym-bridge';

let activeSources = 0;
let keepAliveInterval: number | null = null;

function dispatchKeepAliveMouseMove(): void {
  const fullscreenRoot = document.querySelector(YM_SELECTORS.fullscreenRoot);
  if (!fullscreenRoot) return;
  fullscreenRoot.dispatchEvent(
    new MouseEvent('mousemove', {
      bubbles: true,
      cancelable: true,
      clientX: Math.round(window.innerWidth / 2),
      clientY: Math.round(window.innerHeight / 2),
    }),
  );
}

/**
 * Increments active keep-alive refcount so Yandex Music's fullscreen overlay controls
 * stay visible while the user hovers over our injected controls or has a popover open.
 */
export function acquireFullscreenControlsKeepAlive(): () => void {
  let released = false;
  activeSources++;
  if (keepAliveInterval === null) {
    dispatchKeepAliveMouseMove();
    keepAliveInterval = window.setInterval(dispatchKeepAliveMouseMove, 1000);
  }

  return () => {
    if (released) return;
    released = true;
    activeSources = Math.max(0, activeSources - 1);
    if (activeSources === 0 && keepAliveInterval !== null) {
      window.clearInterval(keepAliveInterval);
      keepAliveInterval = null;
    }
  };
}

/**
 * Attaches hover enter/leave listeners to an injected fullscreen DOM element
 * so hovering keeps native controls visible.
 */
export function registerFullscreenActiveElement(el: HTMLElement): () => void {
  let release: (() => void) | null = null;

  const onEnter = () => {
    if (!release) {
      release = acquireFullscreenControlsKeepAlive();
    }
  };
  const onLeave = () => {
    release?.();
    release = null;
  };

  el.addEventListener('mouseenter', onEnter);
  el.addEventListener('mouseleave', onLeave);

  return () => {
    el.removeEventListener('mouseenter', onEnter);
    el.removeEventListener('mouseleave', onLeave);
    release?.();
    release = null;
  };
}
