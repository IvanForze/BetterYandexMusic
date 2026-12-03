import { beforeEach, describe, expect, it } from 'vitest';
import {
  SCALE_LEGACY_STORAGE_KEY,
  SCALE_STORAGE_KEY,
  clampScale,
  persistScale,
  readSavedScale,
} from './state.ts';

describe('scale-changer state', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('clamps and rounds scale values to valid bounds', () => {
    expect(clampScale(0.1)).toBe(0.4);
    expect(clampScale(3.5)).toBe(2.0);
    expect(clampScale(1.1500000001)).toBe(1.15);
    expect(clampScale(Number.NaN)).toBe(1.0);
  });

  it('reads legacy key and persists both primary and legacy keys', () => {
    localStorage.setItem(SCALE_LEGACY_STORAGE_KEY, '1.25');
    expect(readSavedScale()).toBe(1.25);

    persistScale(0.9);
    expect(localStorage.getItem(SCALE_STORAGE_KEY)).toBe('0.9');
    expect(localStorage.getItem(SCALE_LEGACY_STORAGE_KEY)).toBe('0.9');
    expect(readSavedScale()).toBe(0.9);
  });
});
