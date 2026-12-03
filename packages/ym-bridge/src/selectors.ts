/**
 * Single source of truth for Yandex Music DOM selectors.
 * When Yandex Music updates its CSS Modules / markup, fix it here once.
 */
export const YM_SELECTORS = {
  rootContainers: ['#root', '#__next'] as const,
  layoutRoots:
    'div[class*="DefaultLayout_root"], div[class*="CommonLayout_root"], div[class*="App_root"], div[class*="Layout_root"]',
  navbarNavigationGroup: 'ol[class*="NavbarDesktop_navigationGroup"]',
  navbarDesktopRoot: '[class*="NavbarDesktop_root"]',
  settingsList:
    '[data-test-id="SETTINGS_LIST"], [class*="SettingsPage_list"], [class*="Settings_list"]',
  settingsFallbackLabels: [
    'Офлайн-режим',
    'Плавные переходы',
    'О приложении',
    'Внешний вид',
    'Оформление',
    'Язык',
    'Качество звука',
    'Уведомления',
    'Sound quality',
    'Appearance',
    'Language',
  ] as const,
  playerBar:
    '[class*="PlayerBarDesktopWithBackgroundProgressBar_player"], [class*="PlayerBarDesktop_root"], [class*="PlayerBar_root"], [class*="PlayerBar_player"], [class*="PlayerBarDesktop_player"]',
  playerBarExcludedAncestors:
    '[class*="FullscreenPlayerDesktop_root"], [class*="FullscreenPlayer_root"], [class*="VibePlayer_root"], [class*="FullscreenPlayer"], [class*="VibePlayer"]',
  playerLyricsButton:
    'button[data-test-id="LYRICS_BUTTON"], button[aria-label*="текстомузыку" i], button[aria-label*="текст песн" i], button[aria-label*="lyrics" i], [class*="lyricsButton"], [class*="LyricsButton"]',
  playerLyricsExcludedAncestors:
    '[class*="ContextMenu"], [class*="contextMenu"], [role="menu"], [class*="PinItem"], [class*="NavbarDesktop"]',
  playerPauseButton:
    '[class*="BaseSonataControlsDesktop_playButton"], [aria-label="Пауза"], [aria-label="Pause"]',
  releaseNotesButton: '[data-test-id="RELEASE_NOTES_BUTTON"]',
  fullscreenRoot: '[class*="FullscreenPlayerDesktop_root"]',
  fullscreenCloseButton: '[class*="FullscreenPlayerDesktop_closeButton"]',
  fullscreenContentRoot: '[class*="FullscreenPlayerDesktopContent_root"]',
  fullscreenContent: '[class*="FullscreenPlayerDesktopContent_fullscreenContent"]',
  fullscreenAdditionalContent: '[class*="FullscreenPlayerDesktopContent_additionalContent"]',
  fullscreenInfo: '[class*="FullscreenPlayerDesktopContent_info"]',
  fullscreenControlsRoot: '[class*="FullscreenPlayerDesktopControls_root"]',
  fullscreenSyncLyricsButton: '[class*="FullscreenPlayerDesktopControls_syncLyricsButton"]',
  fullscreenPlayQueueButton: '[class*="FullscreenPlayerDesktopControls_playQueueButton"]',
  fullscreenNativeSyncLyrics: '[class*="SyncLyrics_root"]',
  fullscreenOpenButton:
    'button[aria-label*="Плеер на весь экран"], button[class*="FullscreenPlayerDesktopButton_button"]',
  contextMenuRoot: '[role="menu"], [class*="ContextMenu_root"], [class*="VibeContextMenu_root"]',
  playerProbe:
    '[class*="player"], [class*="Player"], [class*="Bar_root"], [data-test-id="PLAY_BUTTON"]',
} as const;

/**
 * Finds the scrollable settings list container on Yandex Music's `/settings` page.
 * Prefers `[data-test-id="SETTINGS_LIST"]` and falls back to matching native section headings.
 */
export function findSettingsListContainer(): Element | null {
  const direct = document.querySelector(YM_SELECTORS.settingsList);
  if (direct) return direct;

  const candidates = document.querySelectorAll('div, span, p, h2, h3');
  let target: Element | null = null;
  for (const el of candidates) {
    if (el.children.length > 0) continue;
    if (el.closest('#bym-settings-root, [class*="NavbarDesktop"], .bym-popover')) continue;
    const text = el.textContent ?? '';
    if (YM_SELECTORS.settingsFallbackLabels.some((label) => text.includes(label))) {
      target = el;
      break;
    }
  }
  if (!target) return null;

  let itemNode: Element | null = target;
  while (
    itemNode?.parentElement &&
    itemNode.parentElement.tagName !== 'UL' &&
    itemNode.parentElement.children.length < 3
  ) {
    itemNode = itemNode.parentElement;
  }
  return itemNode?.parentElement ?? null;
}

function isContextMenuTrigger(el: Element): boolean {
  const label = (el.getAttribute('aria-label') ?? '').toLowerCase();
  return label.includes('контекст') || label.includes('context menu') || label.includes('меню');
}

/**
 * Finds the native lyrics toggle button in the bottom player bar,
 * excluding context menus, pinned items, navbar items, and fullscreen overlays.
 */
export function findPlayerLyricsButton(): HTMLButtonElement | null {
  const playerBars = document.querySelectorAll(YM_SELECTORS.playerBar);
  for (const bar of playerBars) {
    if (bar.closest(YM_SELECTORS.playerBarExcludedAncestors)) continue;
    const candidates = bar.querySelectorAll<HTMLButtonElement>(YM_SELECTORS.playerLyricsButton);
    for (const candidate of candidates) {
      if (
        !candidate.hasAttribute('data-bym-lyrics-overlay') &&
        !isContextMenuTrigger(candidate) &&
        !candidate.closest(YM_SELECTORS.playerLyricsExcludedAncestors) &&
        !candidate.closest('.bym-lyrics-popover')
      ) {
        return candidate;
      }
    }
  }

  const allCandidates = document.querySelectorAll<HTMLButtonElement>(
    YM_SELECTORS.playerLyricsButton,
  );
  for (const btn of allCandidates) {
    if (btn.hasAttribute('data-bym-lyrics-overlay')) continue;
    if (isContextMenuTrigger(btn)) continue;
    if (btn.closest(YM_SELECTORS.playerBarExcludedAncestors)) continue;
    if (btn.closest(YM_SELECTORS.playerLyricsExcludedAncestors)) continue;
    if (btn.closest('.bym-lyrics-popover')) continue;
    const rect = btn.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0 && rect.bottom > window.innerHeight - 140) {
      return btn;
    }
  }

  return null;
}
