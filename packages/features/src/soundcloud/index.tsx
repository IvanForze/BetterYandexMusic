import { SettingsSwitch, injectStyle } from '@bym/ui';
import { YM_SELECTORS, isPlaying } from '@bym/ym-bridge';
import { effect } from '@preact/signals';
import { render } from 'preact';
import type { BymFeature } from '../registry.ts';
import { CustomPlayerBar } from './CustomPlayerBar.tsx';
import { SoundCloudSearchResults } from './SoundCloudSearchResults.tsx';
import { SoundCloudClient } from './api.ts';
import { CUSTOM_AUDIO_ELEMENT_ID, CustomAudioController } from './audio-controller.ts';
import { SoundCloudTrackImporter } from './importer.ts';
import soundcloudCss from './soundcloud.css?inline';
import {
  customAudioStateSignal,
  saveSoundcloudEnabled,
  searchResultsStateSignal,
  soundcloudEnabledSignal,
  spriteIconsSignal,
} from './state.ts';

const STYLE_ID = 'bym-soundcloud-styles';
const PLAYER_OVERLAY_ROOT_ID = 'ym-sync-player-overlay-root';
const SEARCH_RESULTS_ROOT_ID = 'ym-sync-soundcloud-results';

export interface SoundCloudRuntime {
  api: SoundCloudClient;
  controller: CustomAudioController;
  importer: SoundCloudTrackImporter;
}

let activeRuntime: SoundCloudRuntime | null = null;

/**
 * Returns the live SoundCloud runtime for sibling features (e.g., shared listening sync).
 */
export function getSoundCloudRuntime(): SoundCloudRuntime | null {
  return activeRuntime;
}

async function detectSpriteIconIds(): Promise<void> {
  try {
    const res = await fetch('/icons/sprite.svg');
    if (!res.ok) return;
    const text = await res.text();
    const ids = Array.from(text.matchAll(/id="([^"]+)"/g), (m) => m[1] ?? '').filter(Boolean);
    if (ids.length === 0) return;

    const pauseId =
      ids.find((id) => id === 'pause_filled_l') ??
      ids.find((id) => id.startsWith('pause_filled') || id.startsWith('pause')) ??
      'pause_filled_l';

    const playId =
      ids.find((id) => id === 'play_filled_l') ??
      ids.find((id) => id.startsWith('play_filled') || id.startsWith('play')) ??
      'play_filled_l';

    const muteId =
      ids.find((id) => id === 'volumeMute_xs') ??
      ids.find((id) => id.toLowerCase().includes('mute') || id.toLowerCase().includes('off')) ??
      'volumeMute_xs';

    spriteIconsSignal.value = { play: playId, pause: pauseId, mute: muteId };
  } catch {
    // Keep default sprite icon IDs
  }
}

function findPrimaryPlayerBar(): HTMLElement | null {
  return document.querySelector<HTMLElement>(YM_SELECTORS.playerBarPrimaryPlayer);
}

function ensureSearchResultsContainer(): HTMLDivElement | null {
  const existing = document.getElementById(SEARCH_RESULTS_ROOT_ID) as HTMLDivElement | null;
  if (existing?.isConnected) return existing;

  const mixedRoot = document.querySelector<HTMLElement>(YM_SELECTORS.searchMixedRoot);
  if (mixedRoot) {
    const container = document.createElement('div');
    container.id = SEARCH_RESULTS_ROOT_ID;
    mixedRoot.prepend(container);
    return container;
  }

  const mixedContainer = document.querySelector<HTMLElement>(YM_SELECTORS.searchMixedContainer);
  if (mixedContainer) {
    const container = document.createElement('div');
    container.id = SEARCH_RESULTS_ROOT_ID;
    mixedContainer.prepend(container);
    return container;
  }

  const contentDiv = document.querySelector<HTMLElement>(YM_SELECTORS.searchPageContent);
  if (contentDiv) {
    const container = document.createElement('div');
    container.id = SEARCH_RESULTS_ROOT_ID;
    try {
      contentDiv.prepend(container);
      return container;
    } catch {
      if (contentDiv.parentNode) {
        contentDiv.parentNode.insertBefore(container, contentDiv);
        return container;
      }
    }
  }

  return null;
}

function SoundCloudToggle({ onChange }: { onChange: (enabled: boolean) => void }) {
  return (
    <SettingsSwitch
      checked={soundcloudEnabledSignal.value}
      ariaLabel="Включить интеграцию SoundCloud"
      onChange={onChange}
    />
  );
}

/**
 * SoundCloud integration:
 * - Injects SoundCloud search results into Yandex Music's `/search` page
 * - Custom bottom player bar overlay (`#ym-sync-player-overlay`) with bi-directional volume sync
 * - One-click track import with ID3v2.3 metadata & cover art into the `BetterYandexMusic` playlist
 */
export const soundcloudFeature: BymFeature = {
  id: 'soundcloud',
  name: 'SoundCloud',
  description:
    'Поиск и воспроизведение треков SoundCloud, кастомный плеер и импорт в плейлист BetterYandexMusic',
  init(ctx) {
    const removeCss = injectStyle(STYLE_ID, soundcloudCss);
    const api = new SoundCloudClient(ctx.platform);
    const controller = new CustomAudioController(api);
    const importer = new SoundCloudTrackImporter(ctx.platform, api);

    activeRuntime = { api, controller, importer };
    void detectSpriteIconIds();

    let playerOverlayHost: HTMLDivElement | null = null;
    let searchResultsHost: HTMLDivElement | null = null;
    let lastMeasuredPlayerHeight = 64;
    let lastUrl = window.location.href;
    let lastQuery = '';
    let searchSeq = 0;
    let debounceTimer: ReturnType<typeof setTimeout> | null = null;
    const retryTimers: Array<ReturnType<typeof setTimeout>> = [];

    const unmountPlayerOverlay = () => {
      document.body.classList.remove('ym-sync-player-active');
      if (playerOverlayHost) {
        render(null, playerOverlayHost);
        playerOverlayHost.remove();
        playerOverlayHost = null;
      }
    };

    const mountPlayerOverlay = () => {
      if (!customAudioStateSignal.value.active) {
        unmountPlayerOverlay();
        return;
      }

      if (playerOverlayHost?.isConnected) {
        document.body.classList.add('ym-sync-player-active');
        return;
      }

      const playerBar = findPrimaryPlayerBar();
      const parent = playerBar?.parentElement;
      if (!playerBar || !parent) return;

      // Measure native height before hiding native player bar so layout never collapses
      const measured = playerBar.offsetHeight;
      if (measured > 0) {
        lastMeasuredPlayerHeight = measured;
      }

      const existing = document.getElementById(PLAYER_OVERLAY_ROOT_ID);
      if (existing) existing.remove();

      const host = document.createElement('div');
      host.id = PLAYER_OVERLAY_ROOT_ID;
      parent.appendChild(host);
      playerOverlayHost = host;

      document.body.classList.add('ym-sync-player-active');
      render(
        <CustomPlayerBar controller={controller} nativeHeight={lastMeasuredPlayerHeight} />,
        host,
      );
    };

    const unmountSearchResults = () => {
      if (searchResultsHost) {
        render(null, searchResultsHost);
        searchResultsHost.remove();
        searchResultsHost = null;
      } else {
        const stray = document.getElementById(SEARCH_RESULTS_ROOT_ID);
        if (stray) stray.remove();
      }
    };

    const clearSearchState = () => {
      searchSeq++;
      lastQuery = '';
      if (debounceTimer !== null) {
        clearTimeout(debounceTimer);
        debounceTimer = null;
      }
      searchResultsStateSignal.value = {
        query: '',
        status: 'idle',
        tracks: [],
        loadingTrackId: null,
      };
      unmountSearchResults();
    };

    const ensureSearchMounted = () => {
      if (!soundcloudEnabledSignal.value) {
        unmountSearchResults();
        return;
      }
      if (!window.location.pathname.startsWith('/search')) {
        unmountSearchResults();
        return;
      }
      if (searchResultsStateSignal.value.status === 'idle') {
        return;
      }

      if (searchResultsHost?.isConnected) return;

      const container = ensureSearchResultsContainer();
      if (!container) return;
      searchResultsHost = container;
      render(
        <SoundCloudSearchResults api={api} controller={controller} importer={importer} />,
        container,
      );
    };

    const performSearch = async (rawQuery: string) => {
      if (!soundcloudEnabledSignal.value) return;
      const query = rawQuery.trim();
      if (!query) {
        clearSearchState();
        return;
      }

      const seq = ++searchSeq;
      searchResultsStateSignal.value = {
        query,
        status: 'loading',
        tracks: [],
        loadingTrackId: null,
      };
      ensureSearchMounted();

      try {
        const tracks = await api.searchTracks(query, 8);
        if (seq !== searchSeq) return;
        searchResultsStateSignal.value = {
          query,
          status: 'loaded',
          tracks,
          loadingTrackId: null,
        };
        ensureSearchMounted();
      } catch (err) {
        if (seq !== searchSeq) return;
        console.error(
          '[BYM SoundCloud] Search failed:',
          err instanceof Error ? err.message : String(err),
        );
        searchResultsStateSignal.value = {
          query,
          status: 'error',
          tracks: [],
          loadingTrackId: null,
        };
        ensureSearchMounted();
      }
    };

    const checkSearchPage = (fromUrlChange = false) => {
      if (!soundcloudEnabledSignal.value) {
        clearSearchState();
        return;
      }

      if (!window.location.pathname.startsWith('/search')) {
        clearSearchState();
        return;
      }

      const input = document.querySelector<HTMLInputElement>(YM_SELECTORS.searchInput);
      const urlQuery = new URLSearchParams(window.location.search).get('text') ?? '';
      const query = fromUrlChange ? urlQuery : input?.value || urlQuery;

      if (!query.trim()) {
        clearSearchState();
        return;
      }

      if (query !== lastQuery) {
        lastQuery = query;
        if (debounceTimer !== null) {
          clearTimeout(debounceTimer);
          debounceTimer = null;
        }
        void performSearch(query);
      } else {
        ensureSearchMounted();
      }
    };

    // Initial hydration retries for direct navigation to `/search?text=...`
    const scheduleInitialRetries = () => {
      for (let attempt = 0; attempt <= 12; attempt++) {
        const timer = setTimeout(
          () => {
            if (!soundcloudEnabledSignal.value) return;
            if (!window.location.pathname.startsWith('/search')) return;
            const query = new URLSearchParams(window.location.search).get('text') ?? '';
            if (!query || query === lastQuery) {
              ensureSearchMounted();
              return;
            }
            const ready =
              document.querySelector(YM_SELECTORS.searchMixedContainer) ||
              document.querySelector(YM_SELECTORS.searchMixedRoot) ||
              document.querySelector(YM_SELECTORS.searchPageContent);
            if (ready) {
              lastQuery = query;
              void performSearch(query);
            }
          },
          400 * (attempt + 1),
        );
        retryTimers.push(timer);
      }
    };

    // Reactively mount/unmount the custom player overlay
    const stopOverlayEffect = effect(() => {
      const active = customAudioStateSignal.value.active;
      if (active) {
        mountPlayerOverlay();
      } else {
        unmountPlayerOverlay();
      }
    });

    // Only stop SoundCloud when native Sonata genuinely transitions from paused -> playing
    let prevNativePlaying = isPlaying.value;
    const stopNativePlaybackEffect = effect(() => {
      const nowPlaying = isPlaying.value;
      const transitionedToPlaying = nowPlaying && !prevNativePlaying;
      prevNativePlaying = nowPlaying;

      if (
        transitionedToPlaying &&
        customAudioStateSignal.peek().active &&
        !controller.shouldIgnoreNativePlayEvent()
      ) {
        controller.stop();
      }
    });

    // Capture native `<audio>` / `<video>` play events to deactivate SoundCloud immediately
    const onDocumentPlay = (e: Event) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'AUDIO' || target.tagName === 'VIDEO') &&
        target.id !== CUSTOM_AUDIO_ELEMENT_ID &&
        controller.isActive
      ) {
        controller.stop();
      }
    };
    document.addEventListener('play', onDocumentPlay, true);

    // Search input listener with 800ms debounce
    const onDocumentInput = (e: Event) => {
      if (!soundcloudEnabledSignal.value) return;
      const target = e.target as HTMLInputElement | null;
      if (!target || !target.matches(YM_SELECTORS.searchInput)) return;
      if (!window.location.pathname.startsWith('/search')) return;

      const query = target.value;
      if (query === lastQuery) return;
      lastQuery = query;

      if (debounceTimer !== null) {
        clearTimeout(debounceTimer);
        debounceTimer = null;
      }

      if (!query.trim()) {
        clearSearchState();
      } else {
        debounceTimer = setTimeout(() => {
          debounceTimer = null;
          void performSearch(query);
        }, 800);
      }
    };
    document.addEventListener('input', onDocumentInput);

    const syncUrlAndMounts = () => {
      const currentUrl = window.location.href;
      if (currentUrl !== lastUrl) {
        lastUrl = currentUrl;
        unmountSearchResults();
        lastQuery = '';
        checkSearchPage(true);
      } else if (window.location.pathname.startsWith('/search') && soundcloudEnabledSignal.value) {
        const urlQuery = new URLSearchParams(window.location.search).get('text') ?? '';
        if (urlQuery && !lastQuery) {
          const ready =
            document.querySelector(YM_SELECTORS.searchMixedRoot) ||
            document.querySelector(YM_SELECTORS.searchMixedContainer) ||
            document.querySelector(YM_SELECTORS.searchPageContent);
          if (ready) {
            lastQuery = urlQuery;
            void performSearch(urlQuery);
          }
        } else {
          ensureSearchMounted();
        }
      }

      if (customAudioStateSignal.value.active && !playerOverlayHost?.isConnected) {
        mountPlayerOverlay();
      }
    };

    // rAF-throttled MutationObserver matching original search/URL behavior without feedback loops
    let observerRafPending = false;
    const domObserver = new MutationObserver((mutations) => {
      const hasExternalMutation = mutations.some((m) => {
        const targetEl = m.target instanceof Element ? m.target : m.target.parentElement;
        if (!targetEl) return true;
        return (
          !targetEl.closest(`#${SEARCH_RESULTS_ROOT_ID}`) &&
          !targetEl.closest(`#${PLAYER_OVERLAY_ROOT_ID}`)
        );
      });
      if (!hasExternalMutation || observerRafPending) return;
      observerRafPending = true;
      requestAnimationFrame(() => {
        observerRafPending = false;
        syncUrlAndMounts();
      });
    });
    if (document.body) {
      domObserver.observe(document.body, { childList: true, subtree: true });
    }

    const unwatchRoute = ctx.dom.onRouteChange(() => {
      syncUrlAndMounts();
    });
    window.addEventListener('popstate', syncUrlAndMounts);

    // Register settings toggle in `/settings`
    const unregisterSettings = ctx.registerSettingsItem({
      id: 'soundcloud-integration',
      groupId: 'general',
      order: 75,
      title: 'Интеграция SoundCloud',
      description:
        'Поиск треков SoundCloud в поиске Яндекс Музыки, кастомный плеер и импорт в плейлист BetterYandexMusic',
      render: () => <></>,
      renderRight: () => (
        <SoundCloudToggle
          onChange={(enabled) => {
            saveSoundcloudEnabled(enabled);
            if (!enabled) {
              controller.stop();
              clearSearchState();
            } else {
              checkSearchPage(false);
            }
          }}
        />
      ),
    });

    scheduleInitialRetries();
    syncUrlAndMounts();

    return () => {
      for (const timer of retryTimers) clearTimeout(timer);
      retryTimers.length = 0;
      if (debounceTimer !== null) clearTimeout(debounceTimer);

      unregisterSettings();
      window.removeEventListener('popstate', syncUrlAndMounts);
      domObserver.disconnect();
      unwatchRoute();
      document.removeEventListener('input', onDocumentInput);
      document.removeEventListener('play', onDocumentPlay, true);
      stopNativePlaybackEffect();
      stopOverlayEffect();

      clearSearchState();
      unmountPlayerOverlay();
      controller.dispose();
      removeCss();

      if (activeRuntime?.controller === controller) {
        activeRuntime = null;
      }
    };
  },
};
