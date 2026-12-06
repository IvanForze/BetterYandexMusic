import { beforeEach, describe, expect, it } from 'vitest';
import {
  VIBE_MODE_STORAGE_KEY,
  WHEEL_ITEMS_STORAGE_KEY,
  formatAriaDuration,
  formatDurationMs,
  formatRuDayMonth,
  formatYandexImg,
  hexToRgb,
  isTargetVibePage,
  normalizeWheelItem,
  readCachedWheelItems,
  readVibeDesignMode,
  rgbToHsl,
  saveVibeDesignMode,
  vibeDesignModeSignal,
  wheelItemsSignal,
} from './state.ts';
import { inspectWheelResponse } from './wheel.ts';

describe('vibe/state', () => {
  beforeEach(() => {
    localStorage.clear();
    vibeDesignModeSignal.value = 'default';
    wheelItemsSignal.value = [];
  });

  describe('isTargetVibePage', () => {
    it('returns true for homepage and /vibe routes', () => {
      expect(isTargetVibePage('/')).toBe(true);
      expect(isTargetVibePage('')).toBe(true);
      expect(isTargetVibePage('/vibe')).toBe(true);
      expect(isTargetVibePage('/vibe/mood')).toBe(true);
    });

    it('returns false for non-vibe routes', () => {
      expect(isTargetVibePage('/landing/main')).toBe(false);
      expect(isTargetVibePage('/album')).toBe(false);
      expect(isTargetVibePage('/artist')).toBe(false);
      expect(isTargetVibePage('/playlists')).toBe(false);
      expect(isTargetVibePage('/settings')).toBe(false);
      expect(isTargetVibePage('/chart')).toBe(false);
      expect(isTargetVibePage('/search')).toBe(false);
      expect(isTargetVibePage('/users/123')).toBe(false);
    });
  });

  describe('mode storage compatibility', () => {
    it('persists mode under legacy ymVibeDesignMode key', () => {
      expect(readVibeDesignMode()).toBe('default');
      saveVibeDesignMode('vibe_with_landing');
      expect(localStorage.getItem(VIBE_MODE_STORAGE_KEY)).toBe('vibe_with_landing');
      expect(vibeDesignModeSignal.value).toBe('vibe_with_landing');
      expect(readVibeDesignMode()).toBe('vibe_with_landing');
    });

    it('falls back to default for unrecognized values', () => {
      localStorage.setItem(VIBE_MODE_STORAGE_KEY, 'unknown_mode');
      expect(readVibeDesignMode()).toBe('default');
    });
  });

  describe('normalizeWheelItem & inspectWheelResponse', () => {
    it('categorizes wheel items and formats cover URLs', () => {
      const moodItem = normalizeWheelItem(
        {
          id: 'mood:happy',
          data: {
            wave: { name: 'Радостное', description: 'По настроению', seeds: ['mood:happy'] },
            agent: { cover: { uri: 'avatars.yandex.net/get-music/1/%%', color: '#112233' } },
          },
        },
        0,
      );
      expect(moodItem.category).toBe('mood');
      expect(moodItem.coverUrl).toBe('https://avatars.yandex.net/get-music/1/100x100');
      expect(moodItem.color).toBe('#112233');
      expect(moodItem.seeds).toEqual(['mood:happy']);

      const genreItem = normalizeWheelItem(
        { id: 'genre:rock', data: { wave: { name: 'Рок', description: 'По жанру' } } },
        1,
      );
      expect(genreItem.category).toBe('genre');

      const artistItem = normalizeWheelItem(
        { id: 'artist:42', data: { wave: { name: 'Артист', description: 'По артисту' } } },
        2,
      );
      expect(artistItem.category).toBe('artist');

      const charItem = normalizeWheelItem(
        {
          id: 'diversity:discover',
          data: { wave: { name: 'Незнакомое', description: 'По характеру' } },
        },
        3,
      );
      expect(charItem.category).toBe('character');

      const mainItem = normalizeWheelItem(
        { id: 'user:onyourwave', data: { wave: { name: 'По привычному' } } },
        4,
      );
      expect(mainItem.category).toBe('main');
    });

    it('captures /wheel/new responses into legacy ymLastWheelItems storage', () => {
      expect(inspectWheelResponse('/other/endpoint', { items: [] })).toBeNull();

      const items = inspectWheelResponse('https://api.music.yandex.ru/rotor/wheel/new', {
        items: [
          {
            id: 'genre:indie',
            data: { wave: { name: 'Инди', description: 'По жанру', seeds: ['genre:indie'] } },
          },
        ],
      });
      expect(items).toHaveLength(1);
      expect(items?.[0]?.name).toBe('Инди');
      expect(localStorage.getItem(WHEEL_ITEMS_STORAGE_KEY)).toContain('Инди');
      expect(readCachedWheelItems()).toHaveLength(1);
    });
  });

  describe('formatting helpers', () => {
    it('formats Yandex image templates across CDN variants', () => {
      expect(formatYandexImg('', '100x100')).toBe('');
      expect(formatYandexImg('avatars.yandex.net/get-music-content/1/%%', '200x200')).toBe(
        'https://avatars.yandex.net/get-music-content/1/200x200',
      );
      expect(
        formatYandexImg('https://avatars.mds.yandex.net/get-music-misc/1/%%', 'm400x400'),
      ).toBe('https://avatars.mds.yandex.net/get-music-misc/1/m400x400');
    });

    it('converts hex to RGB and HSL safely', () => {
      expect(hexToRgb('#ff8000')).toEqual({ r: 255, g: 128, b: 0 });
      expect(hexToRgb('#fff')).toEqual({ r: 255, g: 255, b: 255 });
      expect(hexToRgb('invalid')).toEqual({ r: 32, g: 32, b: 32 });
      expect(rgbToHsl(255, 0, 0)).toEqual({ h: 0, s: 100, l: 50 });
    });

    it('formats durations and Russian dates', () => {
      expect(formatDurationMs(185_000)).toBe('03:05');
      expect(formatDurationMs(0)).toBe('00:00');
      expect(formatAriaDuration(125_000)).toBe(' 2 мин, 5 сек.');
      expect(formatRuDayMonth('2026-04-09T00:00:00Z')).toBe('9 апреля');
      expect(formatRuDayMonth('')).toBe('');
    });
  });
});
