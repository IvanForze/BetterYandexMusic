import { SETTINGS_STYLES, injectStyle } from '@bym/ui';
import { YM_SELECTORS, findSettingsListContainer } from '@bym/ym-bridge';
import { render } from 'preact';
import type { BymFeature } from '../registry.ts';
import { SettingsPanel } from './SettingsPanel.tsx';

const SETTINGS_ROOT_ID = 'bym-settings-root';
const SETTINGS_STYLE_ID = 'bym-settings-styles';

function isSettingsRoute(pathname: string): boolean {
  return pathname.includes('/settings');
}

/**
 * Mounts the modular BetterYandexMusic settings block into Yandex Music's native `/settings` page.
 * Individual features register their own items via `ctx.registerSettingsItem(...)` without
 * modifying this module.
 */
export const settingsFeature: BymFeature = {
  id: 'settings',
  name: 'Settings Registry',
  description: 'Модульный блок настроек BetterYandexMusic внутри страницы /settings',
  init(ctx) {
    const removeCss = injectStyle(SETTINGS_STYLE_ID, SETTINGS_STYLES);
    let mountedContainer: HTMLDivElement | null = null;
    let routeObserver: MutationObserver | null = null;
    let mountScheduled = false;

    const stopRouteObserver = () => {
      if (routeObserver) {
        routeObserver.disconnect();
        routeObserver = null;
      }
    };

    const unmount = () => {
      if (mountedContainer) {
        render(null, mountedContainer);
        mountedContainer.remove();
        mountedContainer = null;
      }
    };

    const tryMount = (listContainer?: Element | null) => {
      if (!isSettingsRoute(window.location.pathname)) {
        stopRouteObserver();
        unmount();
        return;
      }

      if (mountedContainer && document.contains(mountedContainer)) {
        return;
      }

      const targetList = listContainer ?? findSettingsListContainer();
      if (!targetList) return;

      const existing = document.getElementById(SETTINGS_ROOT_ID);
      if (existing) {
        render(null, existing);
        existing.remove();
      }

      const block = document.createElement('div');
      block.id = SETTINGS_ROOT_ID;
      block.style.width = '100%';

      const firstChild = targetList.firstElementChild;
      if (firstChild) {
        targetList.insertBefore(block, firstChild);
      } else {
        targetList.appendChild(block);
      }

      mountedContainer = block;
      render(<SettingsPanel store={ctx.settingsStore} platformKind={ctx.platformKind} />, block);
    };

    const scheduleMount = () => {
      if (mountScheduled) return;
      mountScheduled = true;
      const run = () => {
        mountScheduled = false;
        tryMount();
      };
      if (typeof requestAnimationFrame === 'function') {
        requestAnimationFrame(run);
      } else {
        queueMicrotask(run);
      }
    };

    const ensureRouteObserver = () => {
      if (routeObserver || !isSettingsRoute(window.location.pathname)) return;
      const root = document.body;
      if (!root) return;

      routeObserver = new MutationObserver((mutations) => {
        if (!isSettingsRoute(window.location.pathname)) {
          stopRouteObserver();
          unmount();
          return;
        }
        if (mountedContainer && document.contains(mountedContainer)) return;

        const isInternalOnly = mutations.every((m) => {
          const target = m.target instanceof Element ? m.target : m.target.parentElement;
          return Boolean(target?.closest(`#${SETTINGS_ROOT_ID}`));
        });
        if (isInternalOnly) return;
        scheduleMount();
      });
      routeObserver.observe(root, { childList: true, subtree: true });
    };

    const stopRoute = ctx.dom.onRouteChange((pathname) => {
      if (!isSettingsRoute(pathname)) {
        stopRouteObserver();
        unmount();
      } else {
        ensureRouteObserver();
        scheduleMount();
      }
    });

    const stopElement = ctx.dom.onElement(YM_SELECTORS.settingsList, (el) => {
      tryMount(el);
    });

    return () => {
      stopRoute();
      stopElement();
      stopRouteObserver();
      unmount();
      removeCss();
    };
  },
};
