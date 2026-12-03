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
  settingsList: '[data-test-id="SETTINGS_LIST"]',
  settingsFallbackLabels: [
    'Офлайн-режим',
    'Плавные переходы',
    'О приложении',
    'Внешний вид',
    'Язык',
    'Качество звука',
  ] as const,
  playerBar:
    '[class*="PlayerBarDesktopWithBackgroundProgressBar_player"], [class*="PlayerBarDesktop_root"], [class*="PlayerBar_root"], [class*="PlayerBar_player"], [class*="PlayerBarDesktop_player"]',
  playerBarExcludedAncestors:
    '[class*="FullscreenPlayerDesktop_root"], [class*="FullscreenPlayer_root"], [class*="VibePlayer_root"], [class*="FullscreenPlayer"], [class*="VibePlayer"]',
  playerLyricsButton:
    'button[aria-label*="текстомузыку"], button[aria-label*="Lyrics"], [class*="lyricsButton"], [class*="LyricsButton"]',
  playerPauseButton:
    '[class*="BaseSonataControlsDesktop_playButton"], [aria-label="Пауза"], [aria-label="Pause"]',
  releaseNotesButton: '[data-test-id="RELEASE_NOTES_BUTTON"]',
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
