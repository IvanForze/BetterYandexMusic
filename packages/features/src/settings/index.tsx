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

    const unmount = () => {
      if (mountedContainer) {
        render(null, mountedContainer);
        mountedContainer.remove();
        mountedContainer = null;
      }
    };

    const tryMount = (listContainer?: Element | null) => {
      if (!isSettingsRoute(window.location.pathname)) {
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

      const firstItem = targetList.querySelector('div, li');
      if (firstItem) {
        targetList.insertBefore(block, firstItem);
      } else {
        targetList.appendChild(block);
      }

      mountedContainer = block;
      render(<SettingsPanel store={ctx.settingsStore} platformKind={ctx.platformKind} />, block);
    };

    const stopRoute = ctx.dom.onRouteChange((pathname) => {
      if (!isSettingsRoute(pathname)) {
        unmount();
      } else {
        tryMount();
      }
    });

    const stopElement = ctx.dom.onElement(YM_SELECTORS.settingsList, (el) => {
      tryMount(el);
    });

    // Fallback check in case YM renders settings without `SETTINGS_LIST` test id
    const stopBodyFallback = ctx.dom.onElement('main', () => {
      if (isSettingsRoute(window.location.pathname)) {
        tryMount();
      }
    });

    return () => {
      stopRoute();
      stopElement();
      stopBodyFallback();
      unmount();
      removeCss();
    };
  },
};
