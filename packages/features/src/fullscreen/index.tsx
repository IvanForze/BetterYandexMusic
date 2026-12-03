import { injectStyle } from '@bym/ui';
import { YM_SELECTORS, currentTrack } from '@bym/ym-bridge';
import { effect } from '@preact/signals';
import { render } from 'preact';
import { geniusModeSignal } from '../genius/state.ts';
import { lyricsModeSignal, shouldUseCustomLyrics } from '../lyrics/state.ts';
import type { BymFeature } from '../registry.ts';
import { FullscreenLyricsView } from './FullscreenLyricsView.tsx';
import { patchTrackContextMenu } from './context-menu.ts';
import fullscreenCss from './fullscreen.css?inline';
import {
  fullscreenCustomLyricsVisibleSignal,
  fullscreenOpenSignal,
  fullscreenRootSignal,
  saveCustomLyricsVisible,
} from './state.ts';

const FULLSCREEN_STYLE_ID = 'bym-fullscreen-styles';
const CUSTOM_TOGGLE_CLASS = 'bym-custom-sync-lyrics-btn';
const CUSTOM_TOGGLE_FALLBACK_CLASS = 'bym-custom-sync-lyrics-btn--fallback';
const CUSTOM_ADDITIONAL_CLASS = 'bym-custom-additional-content';
const CUSTOM_MOUNT_ATTR = 'data-bym-fs-lyrics-mount';
const SPLIT_CLASS = 'ym-force-split';
const SVG_NS = 'http://www.w3.org/2000/svg';
const XLINK_NS = 'http://www.w3.org/1999/xlink';

const classCache: {
  syncLyricsButton: string | null | undefined;
  syncLyricsIcon: string | null | undefined;
  syncLyricsIconActive: string | null | undefined;
} = {
  syncLyricsButton: undefined,
  syncLyricsIcon: undefined,
  syncLyricsIconActive: undefined,
};

function findStylesheetClass(pattern: RegExp): string | null {
  try {
    for (const sheet of document.styleSheets) {
      let rules: CSSRuleList | undefined;
      try {
        rules = sheet.cssRules;
      } catch {
        continue;
      }
      if (!rules) continue;
      for (const rule of rules) {
        const selector = (rule as CSSStyleRule).selectorText;
        if (!selector) continue;
        const match = selector.match(pattern);
        if (match?.[0]) {
          return match[0];
        }
      }
    }
  } catch {
    // Ignore stylesheet inspection errors
  }
  return null;
}

function getNativeSyncLyricsButtonClass(nativeFsBtn: HTMLElement | null): string | null {
  if (nativeFsBtn) {
    for (const cls of nativeFsBtn.classList) {
      if (cls.includes('FullscreenPlayerDesktopControls_syncLyricsButton')) {
        classCache.syncLyricsButton = cls;
        return cls;
      }
    }
  }
  if (classCache.syncLyricsButton !== undefined) {
    return classCache.syncLyricsButton;
  }
  const discovered = findStylesheetClass(
    /FullscreenPlayerDesktopControls_syncLyricsButton__[a-zA-Z0-9_-]+/,
  );
  classCache.syncLyricsButton = discovered;
  return discovered;
}

function getNativeSyncLyricsIconClass(active: boolean): string | null {
  if (active) {
    if (classCache.syncLyricsIconActive === undefined) {
      classCache.syncLyricsIconActive = findStylesheetClass(
        /SyncLyricsButton_icon_active__[a-zA-Z0-9_-]+/,
      );
    }
    return classCache.syncLyricsIconActive;
  }
  if (classCache.syncLyricsIcon === undefined) {
    classCache.syncLyricsIcon = findStylesheetClass(/SyncLyricsButton_icon__[a-zA-Z0-9_-]+/);
  }
  return classCache.syncLyricsIcon;
}

function findCornerSiblingButton(controlsRoot: Element): HTMLElement | null {
  return (
    controlsRoot.querySelector<HTMLElement>(
      'button[class*="FullscreenPlayerDesktopControls_likeButton"], button[class*="FullscreenPlayerDesktopControls_menuButton"], button[class*="FullscreenPlayerDesktopControls_playQueueButton"]',
    ) ?? null
  );
}

function createFallbackLyricsSvg(): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('focusable', 'false');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', '28');
  svg.setAttribute('height', '28');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2.2');
  svg.setAttribute('stroke-linecap', 'round');

  const lines: ReadonlyArray<[number, number, number, number]> = [
    [4, 6, 20, 6],
    [4, 12, 16, 12],
    [4, 18, 12, 18],
  ];
  for (const [x1, y1, x2, y2] of lines) {
    const line = document.createElementNS(SVG_NS, 'line');
    line.setAttribute('x1', String(x1));
    line.setAttribute('y1', String(y1));
    line.setAttribute('x2', String(x2));
    line.setAttribute('y2', String(y2));
    svg.appendChild(line);
  }
  return svg;
}

function renderCustomToggleIcon(
  customToggle: HTMLButtonElement,
  controlsRoot: Element,
  nativeFsBtn: HTMLElement | null,
  visible: boolean,
): void {
  const baseButton = nativeFsBtn ?? findCornerSiblingButton(controlsRoot);
  const siblingSvg = baseButton?.querySelector('svg');
  const siblingUse = controlsRoot.querySelector('svg use');
  const rawHref =
    siblingUse?.getAttribute('href') ?? siblingUse?.getAttributeNS(XLINK_NS, 'href') ?? '';
  const spriteBase = rawHref.includes('#') ? rawHref.split('#')[0] : '';

  customToggle.replaceChildren();

  if (spriteBase) {
    const span = document.createElement('span');
    const siblingSpan = baseButton?.querySelector('span');
    if (siblingSpan) {
      span.className = siblingSpan.className;
    }

    const svg = document.createElementNS(SVG_NS, 'svg');
    const svgClasses: string[] = [];
    if (siblingSvg) {
      for (const cls of siblingSvg.classList) {
        const lower = cls.toLowerCase();
        if (!lower.includes('synclyricsbutton_icon') && !lower.includes('active')) {
          svgClasses.push(cls);
        }
      }
    }
    const iconStateClass = getNativeSyncLyricsIconClass(visible);
    if (iconStateClass) {
      svgClasses.push(iconStateClass);
    }
    if (svgClasses.length > 0) {
      svg.setAttribute('class', svgClasses.join(' '));
    } else {
      svg.setAttribute('width', '28');
      svg.setAttribute('height', '28');
    }
    svg.setAttribute('focusable', 'false');
    svg.setAttribute('aria-hidden', 'true');

    const use = document.createElementNS(SVG_NS, 'use');
    use.setAttribute('href', `${spriteBase}#syncLyrics_m`);
    use.setAttributeNS(XLINK_NS, 'xlink:href', `${spriteBase}#syncLyrics_m`);
    svg.appendChild(use);

    span.appendChild(svg);
    customToggle.appendChild(span);
    return;
  }

  customToggle.appendChild(createFallbackLyricsSvg());
}

function buildToggleButtonClasses(
  controlsRoot: Element,
  nativeFsBtn: HTMLElement | null,
  visible: boolean,
): string {
  const classes = [CUSTOM_TOGGLE_CLASS];
  const baseButton = nativeFsBtn ?? findCornerSiblingButton(controlsRoot);
  const syncLyricsClass = getNativeSyncLyricsButtonClass(nativeFsBtn);

  if (baseButton) {
    for (const cls of baseButton.classList) {
      const lower = cls.toLowerCase();
      if (
        cls !== CUSTOM_TOGGLE_CLASS &&
        cls !== CUSTOM_TOGGLE_FALLBACK_CLASS &&
        cls !== 'active' &&
        !lower.includes('disabled') &&
        !lower.includes('hidden') &&
        !lower.includes('playqueue') &&
        !lower.includes('menu') &&
        !lower.includes('like') &&
        !lower.includes('synclyrics') &&
        !lower.includes('playbutton') &&
        !lower.includes('shuffle') &&
        !lower.includes('repeat')
      ) {
        classes.push(cls);
      }
    }
  }

  if (syncLyricsClass) {
    classes.push(syncLyricsClass);
  } else {
    classes.push(CUSTOM_TOGGLE_FALLBACK_CLASS);
  }

  if (visible) {
    classes.push('active');
  }
  return classes.join(' ');
}

/**
 * Fullscreen player enhancement feature:
 * - Renders LRCLib synced/plain lyrics directly inside Yandex Music's native fullscreen player
 *   in split-screen layout (cover on the left, synced lyrics on the right)
 * - Injects a matching custom lyrics visibility toggle inside fullscreen controls (`ymCustomLyricsVisible`)
 * - Adds "Развернуть на весь экран" into track context menus
 * - Exposes `fullscreenOpenSignal` & `fullscreenRootSignal` for upcoming translation / RZT / Genius features
 */
export const fullscreenFeature: BymFeature = {
  id: 'fullscreen',
  name: 'Fullscreen Player',
  description:
    'Полноэкранный плеер со split-режимом, синхронизированными текстами LRCLib и пунктом в меню',
  init(ctx) {
    const removeCss = injectStyle(FULLSCREEN_STYLE_ID, fullscreenCss);

    let activeFsRoot: HTMLElement | null = null;
    let fsObserver: MutationObserver | null = null;
    let mountedLyricsHost: HTMLElement | null = null;
    let hiddenNativeBtn: HTMLElement | null = null;
    let hiddenNativeSyncLyrics: HTMLElement | null = null;
    let syncScheduled = false;

    const restoreHiddenNativeNodes = () => {
      if (hiddenNativeBtn) {
        hiddenNativeBtn.style.removeProperty('display');
        hiddenNativeBtn = null;
      }
      if (hiddenNativeSyncLyrics) {
        hiddenNativeSyncLyrics.style.removeProperty('display');
        hiddenNativeSyncLyrics = null;
      }
    };

    const unmountLyricsHost = () => {
      if (mountedLyricsHost) {
        render(null, mountedLyricsHost);
        mountedLyricsHost.remove();
        mountedLyricsHost = null;
      }
    };

    const removeSplitClasses = (root: Element) => {
      for (const el of root.querySelectorAll(`.${SPLIT_CLASS}`)) {
        el.classList.remove(SPLIT_CLASS);
      }
      const createdAdditional = root.querySelector<HTMLElement>(`.${CUSTOM_ADDITIONAL_CLASS}`);
      if (createdAdditional) {
        createdAdditional.remove();
      }
    };

    const cleanupCustomUi = (fsRoot: HTMLElement | null) => {
      unmountLyricsHost();
      restoreHiddenNativeNodes();
      if (!fsRoot) return;

      const customToggle = fsRoot.querySelector(`.${CUSTOM_TOGGLE_CLASS}`);
      if (customToggle) customToggle.remove();
      removeSplitClasses(fsRoot);
    };

    const detachFsObserver = () => {
      if (fsObserver) {
        fsObserver.disconnect();
        fsObserver = null;
      }
    };

    const syncFullscreen = () => {
      const fsRoot = document.querySelector<HTMLElement>(YM_SELECTORS.fullscreenRoot);

      if (!fsRoot) {
        if (activeFsRoot) {
          detachFsObserver();
          cleanupCustomUi(activeFsRoot);
          activeFsRoot = null;
        }
        fullscreenOpenSignal.value = false;
        fullscreenRootSignal.value = null;
        return;
      }

      if (activeFsRoot !== fsRoot) {
        detachFsObserver();
        cleanupCustomUi(activeFsRoot);
        activeFsRoot = fsRoot;
        fullscreenOpenSignal.value = true;
        fullscreenRootSignal.value = fsRoot;

        fsObserver = new MutationObserver((mutations) => {
          const isInternalOnly = mutations.every((m) => {
            const target = m.target instanceof Element ? m.target : m.target.parentElement;
            return Boolean(
              target?.closest(
                `[${CUSTOM_MOUNT_ATTR}="true"], .${CUSTOM_TOGGLE_CLASS}, .ym-fullscreen-lyrics-container, [data-bym-translate-controls-mount="true"], [data-bym-rzt-mount="true"], [data-bym-genius-panel-mount="true"], .ym-fullscreen-genius-btn, .ym-native-lyrics-translation`,
              ),
            );
          });
          if (isInternalOnly) return;
          scheduleSync();
        });
        fsObserver.observe(fsRoot, {
          childList: true,
          subtree: true,
          attributes: true,
          attributeFilter: ['class', 'aria-pressed'],
        });
      }

      const contentRoot = fsRoot.querySelector<HTMLElement>(YM_SELECTORS.fullscreenContentRoot);
      const fullscreenContent = contentRoot?.querySelector<HTMLElement>(
        YM_SELECTORS.fullscreenContent,
      );
      if (!contentRoot || !fullscreenContent) return;

      const controlsRoot = fsRoot.querySelector<HTMLElement>(YM_SELECTORS.fullscreenControlsRoot);
      const infoContainer = contentRoot.querySelector<HTMLElement>(YM_SELECTORS.fullscreenInfo);
      const nativeFsBtn = controlsRoot
        ? controlsRoot.querySelector<HTMLElement>(
            `${YM_SELECTORS.fullscreenSyncLyricsButton}:not(.${CUSTOM_TOGGLE_CLASS})`,
          )
        : null;
      const nativeSyncLyrics = contentRoot.querySelector<HTMLElement>(
        YM_SELECTORS.fullscreenNativeSyncLyrics,
      );

      const mode = lyricsModeSignal.value;
      const track = currentTrack.value;
      const isGenius = geniusModeSignal.value;
      const baseShouldUse = shouldUseCustomLyrics(mode, track);
      const hasNativeSyncedDom = Boolean(nativeSyncLyrics);
      const useCustom = isGenius || (baseShouldUse && (mode === 'always' || !hasNativeSyncedDom));

      if (!useCustom) {
        cleanupCustomUi(fsRoot);
        return;
      }

      const isVisible = isGenius || fullscreenCustomLyricsVisibleSignal.value;

      // 1. Inject or update custom sync lyrics toggle button in fullscreen controls
      if (controlsRoot) {
        if (window.getComputedStyle(controlsRoot).position === 'static') {
          controlsRoot.style.position = 'relative';
        }

        let customToggle = controlsRoot.querySelector<HTMLButtonElement>(`.${CUSTOM_TOGGLE_CLASS}`);
        if (!customToggle) {
          customToggle = document.createElement('button');
          customToggle.type = 'button';
          customToggle.setAttribute('aria-label', 'Текст песни (LRCLib)');
          customToggle.title = 'Текст песни (LRCLib)';

          customToggle.addEventListener('click', (event) => {
            event.stopPropagation();
            const nextVisible = !fullscreenCustomLyricsVisibleSignal.value;
            saveCustomLyricsVisible(nextVisible);

            if (lyricsModeSignal.value === 'always' && nativeFsBtn) {
              const isNativePressed =
                nativeFsBtn.getAttribute('aria-pressed') === 'true' ||
                nativeFsBtn.classList.contains('active');
              if (isNativePressed !== nextVisible) {
                nativeFsBtn.click();
              }
            }
          });

          if (nativeFsBtn?.parentNode) {
            nativeFsBtn.parentNode.insertBefore(customToggle, nativeFsBtn);
          } else {
            controlsRoot.appendChild(customToggle);
          }
        }

        const nextClassName = buildToggleButtonClasses(controlsRoot, nativeFsBtn, isVisible);
        if (customToggle.className !== nextClassName) {
          customToggle.className = nextClassName;
        }
        const nextPressed = isVisible ? 'true' : 'false';
        const pressedChanged = customToggle.getAttribute('aria-pressed') !== nextPressed;
        if (pressedChanged || customToggle.childElementCount === 0) {
          customToggle.setAttribute('aria-pressed', nextPressed);
          renderCustomToggleIcon(customToggle, controlsRoot, nativeFsBtn, isVisible);
        }

        if (nativeFsBtn) {
          if (hiddenNativeBtn && hiddenNativeBtn !== nativeFsBtn) {
            hiddenNativeBtn.style.removeProperty('display');
          }
          nativeFsBtn.style.setProperty('display', 'none', 'important');
          hiddenNativeBtn = nativeFsBtn;
        }
      }

      // 2. Toggle split-screen layout & custom lyrics Preact mount
      let additionalContent = contentRoot.querySelector<HTMLElement>(
        YM_SELECTORS.fullscreenAdditionalContent,
      );

      if (!isVisible) {
        contentRoot.classList.remove(SPLIT_CLASS);
        fullscreenContent.classList.remove(SPLIT_CLASS);
        infoContainer?.classList.remove(SPLIT_CLASS);
        if (additionalContent) {
          additionalContent.classList.remove(SPLIT_CLASS);
          if (additionalContent.classList.contains(CUSTOM_ADDITIONAL_CLASS)) {
            additionalContent.style.display = 'none';
          }
        }
        unmountLyricsHost();
        if (hiddenNativeSyncLyrics) {
          hiddenNativeSyncLyrics.style.removeProperty('display');
          hiddenNativeSyncLyrics = null;
        }
        return;
      }

      if (!additionalContent) {
        additionalContent = document.createElement('div');
        additionalContent.className = `FullscreenPlayerDesktopContent_additionalContent__bym ${CUSTOM_ADDITIONAL_CLASS}`;
        contentRoot.appendChild(additionalContent);
      } else if (additionalContent.classList.contains(CUSTOM_ADDITIONAL_CLASS)) {
        additionalContent.style.display = '';
      }

      contentRoot.classList.add(SPLIT_CLASS);
      fullscreenContent.classList.add(SPLIT_CLASS);
      additionalContent.classList.add(SPLIT_CLASS);
      infoContainer?.classList.add(SPLIT_CLASS);

      // Hide native lyrics container in `always` or Genius mode so it does not overlap ours
      if ((mode === 'always' || isGenius) && nativeSyncLyrics) {
        if (hiddenNativeSyncLyrics && hiddenNativeSyncLyrics !== nativeSyncLyrics) {
          hiddenNativeSyncLyrics.style.removeProperty('display');
        }
        nativeSyncLyrics.style.setProperty('display', 'none', 'important');
        hiddenNativeSyncLyrics = nativeSyncLyrics;
      } else if (hiddenNativeSyncLyrics) {
        hiddenNativeSyncLyrics.style.removeProperty('display');
        hiddenNativeSyncLyrics = null;
      }

      if (!mountedLyricsHost || !additionalContent.contains(mountedLyricsHost)) {
        unmountLyricsHost();
        const host = document.createElement('div');
        host.setAttribute(CUSTOM_MOUNT_ATTR, 'true');
        host.style.display = 'contents';
        additionalContent.appendChild(host);
        mountedLyricsHost = host;
        render(<FullscreenLyricsView />, host);
      }
    };

    const scheduleSync = () => {
      if (syncScheduled) return;
      syncScheduled = true;
      requestAnimationFrame(() => {
        syncScheduled = false;
        syncFullscreen();
      });
    };

    // React to fullscreen appearing/disappearing in DOM
    const stopFsDom = ctx.dom.onElement(YM_SELECTORS.fullscreenRoot, () => {
      scheduleSync();
    });

    // React when track, mode, Genius mode, or custom lyrics visibility changes
    const stopStateEffect = effect(() => {
      void lyricsModeSignal.value;
      void currentTrack.value;
      void fullscreenCustomLyricsVisibleSignal.value;
      void geniusModeSignal.value;
      scheduleSync();
    });

    // Also watch for fullscreen close (DOM removal) via lightweight document observer on body children
    const stopBodyCloseWatch = new MutationObserver(() => {
      if (activeFsRoot && !document.contains(activeFsRoot)) {
        scheduleSync();
      }
    });
    stopBodyCloseWatch.observe(document.body, { childList: true, subtree: true });

    // Inject "Развернуть на весь экран" into track context menus
    const stopContextMenu = ctx.dom.onElement(YM_SELECTORS.contextMenuRoot, (menu) => {
      window.setTimeout(() => {
        if (menu.isConnected) {
          patchTrackContextMenu(menu);
        }
      }, 50);
    });

    scheduleSync();

    return () => {
      stopFsDom();
      stopStateEffect();
      stopBodyCloseWatch.disconnect();
      stopContextMenu();
      detachFsObserver();
      cleanupCustomUi(activeFsRoot);
      activeFsRoot = null;
      fullscreenOpenSignal.value = false;
      fullscreenRootSignal.value = null;
      removeCss();
    };
  },
};
