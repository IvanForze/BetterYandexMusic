import { signal } from '@preact/signals';

export const SCALE_STORAGE_KEY = 'ym-interface-scale';
export const SCALE_LEGACY_STORAGE_KEY = 'scale-changer/savedScale';
export const MIN_SCALE = 0.4;
export const MAX_SCALE = 2.0;
export const SCALE_STEP = 0.05;
export const SCALE_PRESETS = [0.8, 0.9, 1.0, 1.1, 1.25] as const;

export function clampScale(value: number): number {
  if (!Number.isFinite(value)) return 1.0;
  const rounded = Math.round(value * 100) / 100;
  return Math.min(MAX_SCALE, Math.max(MIN_SCALE, rounded));
}

export function readSavedScale(): number {
  try {
    const raw =
      localStorage.getItem(SCALE_STORAGE_KEY) ?? localStorage.getItem(SCALE_LEGACY_STORAGE_KEY);
    if (raw !== null) {
      const parsed = Number.parseFloat(raw);
      if (Number.isFinite(parsed) && parsed >= MIN_SCALE && parsed <= MAX_SCALE) {
        return clampScale(parsed);
      }
    }
  } catch {
    // Ignore storage access errors
  }
  return 1.0;
}

export function persistScale(scale: number): void {
  try {
    const str = String(scale);
    localStorage.setItem(SCALE_STORAGE_KEY, str);
    localStorage.setItem(SCALE_LEGACY_STORAGE_KEY, str);
  } catch {
    // Ignore storage access errors
  }
}

export const scaleSignal = signal<number>(1.0);
export const scaleToastVisible = signal<boolean>(false);
