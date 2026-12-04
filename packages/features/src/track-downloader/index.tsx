import { injectStyle, mountPreact } from '@bym/ui';
import {
  YM_SELECTORS,
  findPlayerLyricsButton,
  getCurrentTrackFullMeta,
  getTrackIdFromElementFiber,
} from '@bym/ym-bridge';
import { render } from 'preact';
import type { BymFeature } from '../registry.ts';
import { type DownloaderApiDeps, downloadSingleTrack, streamInfoCache } from './api.ts';
import { ensureOAuthToken, installNetworkInterceptor } from './auth.ts';
import { extractTrackMetadataFromRow, findTrackRowFromElement } from './dom-extract.ts';
import { disposeBatchQueue } from './queue.ts';
import {
  currentTrackDownloadStatusSignal,
  defaultDownloadDirectorySignal,
  preferredQualitySignal,
  resetDownloaderUiState,
  showDownloadToast,
  updateFloatingPositionState,
} from './state.ts';
import downloaderCss from './track-downloader.css?inline';
import type { TrackDownloadMeta } from './types.ts';
import { AuthPromptModal } from './ui/AuthPromptModal.tsx';
import { BatchProgressWidget } from './ui/BatchProgressWidget.tsx';
import {
  DownloadAutoOpenSetting,
  DownloadDirectorySetting,
  DownloadQualitySetting,
} from './ui/DownloadSettings.tsx';
import { DownloadToast } from './ui/DownloadToast.tsx';
import { PlayerDownloadButton } from './ui/PlayerDownloadButton.tsx';
import {
  injectPlaylistHeaderDownloadButtons,
  injectTrackRowDownloadButtons,
  patchTrackContextMenuWithDownload,
  removeAllInjectedDownloadButtons,
  syncAllPlaylistButtonHeights,
} from './ui/injectors.ts';

const STYLE_ID = 'bym-track-downloader-styles';
const PLAYER_HOST_ID = 'bym-player-download-host';
const OVERLAYS_ROOT_ID = 'bym-track-downloader-overlays';
const QUALITY_HOST_ID = 'bym-quality-indicator-host';

function DownloaderOverlays() {
  return (
    <>
      <DownloadToast />
      <BatchProgressWidget />
      <AuthPromptModal />
    </>
  );
}

function isInternalDownloaderNode(node: Node | null): boolean {
  const el = node instanceof Element ? node : node?.parentElement;
  if (!el) return false;
  return Boolean(
    el.closest(
      `#${PLAYER_HOST_ID}, #${OVERLAYS_ROOT_ID}, .ym-track-row-download-btn, .ym-playlist-download-btn, .ym-context-menu-download-btn`,
    ),
  );
}

/**
 * Track & Album/Playlist Downloader Suite:
 * - Current track download button in bottom player bar (FLAC Lossless / MP3 320 kbps)
 * - Per-track download icon button in playlists, albums, and collections
 * - "Скачать трек" item in track context menus
 * - Batch download button in album / playlist / "Мне нравится" headers
 *   (ZIP volumes on Extension; direct subfolder + ID3/cover art via native preload on Electron)
 * - Settings in `/settings` (quality on all platforms; directory + auto-open on Electron)
 */
export const trackDownloaderFeature: BymFeature = {
  id: 'track-downloader',
  name: 'Загрузчик треков и альбомов',
  description:
    'Скачивание треков, альбомов и плейлистов в FLAC Lossless или MP3 320 kbps с поддержкой ID3-тегов и ZIP',
  init(ctx) {
    const removeCss = injectStyle(STYLE_ID, downloaderCss);
    const deps: DownloaderApiDeps = {
      platform: ctx.platform,
      cache: streamInfoCache,
    };

    let activeContextTrack: TrackDownloadMeta | null = null;
    let mountedPlayerHost: HTMLSpanElement | null = null;
    let playerResetTimer: ReturnType<typeof setTimeout> | null = null;
    let scanScheduled = false;

    // 1. Intercept YM network streams (/get-file-info) & Authorization headers in memory
    const stopNetworkInterceptor = installNetworkInterceptor((info) => {
      streamInfoCache.set(info);
    });

    // Warm up OAuth token from Extension background worker early (non-blocking)
    if (ctx.platformKind === 'extension') {
      void ensureOAuthToken(ctx.platform).catch(() => {});
    } else if (ctx.platformKind === 'electron') {
      void ctx.platform.files
        .getDefaultDownloadDir()
        .then((dir) => {
          if (dir) defaultDownloadDirectorySignal.value = dir;
        })
        .catch(() => {});
    }

    // 2. Register settings items in `/settings`
    const unregisterQualitySetting = ctx.registerSettingsItem({
      id: 'download-quality',
      groupId: 'general',
      order: 30,
      title: 'Качество скачиваемых треков',
      description: 'Формат и битрейт для загрузки одиночных треков и скачивания альбомов',
      render: () => <DownloadQualitySetting />,
    });

    const unregisterDirSetting = ctx.registerSettingsItem({
      id: 'download-directory',
      groupId: 'general',
      order: 31,
      platforms: ['electron'],
      title: 'Папка для сохранения музыки',
      description:
        'Куда сохранять скачанные треки (для альбомов внутри автоматически создаётся своя подпапка)',
      render: () => <DownloadDirectorySetting platform={ctx.platform} />,
    });

    const unregisterAutoOpenSetting = ctx.registerSettingsItem({
      id: 'download-auto-open',
      groupId: 'general',
      order: 32,
      platforms: ['electron'],
      title: 'Открывать папку после скачивания',
      description: 'Автоматически показывать скачанный файл в проводнике сразу после сохранения',
      render: () => <DownloadAutoOpenSetting />,
    });

    // 3. Single-track download actions
    const triggerDownloadCurrentTrack = () => {
      if (currentTrackDownloadStatusSignal.value === 'loading') return;

      const trackMeta = getCurrentTrackFullMeta();
      if (!trackMeta) {
        showDownloadToast('Включите любой трек для скачивания', 'error');
        return;
      }

      if (playerResetTimer) {
        clearTimeout(playerResetTimer);
        playerResetTimer = null;
      }

      currentTrackDownloadStatusSignal.value = 'loading';
      const formatBadge = preferredQualitySignal.value === 'lossless' ? 'FLAC' : 'MP3 320';
      showDownloadToast(
        `Скачивание: ${trackMeta.artist} - ${trackMeta.title} [${formatBadge}]...`,
        'info',
      );

      void downloadSingleTrack(trackMeta, deps)
        .then((res) => {
          currentTrackDownloadStatusSignal.value = 'success';
          showDownloadToast(
            `Сохранено: ${res.fileName || `${trackMeta.artist} - ${trackMeta.title}`}`,
            'success',
          );
          playerResetTimer = setTimeout(() => {
            currentTrackDownloadStatusSignal.value = 'idle';
            playerResetTimer = null;
          }, 3_000);
        })
        .catch((err: unknown) => {
          const message = err instanceof Error ? err.message : String(err);
          currentTrackDownloadStatusSignal.value = 'error';
          showDownloadToast(`Ошибка скачивания: ${message}`, 'error');
          playerResetTimer = setTimeout(() => {
            currentTrackDownloadStatusSignal.value = 'idle';
            playerResetTimer = null;
          }, 3_000);
        });
    };

    const triggerDownloadMeta = (meta: TrackDownloadMeta) => {
      showDownloadToast(
        `Скачивание: ${meta.artist ? `${meta.artist} - ` : ''}${meta.title}...`,
        'info',
      );
      void downloadSingleTrack(meta, deps)
        .then((res) => {
          showDownloadToast(
            `Сохранено: ${res.fileName || `${meta.artist ? `${meta.artist} - ` : ''}${meta.title}`}`,
            'success',
          );
        })
        .catch((err: unknown) => {
          const message = err instanceof Error ? err.message : String(err);
          showDownloadToast(`Ошибка скачивания: ${message}`, 'error');
        });
    };

    // 4. Mount global Preact overlays (Toast, Batch Progress Widget, OAuth Prompt Modal)
    const unmountOverlays = mountPreact(OVERLAYS_ROOT_ID, <DownloaderOverlays />);

    // 5. Mount player bar download button
    const unmountPlayerButton = () => {
      if (mountedPlayerHost) {
        render(null, mountedPlayerHost);
        mountedPlayerHost.remove();
        mountedPlayerHost = null;
      }
    };

    const mountPlayerDownloadButton = () => {
      const playerBars = document.querySelectorAll(YM_SELECTORS.playerBar);
      let playerBar: Element | null = null;
      for (const bar of playerBars) {
        if (!bar.closest(YM_SELECTORS.playerBarExcludedAncestors)) {
          playerBar = bar;
          break;
        }
      }
      if (!playerBar) return;

      const qualityHost =
        playerBar.querySelector(`#${QUALITY_HOST_ID}`) ??
        playerBar.querySelector('#ym-player-quality-indicator');
      const lyricsBtn = findPlayerLyricsButton();
      const targetSibling =
        qualityHost ?? (lyricsBtn && playerBar.contains(lyricsBtn) ? lyricsBtn : null);
      const parent = targetSibling?.parentNode;
      if (!targetSibling || !parent) return;

      if (
        mountedPlayerHost &&
        document.contains(mountedPlayerHost) &&
        mountedPlayerHost.parentNode === parent &&
        mountedPlayerHost.nextSibling === targetSibling &&
        !mountedPlayerHost.closest(YM_SELECTORS.playerBarExcludedCoverAncestors)
      ) {
        return;
      }

      unmountPlayerButton();

      const existing = document.getElementById(PLAYER_HOST_ID);
      if (existing) {
        render(null, existing);
        existing.remove();
      }

      const host = document.createElement('span');
      host.id = PLAYER_HOST_ID;
      parent.insertBefore(host, targetSibling);
      mountedPlayerHost = host;
      render(<PlayerDownloadButton onDownload={triggerDownloadCurrentTrack} />, host);
    };

    // 6. Track context capture listeners for "..." menus & right-click
    const captureContextTrackFromEvent = (event: Event) => {
      const target = event.target instanceof Element ? event.target : null;
      if (!target) return;
      const contextBtn = target.closest(YM_SELECTORS.contextMenuTrigger);
      const row = findTrackRowFromElement(contextBtn ?? target);
      let meta = row ? extractTrackMetadataFromRow(row) : null;

      if (!meta) {
        const fiberId = getTrackIdFromElementFiber(contextBtn ?? target);
        if (fiberId) {
          meta = { trackId: fiberId, title: 'Трек', artist: '', album: '', year: '', coverUri: '' };
        }
      } else if (!meta.trackId) {
        const fiberId = getTrackIdFromElementFiber(contextBtn ?? target);
        if (fiberId) meta.trackId = fiberId;
      }

      if (meta) {
        activeContextTrack = meta;
      }
    };

    const captureContextMenuEvent = (event: Event) => {
      const target = event.target instanceof Element ? event.target : null;
      if (!target) return;
      const row = findTrackRowFromElement(target);
      const meta = row ? extractTrackMetadataFromRow(row) : null;
      if (meta && !meta.trackId) {
        const fiberId = getTrackIdFromElementFiber(target);
        if (fiberId) meta.trackId = fiberId;
      }
      if (meta) {
        activeContextTrack = meta;
      }
    };

    document.addEventListener('pointerdown', captureContextTrackFromEvent, true);
    document.addEventListener('mousedown', captureContextTrackFromEvent, true);
    document.addEventListener('click', captureContextTrackFromEvent, true);
    document.addEventListener('contextmenu', captureContextMenuEvent, true);

    const patchContextMenu = (menu: Element) => {
      patchTrackContextMenuWithDownload(
        menu,
        () => activeContextTrack,
        () => {
          activeContextTrack = null;
        },
        triggerDownloadMeta,
        triggerDownloadCurrentTrack,
      );
    };

    // 7. RAF-batched DOM synchronization (no setInterval polling, ignores self-mutations)
    const runInjectors = () => {
      updateFloatingPositionState();
      mountPlayerDownloadButton();
      injectTrackRowDownloadButtons(deps);
      injectPlaylistHeaderDownloadButtons(deps);
      for (const menu of document.querySelectorAll(YM_SELECTORS.contextMenuRoot)) {
        patchContextMenu(menu);
      }
    };

    const scheduleScan = () => {
      if (scanScheduled) return;
      scanScheduled = true;
      const exec = () => {
        scanScheduled = false;
        runInjectors();
      };
      if (typeof requestAnimationFrame === 'function') {
        requestAnimationFrame(exec);
      } else {
        queueMicrotask(exec);
      }
    };

    const bodyObserver = new MutationObserver((mutations) => {
      const hasExternalChange = mutations.some((m) => !isInternalDownloaderNode(m.target));
      if (hasExternalChange) {
        scheduleScan();
      }
    });
    if (document.body) {
      bodyObserver.observe(document.body, { childList: true, subtree: true });
    }

    const stopContextMenuWatch = ctx.dom.onElement(YM_SELECTORS.contextMenuRoot, (menu) => {
      window.setTimeout(() => {
        if (menu.isConnected) {
          patchContextMenu(menu);
        }
      }, 40);
    });

    const stopRouteWatch = ctx.dom.onRouteChange(() => {
      scheduleScan();
      window.setTimeout(scheduleScan, 120);
      window.setTimeout(scheduleScan, 350);
    });

    const onResize = () => {
      syncAllPlaylistButtonHeights();
    };
    window.addEventListener('resize', onResize);

    runInjectors();

    return () => {
      if (playerResetTimer) {
        clearTimeout(playerResetTimer);
        playerResetTimer = null;
      }
      bodyObserver.disconnect();
      stopContextMenuWatch();
      stopRouteWatch();
      window.removeEventListener('resize', onResize);
      document.removeEventListener('pointerdown', captureContextTrackFromEvent, true);
      document.removeEventListener('mousedown', captureContextTrackFromEvent, true);
      document.removeEventListener('click', captureContextTrackFromEvent, true);
      document.removeEventListener('contextmenu', captureContextMenuEvent, true);
      stopNetworkInterceptor();
      unregisterQualitySetting();
      unregisterDirSetting();
      unregisterAutoOpenSetting();
      unmountPlayerButton();
      removeAllInjectedDownloadButtons();
      disposeBatchQueue();
      resetDownloaderUiState();
      unmountOverlays();
      removeCss();
    };
  },
};
