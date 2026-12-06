import type { PlatformBridge } from '@bym/platform';
import { injectStyle, mountPreact } from '@bym/ui';
import { YM_SELECTORS } from '@bym/ym-bridge';
import { effect } from '@preact/signals';
import { render } from 'preact';
import type { BymFeature } from '../registry.ts';
import { fetchLandingFeedData, resetFeedFetchCache } from './feed-api.ts';
import {
  bumpVibeSyncTick,
  isTargetVibePage,
  resetVibeTransientState,
  vibeDesignModeSignal,
  vibePopoverAnchorSignal,
} from './state.ts';
import { VIBE_STYLES } from './styles/index.ts';
import type { VibeDesignMode } from './types.ts';
import { VibeContextMenu, VibeToast } from './ui/VibeContextMenu.tsx';
import { VibeLandingFeed } from './ui/VibeLandingFeed.tsx';
import { VibePopover } from './ui/VibePopover.tsx';
import { VibeDesignModeSetting } from './ui/VibeSettingsControl.tsx';
import { installWheelNetworkInterceptor } from './wheel.ts';

const STYLE_ID = 'bym-vibe-styles';
const SETTINGS_BTN_ID = 'ym-vibe-settings-btn';
const FEED_CONTAINER_ID = 'ym-vibe-live-landing-feed';
const OVERLAYS_ROOT_ID = 'bym-vibe-overlays-root';

function VibeOverlays({ platform }: { platform: PlatformBridge }) {
  return (
    <>
      <VibePopover />
      <VibeContextMenu platform={platform} />
      <VibeToast />
    </>
  );
}

function isInternalVibeNode(node: Node | null): boolean {
  const el = node instanceof Element ? node : node?.parentElement;
  if (!el) return false;
  return Boolean(
    el.closest(
      `#${SETTINGS_BTN_ID}, #${FEED_CONTAINER_ID}, #${OVERLAYS_ROOT_ID}, #ym-vibe-popover, .ym-native-album-menu, .ym-native-album-submenu, .ym-menu-toast`,
    ),
  );
}

function updateNavbarTransparency(transparent: boolean): void {
  try {
    const targets = document.querySelectorAll<HTMLElement>(
      YM_SELECTORS.vibeNavbarTransparentTargets,
    );
    for (const el of targets) {
      if (transparent) {
        el.style.setProperty('background', 'transparent', 'important');
        el.style.setProperty('background-color', 'transparent', 'important');
        el.style.setProperty('border-right', 'none', 'important');
        el.style.setProperty('box-shadow', 'none', 'important');
      } else {
        el.style.removeProperty('background');
        el.style.removeProperty('background-color');
        el.style.removeProperty('border-right');
        el.style.removeProperty('box-shadow');
      }
    }
  } catch {
    // Ignore DOM access errors
  }
}

function updateAsideWidth(): void {
  const aside = document.querySelector<HTMLElement>('aside');
  if (!aside) return;

  const child =
    aside.querySelector<HTMLElement>('[class*="NavbarDesktop_root"]') ??
    (aside.firstElementChild as HTMLElement | null);
  const asideRect = aside.getBoundingClientRect();
  const childRect = child ? child.getBoundingClientRect() : asideRect;

  let width = asideRect.width;
  if (childRect.width > 0 && childRect.width < asideRect.width) {
    width = childRect.width;
  }

  if (width > 0) {
    const rounded = Math.round(width);
    document.documentElement.style.setProperty('--ym-aside-width', `${rounded}px`);
    document.documentElement.classList.toggle('ym-navbar-collapsed', rounded < 100);
  }
}

/**
 * Vibe Enhancer (Моя волна):
 * - 4 homepage layout modes (`default`, `no_wheel`, `vibe_with_landing`, `classic`)
 * - Full-screen wave visualizer under a transparent navbar
 * - "Настройка волны" quick popover with `/wheel/new` interception & category filtering
 * - Hybrid live landing feed under Vibe ("Для вас" & "Тренды" tabs with all 10 native sections)
 * - Native-style context menus for albums, playlists, artists, and tracks (with download & playlist submenus)
 */
export const vibeFeature: BymFeature = {
  id: 'vibe',
  name: 'Моя волна / Vibe Enhancer',
  description:
    'Режимы главной страницы «Моя волна», поповер настройки волны и живая лента рекомендаций с трендами',
  init(ctx) {
    const removeStyle = injectStyle(STYLE_ID, VIBE_STYLES);
    const uninstallWheelInterceptor = installWheelNetworkInterceptor();

    const unmountSettings = ctx.registerSettingsItem({
      id: 'vibe-design-mode',
      groupId: 'general',
      order: 20,
      title: 'Интерфейс Главной («Моя волна»)',
      description:
        'Внешний вид страницы Моей волны: скрыть вертикальное колесо жанров, объединить с лентой рекомендаций или оставить по умолчанию',
      render: () => <VibeDesignModeSetting />,
    });

    const unmountOverlays = mountPreact(OVERLAYS_ROOT_ID, <VibeOverlays platform={ctx.platform} />);

    let feedHostEl: HTMLElement | null = null;
    let lastFeedHref = '';
    let asideResizeObserver: ResizeObserver | null = null;
    let lastObservedAside: Element | null = null;
    let lastObservedChild: Element | null = null;
    let collapseRafId = 0;
    let syncRafId = 0;

    const trackAsideWidth = () => {
      const aside = document.querySelector<HTMLElement>('aside');
      if (!aside) return;
      updateAsideWidth();

      if (typeof ResizeObserver !== 'undefined') {
        if (!asideResizeObserver) {
          asideResizeObserver = new ResizeObserver(() => updateAsideWidth());
        }
        const child =
          aside.querySelector('[class*="NavbarDesktop_root"]') ?? aside.firstElementChild;
        if (lastObservedAside !== aside) {
          if (lastObservedAside) {
            try {
              asideResizeObserver.unobserve(lastObservedAside);
            } catch {
              // Ignore
            }
          }
          asideResizeObserver.observe(aside);
          lastObservedAside = aside;
        }
        if (child && lastObservedChild !== child) {
          if (lastObservedChild) {
            try {
              asideResizeObserver.unobserve(lastObservedChild);
            } catch {
              // Ignore
            }
          }
          asideResizeObserver.observe(child);
          lastObservedChild = child;
        }
      }
    };

    const removeVibeSettingsButton = () => {
      const existing = document.getElementById(SETTINGS_BTN_ID);
      if (existing) existing.remove();
      vibePopoverAnchorSignal.value = null;
    };

    const ensureVibeSettingsButton = (mode: VibeDesignMode, isTarget: boolean) => {
      if (mode !== 'no_wheel' && mode !== 'vibe_with_landing') {
        removeVibeSettingsButton();
        return;
      }

      const isVibePage = isTarget || Boolean(document.querySelector(YM_SELECTORS.vibeRoot));
      if (!isVibePage) {
        removeVibeSettingsButton();
        return;
      }

      const contextContainer = document.querySelector<HTMLElement>(YM_SELECTORS.vibeContext);
      const vibeMeta = document.querySelector<HTMLElement>(YM_SELECTORS.vibeMeta);
      if (!contextContainer && !vibeMeta) return;

      let btn = document.getElementById(SETTINGS_BTN_ID) as HTMLButtonElement | null;
      if (!btn) {
        btn = document.createElement('button');
        btn.id = SETTINGS_BTN_ID;
        btn.className = 'ym-vibe-settings-trigger-btn';
        btn.type = 'button';
        btn.setAttribute('aria-label', 'Настройка волны');
        btn.setAttribute('aria-haspopup', 'true');
        btn.textContent = 'Настройка волны';

        const triggerBtn = btn;
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          vibePopoverAnchorSignal.value =
            vibePopoverAnchorSignal.value === triggerBtn ? null : triggerBtn;
        });
      }

      if (contextContainer?.parentElement) {
        if (btn.previousElementSibling !== contextContainer) {
          contextContainer.insertAdjacentElement('afterend', btn);
        }
      } else if (vibeMeta) {
        if (vibeMeta.firstElementChild !== btn) {
          vibeMeta.insertBefore(btn, vibeMeta.firstChild);
        }
      }
    };

    const removeLandingFeed = () => {
      if (feedHostEl) {
        render(null, feedHostEl);
        feedHostEl.remove();
        feedHostEl = null;
      }
      const stray = document.getElementById(FEED_CONTAINER_ID);
      if (stray) stray.remove();
    };

    const ensureLandingFeed = () => {
      const widgetContainer = document.querySelector<HTMLElement>(YM_SELECTORS.vibeWidgetContainer);
      if (!widgetContainer) return;

      const vibeRoot = document.querySelector(YM_SELECTORS.vibeRoot);
      let host = document.getElementById(FEED_CONTAINER_ID);
      if (!host) {
        host = document.createElement('div');
        host.id = FEED_CONTAINER_ID;
        if (vibeRoot?.nextElementSibling && vibeRoot.parentElement === widgetContainer) {
          widgetContainer.insertBefore(host, vibeRoot.nextElementSibling);
        } else {
          widgetContainer.appendChild(host);
        }
      }

      if (feedHostEl !== host) {
        if (feedHostEl) render(null, feedHostEl);
        feedHostEl = host;
        render(<VibeLandingFeed platform={ctx.platform} />, feedHostEl);
      }

      if (window.location.href !== lastFeedHref) {
        lastFeedHref = window.location.href;
        void fetchLandingFeedData();
      } else {
        void fetchLandingFeedData();
      }
    };

    const applyVibeState = () => {
      const mode = vibeDesignModeSignal.value;
      const isTarget = isTargetVibePage();
      const isNoWheel = isTarget && mode === 'no_wheel';
      const isWithLanding = isTarget && mode === 'vibe_with_landing';

      document.documentElement.classList.toggle('ym-vibe-no-wheel', isNoWheel);
      document.documentElement.classList.toggle('ym-vibe-with-landing', isWithLanding);
      if (document.body) {
        document.body.classList.toggle('ym-vibe-no-wheel', isNoWheel);
        document.body.classList.toggle('ym-vibe-with-landing', isWithLanding);
      }

      updateNavbarTransparency(isNoWheel || isWithLanding);
      trackAsideWidth();
      ensureVibeSettingsButton(mode, isTarget);

      if (isWithLanding) {
        ensureLandingFeed();
      } else {
        removeLandingFeed();
      }
    };

    const scheduleSync = () => {
      if (syncRafId) return;
      syncRafId = window.requestAnimationFrame(() => {
        syncRafId = 0;
        applyVibeState();
      });
    };

    const stopModeEffect = effect(() => {
      void vibeDesignModeSignal.value;
      applyVibeState();
    });

    const unsubRoute = ctx.dom.onRouteChange(() => {
      resetVibeTransientState();
      scheduleSync();
    });

    // Track sidebar collapse animation smoothly via RAF on aside clicks/transitions
    const onAsideInteraction = (e: Event) => {
      const target = e.target as Element | null;
      if (!target?.closest('aside')) return;
      if (collapseRafId) window.cancelAnimationFrame(collapseRafId);
      const start = performance.now();
      const step = () => {
        updateAsideWidth();
        if (performance.now() - start < 380) {
          collapseRafId = window.requestAnimationFrame(step);
        } else {
          collapseRafId = 0;
        }
      };
      collapseRafId = window.requestAnimationFrame(step);
    };

    const onMediaEvent = () => bumpVibeSyncTick();
    const onWindowMessage = (e: MessageEvent) => {
      const data = e.data as { type?: string } | null;
      if (data?.type === 'YM_SYNC_STATE_CHANGED') {
        bumpVibeSyncTick();
      }
    };

    document.addEventListener('click', onAsideInteraction, true);
    document.addEventListener('transitionend', onAsideInteraction, true);
    document.addEventListener('play', onMediaEvent, true);
    document.addEventListener('pause', onMediaEvent, true);
    window.addEventListener('message', onWindowMessage);

    const observer = new MutationObserver((records) => {
      const hasExternal = records.some((r) => !isInternalVibeNode(r.target));
      if (!hasExternal) return;
      scheduleSync();
    });
    observer.observe(document.body || document.documentElement, {
      childList: true,
      subtree: true,
    });

    const timers = [
      window.setTimeout(applyVibeState, 300),
      window.setTimeout(applyVibeState, 1200),
      window.setTimeout(applyVibeState, 2500),
    ];

    applyVibeState();

    return () => {
      for (const t of timers) {
        window.clearTimeout(t);
      }
      if (syncRafId) window.cancelAnimationFrame(syncRafId);
      if (collapseRafId) window.cancelAnimationFrame(collapseRafId);
      observer.disconnect();
      asideResizeObserver?.disconnect();
      document.removeEventListener('click', onAsideInteraction, true);
      document.removeEventListener('transitionend', onAsideInteraction, true);
      document.removeEventListener('play', onMediaEvent, true);
      document.removeEventListener('pause', onMediaEvent, true);
      window.removeEventListener('message', onWindowMessage);

      unsubRoute();
      stopModeEffect();
      removeLandingFeed();
      removeVibeSettingsButton();
      unmountOverlays();
      unmountSettings();
      uninstallWheelInterceptor();
      resetVibeTransientState();
      resetFeedFetchCache();
      updateNavbarTransparency(false);
      document.documentElement.classList.remove(
        'ym-vibe-no-wheel',
        'ym-vibe-with-landing',
        'ym-navbar-collapsed',
      );
      document.documentElement.style.removeProperty('--ym-aside-width');
      if (document.body) {
        document.body.classList.remove('ym-vibe-no-wheel', 'ym-vibe-with-landing');
      }
      removeStyle();
    };
  },
};
