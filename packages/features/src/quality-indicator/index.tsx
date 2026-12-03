import { injectStyle } from '@bym/ui';
import { YM_SELECTORS, findPlayerLyricsButton } from '@bym/ym-bridge';
import { render } from 'preact';
import type { BymFeature } from '../registry.ts';
import { QualityBadge } from './QualityBadge.tsx';
import qualityCss from './quality-indicator.css?inline';

const HOST_ID = 'bym-quality-indicator-host';
const STYLE_ID = 'bym-quality-indicator-styles';

/**
 * Displays a compact Lossless / HQ / Standard codec badge inside Yandex Music's
 * bottom player bar with a detailed hover tooltip.
 */
export const qualityIndicatorFeature: BymFeature = {
  id: 'quality-indicator',
  name: 'Индикатор качества',
  description: 'Бейдж FLAC / HQ / битрейта в нижней панели плеера',
  init(ctx) {
    const removeCss = injectStyle(STYLE_ID, qualityCss);
    let mountedHost: HTMLSpanElement | null = null;

    const unmount = () => {
      if (mountedHost) {
        render(null, mountedHost);
        mountedHost.remove();
        mountedHost = null;
      }
    };

    const tryMount = () => {
      const lyricsBtn = findPlayerLyricsButton();
      const parent = lyricsBtn?.parentNode;
      if (!lyricsBtn || !parent) return;

      if (
        mountedHost &&
        document.contains(mountedHost) &&
        mountedHost.parentNode === parent &&
        mountedHost.nextSibling === lyricsBtn &&
        !mountedHost.closest(YM_SELECTORS.playerBarExcludedAncestors)
      ) {
        return;
      }

      unmount();

      const existing = document.getElementById(HOST_ID);
      if (existing) {
        render(null, existing);
        existing.remove();
      }

      const host = document.createElement('span');
      host.id = HOST_ID;
      parent.insertBefore(host, lyricsBtn);
      mountedHost = host;
      render(<QualityBadge />, host);
    };

    const stopPlayerWatch = ctx.dom.onElement(YM_SELECTORS.playerBar, tryMount);
    const stopLyricsBtnWatch = ctx.dom.onElement(YM_SELECTORS.playerLyricsButton, tryMount);
    const stopRouteWatch = ctx.dom.onRouteChange(() => {
      window.setTimeout(tryMount, 50);
    });
    tryMount();

    return () => {
      stopPlayerWatch();
      stopLyricsBtnWatch();
      stopRouteWatch();
      unmount();
      removeCss();
    };
  },
};
