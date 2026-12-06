import { signal } from '@preact/signals';
import type {
  LandingFeedData,
  LandingTab,
  VibeContextMenuState,
  VibeDesignMode,
  WheelCategory,
  WheelItem,
} from './types.ts';

// Exact legacy localStorage keys preserved 1-to-1
export const VIBE_MODE_STORAGE_KEY = 'ymVibeDesignMode';
export const WHEEL_ITEMS_STORAGE_KEY = 'ymLastWheelItems';

const NON_VIBE_PREFIXES = [
  '/landing',
  '/album',
  '/artist',
  '/users',
  '/playlist',
  '/genre',
  '/chart',
  '/radio',
  '/search',
  '/settings',
] as const;

export function isVibeDesignMode(val: unknown): val is VibeDesignMode {
  return (
    val === 'default' || val === 'no_wheel' || val === 'vibe_with_landing' || val === 'classic'
  );
}

export function readVibeDesignMode(): VibeDesignMode {
  try {
    const raw = localStorage.getItem(VIBE_MODE_STORAGE_KEY);
    if (isVibeDesignMode(raw)) return raw;
  } catch {
    // Ignore storage errors
  }
  return 'default';
}

export function saveVibeDesignMode(mode: VibeDesignMode): void {
  vibeDesignModeSignal.value = mode;
  try {
    localStorage.setItem(VIBE_MODE_STORAGE_KEY, mode);
  } catch {
    // Ignore storage errors
  }
}

export function readCachedWheelItems(): WheelItem[] {
  try {
    const raw = localStorage.getItem(WHEEL_ITEMS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (Array.isArray(parsed)) {
      return parsed.filter(
        (item): item is WheelItem =>
          typeof item === 'object' && item !== null && typeof (item as WheelItem).name === 'string',
      );
    }
  } catch {
    // Ignore parse/storage errors
  }
  return [];
}

export function saveCachedWheelItems(items: WheelItem[]): void {
  wheelItemsSignal.value = items;
  try {
    localStorage.setItem(WHEEL_ITEMS_STORAGE_KEY, JSON.stringify(items));
  } catch {
    // Ignore storage errors
  }
}

export function isTargetVibePage(pathname = window.location.pathname): boolean {
  const p = pathname || '';
  if (NON_VIBE_PREFIXES.some((prefix) => p.startsWith(prefix))) {
    return false;
  }
  return p === '/' || p === '' || p.startsWith('/vibe');
}

export function normalizeWheelItem(raw: Record<string, unknown>, idx: number): WheelItem {
  const data = (raw.data as Record<string, unknown> | undefined) ?? {};
  const wave = (data.wave as Record<string, unknown> | undefined) ?? {};
  const agent = (data.agent as Record<string, unknown> | undefined) ?? {};
  const cover = (agent.cover as Record<string, unknown> | undefined) ?? {};

  const rawUri = typeof cover.uri === 'string' ? cover.uri : '';
  let coverUrl = '';
  if (rawUri) {
    coverUrl = rawUri.startsWith('http') ? rawUri : `https://${rawUri}`;
    coverUrl = coverUrl.replace('%%', '100x100');
  }

  const id = typeof raw.id === 'string' && raw.id ? raw.id : `wheel-item-${idx}`;
  const name = typeof wave.name === 'string' && wave.name ? wave.name : 'Моя волна';
  const desc = typeof wave.description === 'string' ? wave.description : '';

  let category: WheelItem['category'] = 'other';
  if (desc.includes('настроению') || id.includes('mood:')) {
    category = 'mood';
  } else if (desc.includes('жанру') || id.includes('genre:') || id.includes('micro-genre:')) {
    category = 'genre';
  } else if (desc.includes('артиста') || id.includes('artist:')) {
    category = 'artist';
  } else if (desc.includes('характеру') || id.includes('diversity:')) {
    category = 'character';
  } else if (id === 'user:onyourwave' || name.includes('привычному')) {
    category = 'main';
  }

  const seeds = Array.isArray(wave.seeds) ? wave.seeds.map(String) : [];

  return {
    id,
    index: idx,
    name,
    description: desc || 'Моя волна',
    category,
    color: typeof cover.color === 'string' && cover.color ? cover.color : '#ffdb4d',
    coverUrl,
    seeds,
  };
}

export function formatYandexImg(uri: string | undefined, size = '400x400'): string {
  if (!uri) return '';
  let url = String(uri).trim();
  if (!url) return '';
  if (!url.startsWith('http://') && !url.startsWith('https://')) {
    url = `https://${url}`;
  }
  if (url.includes('mixes.covers')) {
    return url.replace('%%', size);
  }
  if (url.includes('get-music-misc')) {
    const miscSize = size.startsWith('m') ? size : size.includes('x') ? size : 'm400x400';
    return url.replace('%%', miscSize);
  }
  return url.replace('%%', size);
}

export function hexToRgb(hex: string | undefined): { r: number; g: number; b: number } {
  if (!hex || typeof hex !== 'string') return { r: 32, g: 32, b: 32 };
  let h = hex.replace('#', '').trim();
  if (h.length === 3) {
    h = h
      .split('')
      .map((c) => c + c)
      .join('');
  }
  if (h.length !== 6) return { r: 32, g: 32, b: 32 };
  return {
    r: Number.parseInt(h.slice(0, 2), 16) || 0,
    g: Number.parseInt(h.slice(2, 4), 16) || 0,
    b: Number.parseInt(h.slice(4, 6), 16) || 0,
  };
}

export function rgbToHsl(
  rIn: number,
  gIn: number,
  bIn: number,
): { h: number; s: number; l: number } {
  const r = rIn / 255;
  const g = gIn / 255;
  const b = bIn / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  let h = 0;
  let s = 0;
  const l = (max + min) / 2;

  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === r) {
      h = (g - b) / d + (g < b ? 6 : 0);
    } else if (max === g) {
      h = (b - r) / d + 2;
    } else {
      h = (r - g) / d + 4;
    }
    h /= 6;
  }

  return {
    h: Math.round(h * 360),
    s: Math.round(s * 1000) / 10,
    l: Math.round(l * 1000) / 10,
  };
}

export function formatDurationMs(durationMs: number | undefined): string {
  const totalSeconds = Math.max(0, Math.floor((durationMs ?? 0) / 1000));
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function formatAriaDuration(durationMs: number | undefined): string {
  const totalSeconds = Math.max(0, Math.floor((durationMs ?? 0) / 1000));
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return ` ${m} мин, ${s} сек.`;
}

const MONTHS_GENITIVE_RU = [
  'января',
  'февраля',
  'марта',
  'апреля',
  'мая',
  'июня',
  'июля',
  'августа',
  'сентября',
  'октября',
  'ноября',
  'декабря',
] as const;

export function formatRuDayMonth(isoDate: string | undefined): string {
  if (!isoDate) return '';
  try {
    const datePart = String(isoDate).split('T')[0] ?? '';
    const parts = datePart.split('-');
    if (parts.length === 3) {
      const day = Number.parseInt(parts[2] ?? '', 10);
      const monthIdx = Number.parseInt(parts[1] ?? '', 10) - 1;
      const month = MONTHS_GENITIVE_RU[monthIdx] ?? '';
      if (Number.isFinite(day) && month) return `${day} ${month}`;
    }
    const d = new Date(isoDate);
    if (Number.isNaN(d.getTime())) return '';
    return `${d.getDate()} ${MONTHS_GENITIVE_RU[d.getMonth()] ?? ''}`.trim();
  } catch {
    return '';
  }
}

export function createEmptyLandingFeedData(): LandingFeedData {
  return {
    likesHistory: null,
    mixesWaves: [],
    waves: [],
    inStyle: [],
    newReleases: [],
    concerts: [],
    premiere: null,
    albumsMonth: [],
    mixesMusic: [],
    chart: [],
    editorialCompilations: {},
    timestamp: 0,
  };
}

// Reactive Preact Signals
export const vibeDesignModeSignal = signal<VibeDesignMode>(readVibeDesignMode());
export const wheelItemsSignal = signal<WheelItem[]>(readCachedWheelItems());
export const vibePopoverAnchorSignal = signal<HTMLElement | null>(null);
export const vibePopoverCategorySignal = signal<WheelCategory>('all');

export const activeLandingTabSignal = signal<LandingTab>('for_you');
export const activeAiCategorySignal = signal<string>('mix');
export const activeWavesCategorySignal = signal<string>('mix');
export const activeInStyleArtistIdSignal = signal<string | null>(null);

export const landingFeedDataSignal = signal<LandingFeedData>(createEmptyLandingFeedData());
export const contextMenuSignal = signal<VibeContextMenuState | null>(null);
export const vibeToastSignal = signal<{ visible: boolean; message: string }>({
  visible: false,
  message: '',
});
export const vibeSyncTickSignal = signal<number>(0);

let vibeToastTimer: ReturnType<typeof setTimeout> | null = null;

export function showVibeToast(message: string): void {
  vibeToastSignal.value = { visible: true, message };
  if (vibeToastTimer) clearTimeout(vibeToastTimer);
  vibeToastTimer = setTimeout(() => {
    vibeToastSignal.value = { ...vibeToastSignal.value, visible: false };
    vibeToastTimer = null;
  }, 2200);
}

export function bumpVibeSyncTick(): void {
  vibeSyncTickSignal.value = vibeSyncTickSignal.value + 1;
}

export function resetVibeTransientState(): void {
  if (vibeToastTimer) {
    clearTimeout(vibeToastTimer);
    vibeToastTimer = null;
  }
  vibePopoverAnchorSignal.value = null;
  contextMenuSignal.value = null;
  vibeToastSignal.value = { visible: false, message: '' };
}
