import { injectStyle } from '@bym/ui';
import { YM_SELECTORS, currentTrack } from '@bym/ym-bridge';
import { effect } from '@preact/signals';
import { render } from 'preact';
import { registerFullscreenActiveElement } from '../fullscreen/keep-alive.ts';
import { fullscreenRootSignal } from '../fullscreen/state.ts';
import type { BymFeature } from '../registry.ts';
import { GeniusAnnotationPanel } from './GeniusAnnotationPanel.tsx';
import { GeniusClient } from './client.ts';
import geniusCss from './genius.css?inline';
import {
  geniusModeSignal,
  geniusStateSignal,
  resetGeniusState,
  saveGeniusMode,
  selectedGeniusAnnotationSignal,
} from './state.ts';

const STYLE_ID = 'bym-genius-styles';
const TOGGLE_CLASS = 'ym-fullscreen-genius-btn';
const PANEL_MOUNT_ATTR = 'data-bym-genius-panel-mount';
const SVG_NS = 'http://www.w3.org/2000/svg';

const GENIUS_ICON_PATH =
  'M12.897 1.235c-.36.001-.722.013-1.08.017-.218-.028-.371.225-.352.416-.035 1.012.023 2.025-.016 3.036-.037.841-.555 1.596-1.224 2.08-.5.345-1.118.435-1.671.663.121.78.434 1.556 1.057 2.07 1.189 1.053 3.224.86 4.17-.426.945-1.071.453-2.573.603-3.854.286-.48.937-.132 1.317-.49-.34-1.249-.81-2.529-1.725-3.472a11.125 11.125 0 00-1.08-.04zm-10.42.006C.53 2.992-.386 5.797.154 8.361c.384 2.052 1.682 3.893 3.45 4.997.134-.23.23-.476.09-.73-.95-2.814-.138-6.119 1.986-8.19.014-.986.043-1.976-.003-2.961l-.188-.214c-1.003-.051-2.008 0-3.01-.022zm17.88.055l-.205.356c.265.938.6 1.862.72 2.834.58 3.546-.402 7.313-2.614 10.14-1.816 2.353-4.441 4.074-7.334 4.773-2.66.66-5.514.45-8.064-.543-.068.079-.207.237-.275.318 2.664 2.629 6.543 3.969 10.259 3.498 3.075-.327 5.995-1.865 8.023-4.195 1.935-2.187 3.083-5.07 3.125-7.992.122-3.384-1.207-6.819-3.636-9.19z';

function createGeniusSvg(): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('focusable', 'false');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', '20');
  svg.setAttribute('height', '20');
  svg.setAttribute('fill', 'currentColor');

  const path = document.createElementNS(SVG_NS, 'path');
  path.setAttribute('d', GENIUS_ICON_PATH);
  svg.appendChild(path);
  return svg;
}

function alignGeniusToggleWithCloseBtn(toggle: HTMLElement, fsRoot: HTMLElement): void {
  const closeBtn = fsRoot.querySelector<HTMLElement>(
    '[class*="FullscreenPlayerDesktop_closeButton"], [class*="closeButton"], header button[aria-label="Закрыть"], button[aria-label*="акрыть"]',
  );
  if (!closeBtn) return;

  const closeRect = closeBtn.getBoundingClientRect();
  const rootRect = fsRoot.getBoundingClientRect();
  if (closeRect.width === 0 || closeRect.height === 0) return;

  const closeCenterX = closeRect.left + closeRect.width / 2;
  const toggleWidth = toggle.offsetWidth || 40;
  const left = Math.round(closeCenterX - toggleWidth / 2 - rootRect.left);
  const top = Math.round(closeRect.bottom - rootRect.top + 16);

  toggle.style.setProperty('top', `${top}px`, 'important');
  toggle.style.setProperty('left', `${left}px`, 'important');
  toggle.style.setProperty('right', 'auto', 'important');
}

/**
 * Genius integration feature:
 * - Injects a Genius toggle button under the fullscreen player's close button
 * - Fetches song annotations (referents) & lyrics from genius.com via PlatformBridge
 * - Swaps fullscreen layout to show annotated lyrics on the left and a glassmorphic
 *   sanitized explanation panel on the right
 * - Preserves legacy `ymGeniusMode` storage key
 */
export const geniusFeature: BymFeature = {
  id: 'genius',
  name: 'Genius аннотации',
  description: 'Смыслы и отсылки строчек с Genius прямо в полноэкранном плеере',
  init(ctx) {
    const removeCss = injectStyle(STYLE_ID, geniusCss);
    const client = new GeniusClient(ctx.platform.net);

    let fetchSeq = 0;
    let lastFetchedTrackId = '';
    let toggleBtn: HTMLButtonElement | null = null;
    let cleanupToggleHover: (() => void) | null = null;
    let mountedPanelHost: HTMLElement | null = null;

    const removeToggle = () => {
      cleanupToggleHover?.();
      cleanupToggleHover = null;
      if (toggleBtn) {
        toggleBtn.remove();
        toggleBtn = null;
      }
    };

    const unmountPanel = () => {
      if (mountedPanelHost) {
        render(null, mountedPanelHost);
        mountedPanelHost.remove();
        mountedPanelHost = null;
      }
    };

    const onResize = () => {
      const fsRoot = fullscreenRootSignal.value;
      if (fsRoot && toggleBtn && fsRoot.contains(toggleBtn)) {
        alignGeniusToggleWithCloseBtn(toggleBtn, fsRoot);
      }
    };
    window.addEventListener('resize', onResize);

    // 1. Fetch Genius data whenever Genius mode is active in fullscreen for a new track
    const stopFetchEffect = effect(() => {
      const isGenius = geniusModeSignal.value;
      const fsRoot = fullscreenRootSignal.value;
      const track = currentTrack.value;

      if (!track || !track.title || !track.artist) {
        lastFetchedTrackId = '';
        fetchSeq++;
        resetGeniusState();
        return;
      }

      if (!isGenius || !fsRoot) return;
      if (track.id === lastFetchedTrackId) return;
      lastFetchedTrackId = track.id;

      const seq = ++fetchSeq;
      selectedGeniusAnnotationSignal.value = null;
      geniusStateSignal.value = {
        trackId: track.id,
        status: 'loading',
        songId: null,
        referents: [],
        lyricsHtml: null,
      };

      void client
        .fetchForTrack(track)
        .then((payload) => {
          if (seq !== fetchSeq) return;
          if (!payload) {
            geniusStateSignal.value = {
              trackId: track.id,
              status: 'not_found',
              songId: null,
              referents: [],
              lyricsHtml: null,
            };
            return;
          }
          geniusStateSignal.value = {
            trackId: track.id,
            status: 'loaded',
            songId: payload.songId,
            referents: payload.referents,
            lyricsHtml: payload.lyricsHtml,
          };
        })
        .catch(() => {
          if (seq !== fetchSeq) return;
          geniusStateSignal.value = {
            trackId: track.id,
            status: 'error',
            songId: null,
            referents: [],
            lyricsHtml: null,
          };
        });
    });

    // 2. Mount/update Genius toggle button & annotation panel in fullscreen
    const stopFsEffect = effect(() => {
      const fsRoot = fullscreenRootSignal.value;
      const isGenius = geniusModeSignal.value;

      if (!fsRoot || !document.contains(fsRoot)) {
        removeToggle();
        unmountPanel();
        return;
      }

      // Ensure Genius toggle button is mounted directly in fullscreenRoot
      if (!toggleBtn || !fsRoot.contains(toggleBtn)) {
        removeToggle();
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = TOGGLE_CLASS;
        btn.setAttribute('aria-label', 'Genius');
        btn.title = 'Смыслы и отсылки Genius';
        btn.appendChild(createGeniusSvg());

        btn.addEventListener('click', (event) => {
          event.stopPropagation();
          const next = !geniusModeSignal.value;
          if (next) {
            const playQueueBtn = fsRoot.querySelector<HTMLButtonElement>(
              YM_SELECTORS.fullscreenPlayQueueButton,
            );
            if (playQueueBtn?.getAttribute('aria-pressed') === 'true') {
              playQueueBtn.click();
            }
          }
          saveGeniusMode(next);
        });

        fsRoot.appendChild(btn);
        cleanupToggleHover = registerFullscreenActiveElement(btn);
        toggleBtn = btn;
      }

      toggleBtn.setAttribute('aria-pressed', isGenius ? 'true' : 'false');
      toggleBtn.classList.toggle('active', isGenius);
      toggleBtn.classList.toggle('ym-hidden', isGenius);
      alignGeniusToggleWithCloseBtn(toggleBtn, fsRoot);

      // Toggle `.ym-genius-active` class on fullscreenRoot
      fsRoot.classList.toggle('ym-genius-active', isGenius);

      // Mount/unmount annotation panel inside fullscreenContent
      const fullscreenContent = fsRoot.querySelector<HTMLElement>(YM_SELECTORS.fullscreenContent);
      if (isGenius && fullscreenContent) {
        if (!mountedPanelHost || !fullscreenContent.contains(mountedPanelHost)) {
          unmountPanel();
          const host = document.createElement('div');
          host.setAttribute(PANEL_MOUNT_ATTR, 'true');
          host.style.display = 'contents';
          fullscreenContent.appendChild(host);
          mountedPanelHost = host;
          render(<GeniusAnnotationPanel client={client} />, host);
        }
      } else {
        unmountPanel();
      }
    });

    return () => {
      fetchSeq++;
      stopFetchEffect();
      stopFsEffect();
      window.removeEventListener('resize', onResize);
      removeToggle();
      unmountPanel();
      resetGeniusState();
      removeCss();
    };
  },
};
