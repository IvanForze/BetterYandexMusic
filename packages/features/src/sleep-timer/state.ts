import { signal } from '@preact/signals';

export const SLEEP_TIMER_STORAGE_KEY = 'ymSleepTimerEnd';
export const SLEEP_FADE_DURATION_MS = 10_000;
export const SLEEP_PRESETS = [
  { minutes: 15, label: '15 мин' },
  { minutes: 30, label: '30 мин' },
  { minutes: 45, label: '45 мин' },
  { minutes: 60, label: '1 час' },
] as const;

export const sleepRemainingMsSignal = signal<number>(0);
export const sleepPopoverAnchor = signal<HTMLElement | null>(null);

export function formatCountdown(remainingMs: number): string {
  const safe = Math.max(0, remainingMs);
  const minutes = Math.floor(safe / 60_000);
  const seconds = Math.floor((safe % 60_000) / 1000);
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

export function formatStatusText(remainingMs: number): string {
  if (remainingMs <= 0) return 'Таймер выключен';
  const minutes = Math.floor(remainingMs / 60_000);
  const seconds = Math.floor((remainingMs % 60_000) / 1000);
  return `Осталось: ${minutes}м ${seconds}с`;
}

export function calculateFadeVolume(originalVolume: number, remainingMs: number): number {
  if (remainingMs >= SLEEP_FADE_DURATION_MS) return originalVolume;
  if (remainingMs <= 0) return 0;
  const progress = remainingMs / SLEEP_FADE_DURATION_MS;
  return Math.max(0, Math.min(1, originalVolume * progress));
}

export function readSavedSleepEndTime(): number | null {
  try {
    const raw = localStorage.getItem(SLEEP_TIMER_STORAGE_KEY);
    if (!raw) return null;
    const parsed = Number.parseInt(raw, 10);
    return Number.isFinite(parsed) && parsed > Date.now() ? parsed : null;
  } catch {
    return null;
  }
}
