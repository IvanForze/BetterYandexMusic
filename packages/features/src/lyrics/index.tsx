import { SettingsSelect, injectStyle, mountPreact } from '@bym/ui';
import {
  YM_SELECTORS,
  currentTrack,
  findPlayerLyricsButton,
  isFullscreenOpen,
  toggleNativeFullscreen,
} from '@bym/ym-bridge';
import { effect } from '@preact/signals';
import { saveCustomLyricsVisible } from '../fullscreen/state.ts';
import { geniusModeSignal } from '../genius/state.ts';
import type { BymFeature } from '../registry.ts';
import { LyricsPopover } from './LyricsPopover.tsx';
import { type LrclibApiRecord, LrclibClient, normalizeLrclibRecord } from './client.ts';
import lyricsCss from './lyrics.css?inline';
import {
  type CustomLyricsMode,
  lyricsModeSignal,
  lyricsPopoverAnchorSignal,
  lyricsPopoverForceSearchSignal,
  lyricsPopoverOpenSignal,
  lyricsStateSignal,
  resetLyricsState,
  saveCustomLyricsMode,
  shouldUseCustomLyrics,
} from './state.ts';

const LYRICS_STYLE_ID = 'bym-lyrics-styles';
const PATCHED_ATTR = 'data-bym-lyrics-patched';

const LYRICS_MODE_OPTIONS: ReadonlyArray<{ value: CustomLyricsMode; label: string }> = [
  { value: 'disabled', label: 'Выключено' },
  { value: 'fallback', label: 'Если нет в ЯМ (по умолчанию)' },
  { value: 'always', label: 'Всегда использовать LRCLib' },
];

function LyricsModeSetting() {
  const mode = lyricsModeSignal.value;
  return (
    <SettingsSelect
      ariaLabel="Режим загрузки текстов песен"
      value={mode}
      options={LYRICS_MODE_OPTIONS}
      onChange={(next) => saveCustomLyricsMode(next as CustomLyricsMode)}
    />
  );
}

/**
 * Custom synced lyrics feature powered by LRCLib:
 * - Auto-fetches synced/plain lyrics based on `ymCustomLyricsMode` (`disabled` | `fallback` | `always`)
 * - Patches the native player bar lyrics button when custom lyrics are active
 * - Displays an interactive synced lyrics popover with click-to-seek, auto-scroll, and manual search
 * - Exports reactive signals (`lyricsStateSignal`, `activeLyricIndexSignal`) for upcoming fullscreen & translation features
 */
export const lyricsFeature: BymFeature = {
  id: 'lyrics',
  name: 'Lyrics (LRCLib)',
  description: 'Синхронизированные тексты песен с LRCLib, клик-перемотка и ручной поиск',
  init(ctx) {
    const removeCss = injectStyle(LYRICS_STYLE_ID, lyricsCss);
    const client = new LrclibClient(ctx.platform.net);

    let fetchSeq = 0;
    let patchedButton: HTMLButtonElement | null = null;
    let overlayButton: HTMLButtonElement | null = null;

    const unregisterSetting = ctx.registerSettingsItem({
      id: 'lyrics-mode',
      groupId: 'general',
      title: 'Текст песен (LRCLib)',
      description: 'Подгрузка синхронизированных текстов песен, если их нет в Яндекс Музыке',
      order: 25,
      render: () => <LyricsModeSetting />,
    });

    const loadLyricsForCurrentTrack = async () => {
      const track = currentTrack.value;
      const mode = lyricsModeSignal.value;
      if (!track || mode === 'disabled') {
        resetLyricsState();
        return;
      }

      const seq = ++fetchSeq;
      lyricsStateSignal.value = {
        trackId: track.id,
        status: 'loading',
        result: null,
        errorMessage: null,
      };

      try {
        const result = await client.fetchForTrack(track);
        if (seq !== fetchSeq) return;

        if (!result) {
          lyricsStateSignal.value = {
            trackId: track.id,
            status: 'not_found',
            result: null,
            errorMessage: null,
          };
          return;
        }

        const status =
          result.synced.length > 0 ? 'synced' : result.plain.length > 0 ? 'plain' : 'instrumental';

        lyricsStateSignal.value = {
          trackId: track.id,
          status,
          result,
          errorMessage: null,
        };
      } catch (err) {
        if (seq !== fetchSeq) return;
        lyricsStateSignal.value = {
          trackId: track.id,
          status: 'error',
          result: null,
          errorMessage: err instanceof Error ? err.message : 'Ошибка загрузки текста',
        };
      }
    };

    const handleSelectManual = (record: LrclibApiRecord) => {
      const track = currentTrack.value;
      if (!track) return;
      const normalized = normalizeLrclibRecord(record, track.title, track.artist);
      if (!normalized) return;

      client.setCached(track.id, normalized);
      const status =
        normalized.synced.length > 0
          ? 'synced'
          : normalized.plain.length > 0
            ? 'plain'
            : 'instrumental';

      lyricsStateSignal.value = {
        trackId: track.id,
        status,
        result: normalized,
        errorMessage: null,
      };
    };

    const handleLyricsButtonTrigger = (anchorBtn: HTMLElement) => {
      const track = currentTrack.value;
      const state = lyricsStateSignal.value;
      if (track && (state.trackId !== track.id || state.status === 'idle')) {
        void loadLyricsForCurrentTrack();
      }

      // Match original UX: clicking the lyrics button opens native fullscreen with synced lyrics inside.
      if (!isFullscreenOpen()) {
        saveCustomLyricsVisible(true);
      }
      const toggled = toggleNativeFullscreen();
      if (!toggled) {
        lyricsPopoverForceSearchSignal.value = false;
        lyricsPopoverAnchorSignal.value = anchorBtn;
        lyricsPopoverOpenSignal.value = !lyricsPopoverOpenSignal.value;
      }
    };

    const onPatchedNativeClick = (event: MouseEvent) => {
      const mode = lyricsModeSignal.value;
      const track = currentTrack.value;
      if (!shouldUseCustomLyrics(mode, track)) return;

      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      if (patchedButton) {
        handleLyricsButtonTrigger(patchedButton);
      }
    };

    const removeOverlay = () => {
      if (overlayButton) {
        overlayButton.remove();
        overlayButton = null;
      }
    };

    const syncOverlayPosition = (btn: HTMLButtonElement) => {
      const rect = btn.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) {
        removeOverlay();
        return;
      }
      if (!overlayButton) {
        const overlay = document.createElement('button');
        overlay.type = 'button';
        overlay.className = 'bym-lyrics-trigger-overlay';
        overlay.setAttribute('data-bym-lyrics-overlay', 'true');
        overlay.setAttribute('aria-label', 'Текст песни (LRCLib)');
        overlay.title = 'Текст песни (LRCLib)';
        overlay.addEventListener('click', (event) => {
          event.preventDefault();
          event.stopPropagation();
          handleLyricsButtonTrigger(btn);
        });
        document.body.appendChild(overlay);
        overlayButton = overlay;
      }

      const nextLeft = `${Math.round(rect.left)}px`;
      const nextTop = `${Math.round(rect.top)}px`;
      const nextWidth = `${Math.round(rect.width)}px`;
      const nextHeight = `${Math.round(rect.height)}px`;

      if (overlayButton.style.left !== nextLeft) overlayButton.style.left = nextLeft;
      if (overlayButton.style.top !== nextTop) overlayButton.style.top = nextTop;
      if (overlayButton.style.width !== nextWidth) overlayButton.style.width = nextWidth;
      if (overlayButton.style.height !== nextHeight) overlayButton.style.height = nextHeight;
    };

    const unpatchCurrentButton = () => {
      if (patchedButton) {
        patchedButton.removeEventListener('click', onPatchedNativeClick, true);
        if (patchedButton.hasAttribute(PATCHED_ATTR)) {
          patchedButton.removeAttribute(PATCHED_ATTR);
        }
        patchedButton = null;
      }
      removeOverlay();
    };

    const syncNativeLyricsButton = () => {
      const mode = lyricsModeSignal.value;
      const track = currentTrack.value;
      const active = shouldUseCustomLyrics(mode, track);

      if (!active) {
        unpatchCurrentButton();
        return;
      }

      const btn = findPlayerLyricsButton();
      if (!btn) {
        unpatchCurrentButton();
        return;
      }

      if (patchedButton !== btn) {
        unpatchCurrentButton();
        patchedButton = btn;
        patchedButton.addEventListener('click', onPatchedNativeClick, true);
      }

      if (btn.getAttribute(PATCHED_ATTR) !== 'true') {
        btn.setAttribute(PATCHED_ATTR, 'true');
      }

      const isNativelyDisabled = btn.disabled || btn.getAttribute('aria-disabled') === 'true';
      if (isNativelyDisabled) {
        syncOverlayPosition(btn);
      } else {
        removeOverlay();
      }
    };

    const onViewportChange = () => {
      if (patchedButton && document.contains(patchedButton)) {
        const isNativelyDisabled =
          patchedButton.disabled || patchedButton.getAttribute('aria-disabled') === 'true';
        if (isNativelyDisabled) {
          syncOverlayPosition(patchedButton);
        }
      }
    };
    window.addEventListener('resize', onViewportChange);

    // React to track or mode changes: fetch lyrics automatically when applicable
    let lastAutoFetchKey = '';
    const stopFetchEffect = effect(() => {
      const mode = lyricsModeSignal.value;
      const isGenius = geniusModeSignal.value;
      const track = currentTrack.value;

      if (mode === 'disabled' && !isGenius) {
        lastAutoFetchKey = '';
        fetchSeq++;
        lyricsPopoverOpenSignal.value = false;
        resetLyricsState();
        syncNativeLyricsButton();
        return;
      }

      syncNativeLyricsButton();

      if (!track) {
        lastAutoFetchKey = '';
        resetLyricsState();
        return;
      }

      if (!isGenius && !shouldUseCustomLyrics(mode, track)) {
        lastAutoFetchKey = '';
        lyricsPopoverOpenSignal.value = false;
        resetLyricsState();
        return;
      }

      const key = `${track.id}:${isGenius ? 'genius' : mode}`;
      if (key === lastAutoFetchKey) return;
      lastAutoFetchKey = key;

      void loadLyricsForCurrentTrack();
    });

    // Re-sync native lyrics button whenever player bar DOM mounts/re-renders
    const stopDomWatch = ctx.dom.onElement(YM_SELECTORS.playerLyricsButton, () => {
      syncNativeLyricsButton();
    });

    const unmountPopover = mountPreact(
      'bym-lyrics-popover-root',
      <LyricsPopover client={client} onSelectManual={handleSelectManual} />,
    );

    return () => {
      fetchSeq++;
      stopFetchEffect();
      stopDomWatch();
      window.removeEventListener('resize', onViewportChange);
      unpatchCurrentButton();
      unmountPopover();
      unregisterSetting();
      lyricsPopoverOpenSignal.value = false;
      lyricsPopoverAnchorSignal.value = null;
      resetLyricsState();
      removeCss();
    };
  },
};
