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
  contextMenuContainer: '[class*="ContextMenu_menu"], [class*="ContextMenu_list"]',
  contextMenuTrigger:
    'button[aria-label*="меню"], button[aria-label*="Меню"], button[aria-label*="More"], button[aria-label*="more"], button[aria-label*="Дополнительно"], button[aria-label*="дополнительно"], button[aria-label*="Ещё"], button[aria-label*="ещё"], button[aria-label*="еще"], button[aria-haspopup="menu"], [class*="contextMenuButton"], [class*="ContextMenuButton"], [class*="contextMenuWrapper"] button, [class*="ContextMenuWrapper"] button',
  playerBarExcludedCoverAncestors:
    '[class*="FullscreenPlayer"], [class*="VibePlayer"], [class*="coverContainer"], [class*="Cover_root"], [class*="VibeCover"]',
  trackRow: '[class*="CommonTrack_root"], [class*="HorizontalCardContainer_root"]',
  trackRowFallback:
    '[class*="CommonTrack_root"], [class*="HorizontalCardContainer_root"], [data-entity-id], [class*="Track_root"], [class*="TrackItem_root"], [class*="TrackRow_root"], [class*="track_root"], [data-test-id="TRACK_ROW"]',
  trackRowControls: '[class*="CommonControlsBar_controls"], [class*="CommonControlsBar_root"]',
  trackRowLikeButton:
    'button[aria-label*="равится"], button[aria-label*="Like"], button[aria-label*="like"], button[title*="равится"], button[title*="Like"]',
  trackRowLikeWrapper:
    '[class*="likeWrapper"], [class*="LikeWrapper"], [class*="likeControl"], [class*="LikeControl"], [class*="likeButton"], [class*="LikeButton"], [class*="Like_root"], [class*="like_root"]',
  trackRowContextMenuWrapper: '[class*="contextMenuWrapper"], [class*="ContextMenuWrapper"]',
  trackRowTitle:
    '[class*="Meta_title"], [class*="titleContainer"] [class*="title"], [class*="CommonTrack_title"]',
  trackRowArtistLinks:
    '[class*="Meta_artist"] a, [class*="artistsContainer"] a, a[href*="/artist/"]',
  trackRowArtistContainer: '[class*="Meta_artist"], [class*="artistsContainer"]',
  trackRowCoverImg: 'img[class*="cover"], img[class*="Cover"], [class*="coverContainer"] img',
  entityHeader:
    '[data-test-id="ENTITY_HEADER"], [class*="CommonAlbumPage"] [class*="PageHeaderBase_root"], [class*="CommonPlaylistPage"] [class*="PageHeaderBase_root"], [class*="PageHeaderBase_root"], [class*="PlaylistPageHeader_header"], [class*="AlbumPageHeader_header"], [class*="PageHeaderAlbum_header"], [class*="PageHeaderPlaylist_header"], [class*="BlockHeader_root"], [class*="PlaylistPage_header"], [class*="AlbumPage_header"], [class*="PageHeader_root"], [class*="CommonHeader_root"], [class*="CommonPageHeader_root"]',
  entityHeaderTitleLink:
    'a[href*="/playlists/"], a[href*="/album/"], a[href*="/users/"], [class*="BlockHeader_title"] a, [class*="titleContainer"] a',
  entityHeaderTitle:
    '[data-test-id="ENTITY_TITLE"], [class*="PageHeaderTitle_title"], [class*="PageHeaderTitle_heading"], h1, h2, [class*="heading"], [class*="title"]',
  entityHeaderName:
    '[data-test-id="ENTITY_NAME"], [class*="PageHeaderBase_entityName"], [class*="entityName"]',
  entityHeaderPlayButton:
    '[data-test-id="PLAY_BUTTON"], button[class*="playControl"], button[aria-label*="Воспроизведение"], button[aria-label*="Слушать"], button[aria-label*="Play"]',
  entityHeaderControls:
    '[data-test-id="BASE_PAGE_HEADER_CONTROLS"] [class*="mainControls"], [class*="PageHeaderPlaylist_mainControls"], [class*="PageHeaderAlbum_mainControls"], [class*="AlbumPageHeader_mainControls"], [class*="PlaylistPageHeader_mainControls"], [class*="mainControls"], [class*="PageHeaderPlaylist_controls__"], [class*="PageHeaderAlbum_controls__"], [class*="CommonPageHeader_controls__"], [data-test-id="BASE_PAGE_HEADER_CONTROLS"], [class*="controlsContainer"] > [class*="controls__"], [class*="controlsContainer"], [class*="ControlsBar"], [class*="Header_controls"], [class*="PageHeader_controls"], [class*="PageHeaderBase_controls"]',
  entityHeaderTitleContainer:
    '[class*="BlockHeader_start"], [class*="titleContainer"], [class*="BlockHeader_titleContainer"]',
  vibeRoot: '[class*="VibePage_root"]',
  vibeContext: '[class*="VibePage_context"], [class*="VibeResetButton_root"]',
  vibeMeta: '[class*="VibePage_meta"]',
  vibeWidgetContainer: '[class*="MainPage_vibeWidgetContainer"]',
  vibeWheelRoot: '[class*="WheelDesktop_root"], [class*="VibePage_wheel"]',
  vibeWheelSlide: '[class*="WheelDesktop_slide"], [class*="WheelItem_root"]',
  vibeWheelSlideTitle: '[class*="WheelItem_title"]',
  vibeNavbarTransparentTargets:
    'aside, [class*="Navbar_root"], [class*="DefaultLayout_navbar"], [class*="NavbarDesktop_root"], [class*="NavbarDesktop_logoWrapper"], [class*="NavbarDesktop_scrollableContainer"], [class*="NavbarDesktop_scrollableContent"], [class*="NavbarDesktop_navigation"], [class*="NavbarDesktop_navigationGroup"], [class*="SidebarDesktop"]',
  playerBarPrimaryPlayer:
    '[class*="PlayerBarDesktopWithBackgroundProgressBar_player"], [class*="PlayerBar_player"], [class*="PlayerBarDesktop_player"]',
  searchInput: 'input[type="search"]',
  searchMixedRoot: '[class*="SearchMixed_root"]',
  searchMixedContainer: '[class*="SearchMixed_container"]',
  searchPageContent: '[class*="SearchPage_content"]',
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
