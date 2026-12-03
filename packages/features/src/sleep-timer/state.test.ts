import { describe, expect, it } from 'vitest';
import { calculateFadeVolume, formatCountdown, formatStatusText } from './state.ts';

describe('sleep-timer helpers', () => {
  it('formats countdown and status strings', () => {
    expect(formatCountdown(905_000)).toBe('15:05');
    expect(formatCountdown(59_000)).toBe('00:59');
    expect(formatCountdown(-100)).toBe('00:00');

    expect(formatStatusText(0)).toBe('Таймер выключен');
    expect(formatStatusText(905_000)).toBe('Осталось: 15м 5с');
  });

  it('fades volume linearly during the final 10 seconds', () => {
    expect(calculateFadeVolume(0.8, 15_000)).toBe(0.8);
    expect(calculateFadeVolume(0.8, 5_000)).toBeCloseTo(0.4, 5);
    expect(calculateFadeVolume(0.8, 0)).toBe(0);
  });
});
