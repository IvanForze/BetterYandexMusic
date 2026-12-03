import { injectStyle } from '@bym/ui';
import { YM_SELECTORS, currentTrack } from '@bym/ym-bridge';
import { effect } from '@preact/signals';
import { render } from 'preact';
import { fullscreenRootSignal } from '../fullscreen/state.ts';
import type { BymFeature } from '../registry.ts';
import { RztRatingsBar } from './RztRatingsBar.tsx';
import { RztClient } from './client.ts';
import rztCss from './rzt.css?inline';
import { resetRztState, rztStateSignal } from './state.ts';

const STYLE_ID = 'bym-rzt-styles';
const MOUNT_ATTR = 'data-bym-rzt-mount';

/**
 * Risa za Tvorchestvo (РЗТ) ratings feature:
 * - Automatically fetches track ratings from risazatvorchestvo.com via PlatformBridge
 * - Displays the 3 rating circles (Народ с рецензиями / Народ без рецензий / Фломастер)
 *   in the top-center of Yandex Music's fullscreen player cover
 */
export const rztFeature: BymFeature = {
  id: 'rzt',
  name: 'Оценки РЗТ',
  description: 'Отображение оценок Рисы за творчество в полноэкранном плеере',
  init(ctx) {
    const removeCss = injectStyle(STYLE_ID, rztCss);
    const client = new RztClient(ctx.platform.net);

    let fetchSeq = 0;
    let lastTrackId = '';
    let mountedHost: HTMLElement | null = null;

    const unmount = () => {
      if (mountedHost) {
        render(null, mountedHost);
        mountedHost.remove();
        mountedHost = null;
      }
    };

    // 1. Fetch RZT ratings whenever active track changes
    const stopFetchEffect = effect(() => {
      const track = currentTrack.value;
      if (!track || !track.title || !track.artist) {
        lastTrackId = '';
        fetchSeq++;
        resetRztState();
        return;
      }

      if (track.id === lastTrackId) return;
      lastTrackId = track.id;

      const seq = ++fetchSeq;
      rztStateSignal.value = {
        trackId: track.id,
        status: 'loading',
        ratings: null,
      };

      void client
        .fetchTrackRatings(track)
        .then((ratings) => {
          if (seq !== fetchSeq) return;
          if (
            !ratings ||
            (ratings.withReviews === null &&
              ratings.withoutReviews === null &&
              ratings.flomaster === null)
          ) {
            rztStateSignal.value = {
              trackId: track.id,
              status: 'empty',
              ratings: null,
            };
            return;
          }
          rztStateSignal.value = {
            trackId: track.id,
            status: 'loaded',
            ratings,
          };
        })
        .catch(() => {
          if (seq !== fetchSeq) return;
          rztStateSignal.value = {
            trackId: track.id,
            status: 'error',
            ratings: null,
          };
        });
    });

    // 2. Mount RztRatingsBar into fullscreen controls whenever fullscreen opens
    const stopFsEffect = effect(() => {
      const fsRoot = fullscreenRootSignal.value;
      if (!fsRoot || !document.contains(fsRoot)) {
        unmount();
        return;
      }

      const controlsRoot = fsRoot.querySelector<HTMLElement>(YM_SELECTORS.fullscreenControlsRoot);
      if (!controlsRoot) {
        unmount();
        return;
      }

      if (window.getComputedStyle(controlsRoot).position === 'static') {
        controlsRoot.style.position = 'relative';
      }

      if (!mountedHost || !controlsRoot.contains(mountedHost)) {
        unmount();
        const host = document.createElement('div');
        host.setAttribute(MOUNT_ATTR, 'true');
        host.style.display = 'contents';
        controlsRoot.appendChild(host);
        mountedHost = host;
        render(<RztRatingsBar />, host);
      }
    });

    return () => {
      fetchSeq++;
      stopFetchEffect();
      stopFsEffect();
      unmount();
      resetRztState();
      removeCss();
    };
  },
};
