import { injectStyle, mountPreact } from '@bym/ui';
import { getNativeVolume, pauseNativePlayback, setNativeVolume } from '@bym/ym-bridge';
import type { BymFeature } from '../registry.ts';
import { SleepTimerPopover } from './SleepTimerPopover.tsx';
import sleepCss from './sleep-timer.css?inline';
import {
  SLEEP_FADE_DURATION_MS,
  SLEEP_TIMER_STORAGE_KEY,
  calculateFadeVolume,
  formatCountdown,
  readSavedSleepEndTime,
  sleepPopoverAnchor,
  sleepRemainingMsSignal,
} from './state.ts';

const STYLE_ID = 'bym-sleep-timer-styles';
const POPOVER_ROOT_ID = 'bym-sleep-timer-popover-root';

function ClockIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="20"
      height="20"
      fill="none"
      stroke="currentColor"
      stroke-width="2"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="10" />
      <polyline points="12 6 12 12 16 14" />
    </svg>
  );
}

function SleepTimerNavLabel() {
  const remaining = sleepRemainingMsSignal.value;
  return <>{remaining > 0 ? formatCountdown(remaining) : 'Сон'}</>;
}

/**
 * Sleep timer with smooth 10-second volume fade-out, automatic playback pause,
 * volume restoration, and persistent countdown across page reloads (`ymSleepTimerEnd`).
 */
export const sleepTimerFeature: BymFeature = {
  id: 'sleep-timer',
  name: 'Таймер сна',
  description: 'Таймер автоматической паузы с плавным затуханием громкости',
  init(ctx) {
    const removeCss = injectStyle(STYLE_ID, sleepCss);

    let endTimeMs: number | null = null;
    let tickInterval: ReturnType<typeof setInterval> | null = null;
    let restoreTimer: ReturnType<typeof setTimeout> | null = null;
    let originalVolume: number | null = null;

    const clearLoop = () => {
      if (tickInterval !== null) {
        clearInterval(tickInterval);
        tickInterval = null;
      }
    };

    const stopTimer = (restoreVolumeIfFading = true) => {
      endTimeMs = null;
      sleepRemainingMsSignal.value = 0;
      clearLoop();
      try {
        localStorage.removeItem(SLEEP_TIMER_STORAGE_KEY);
      } catch {
        // Ignore storage errors
      }
      if (restoreVolumeIfFading && originalVolume !== null) {
        setNativeVolume(originalVolume);
        originalVolume = null;
      }
    };

    const tick = () => {
      if (endTimeMs === null) {
        stopTimer(false);
        return;
      }

      const remaining = endTimeMs - Date.now();
      if (remaining > 0) {
        sleepRemainingMsSignal.value = remaining;

        if (remaining <= SLEEP_FADE_DURATION_MS) {
          if (originalVolume === null) {
            originalVolume = getNativeVolume();
          }
          setNativeVolume(calculateFadeVolume(originalVolume, remaining));
        }
        return;
      }

      // Timer expired: stop loop, pause playback, then restore original volume
      const savedVol = originalVolume;
      originalVolume = null;
      stopTimer(false);
      pauseNativePlayback();

      if (savedVol !== null) {
        if (restoreTimer !== null) clearTimeout(restoreTimer);
        restoreTimer = setTimeout(() => {
          setNativeVolume(savedVol);
          restoreTimer = null;
        }, 500);
      }
    };

    const startLoop = (targetEndMs: number) => {
      endTimeMs = targetEndMs;
      originalVolume = null;
      clearLoop();
      tick();
      tickInterval = setInterval(tick, 1000);
    };

    const startTimer = (minutes: number) => {
      const targetEndMs = Date.now() + minutes * 60_000;
      try {
        localStorage.setItem(SLEEP_TIMER_STORAGE_KEY, String(targetEndMs));
      } catch {
        // Ignore storage errors
      }
      startLoop(targetEndMs);
    };

    // Restore persisted timer if user reloaded the page while timer was running
    const savedEnd = readSavedSleepEndTime();
    if (savedEnd !== null) {
      startLoop(savedEnd);
    }

    const unmountPopover = mountPreact(
      POPOVER_ROOT_ID,
      <SleepTimerPopover onStart={startTimer} onStop={() => stopTimer(true)} />,
    );

    const unregisterNavbar = ctx.registerNavbarItem({
      id: 'sleep-timer',
      label: 'Сон',
      title: 'Таймер сна',
      order: 30,
      renderIcon: () => <ClockIcon />,
      renderLabel: () => <SleepTimerNavLabel />,
      onClick: (anchor) => {
        sleepPopoverAnchor.value = sleepPopoverAnchor.value === anchor ? null : anchor;
      },
    });

    return () => {
      sleepPopoverAnchor.value = null;
      clearLoop();
      if (restoreTimer !== null) clearTimeout(restoreTimer);
      unregisterNavbar();
      unmountPopover();
      removeCss();
    };
  },
};
