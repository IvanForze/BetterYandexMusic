// @vitest-environment happy-dom
import { type ComponentChild, h, render } from 'preact';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ActivityHeatmap } from './ActivityHeatmap.tsx';
import {
  ArtistBubblePack,
  CollaborationGraph,
  TasteEvolutionChart,
  TasteRadarChart,
} from './AdvancedCharts.tsx';
import { AreaLineChart, BarChart, DonutChart } from './Charts.tsx';
import { resolveWrappedTheme } from './theme.ts';
import type { WrappedStats } from './types.ts';

function mount(vnode: ComponentChild): HTMLDivElement {
  const container = document.createElement('div');
  document.body.appendChild(container);
  render(vnode, container);
  return container;
}

describe('Wrapped responsive charts', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('adapts AreaLineChart SVG dimensions (width & height) and X-axis stride without dipping below baseline', async () => {
    const callbacks: ResizeObserverCallback[] = [];
    const OriginalResizeObserver = globalThis.ResizeObserver;

    class MockResizeObserver implements ResizeObserver {
      constructor(cb: ResizeObserverCallback) {
        callbacks.push(cb);
      }
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    }

    globalThis.ResizeObserver = MockResizeObserver;

    try {
      const labels = Array.from({ length: 24 }, (_, i) => `${String(i).padStart(2, '0')}:00`);
      const values = labels.map((_, i) => (i === 12 ? 42 : 0));

      const root = mount(
        h(AreaLineChart, {
          labels,
          values,
          strokeColor: '#ffdb4d',
          gradientId: 'test-grad',
          unitLabel: 'тр.',
          xLabelStep: 3,
        }),
      );

      expect(callbacks.length).toBeGreaterThan(0);

      // Simulate narrow mobile width (280x200)
      for (const cb of callbacks) {
        cb(
          [{ contentRect: { width: 280, height: 200 } } as ResizeObserverEntry],
          {} as ResizeObserver,
        );
      }
      await new Promise((resolve) => setTimeout(resolve, 15));

      const svg = root.querySelector('svg');
      expect(svg).not.toBeNull();
      expect(svg?.getAttribute('viewBox')).toBe('0 0 280 200');

      // X-axis labels at y = height - 8 = 192 should be thinned out for 280px width
      const xLabels = Array.from(svg?.querySelectorAll('text') ?? []).filter(
        (el) => el.getAttribute('y') === '192',
      );
      expect(xLabels.length).toBeGreaterThanOrEqual(2);
      expect(xLabels.length).toBeLessThanOrEqual(6);

      // Monotone path control points must never dip below baseline (padTop + plotH = 16 + 156 = 172)
      const strokePath = svg?.querySelector('path[fill="none"]');
      const d = strokePath?.getAttribute('d') ?? '';
      expect(d.length).toBeGreaterThan(0);
      const yCoords = Array.from(d.matchAll(/(?:[MLC]|,)\s*[-\d.]+\s+([-\d.]+)/g)).map((m) =>
        Number(m[1]),
      );
      for (const y of yCoords) {
        expect(y).toBeLessThanOrEqual(172.1);
        expect(y).toBeGreaterThanOrEqual(15.9);
      }

      // Simulate taller desktop card (480x360) — chart fills vertical space
      for (const cb of callbacks) {
        cb(
          [{ contentRect: { width: 480, height: 360 } } as ResizeObserverEntry],
          {} as ResizeObserver,
        );
      }
      await new Promise((resolve) => setTimeout(resolve, 15));
      expect(svg?.getAttribute('viewBox')).toBe('0 0 480 360');
    } finally {
      globalThis.ResizeObserver = OriginalResizeObserver;
    }
  });

  it('wraps ActivityHeatmap into 2 rows on medium widths and 4 rows on narrow widths', async () => {
    const callbacks: ResizeObserverCallback[] = [];
    const OriginalResizeObserver = globalThis.ResizeObserver;

    class MockResizeObserver implements ResizeObserver {
      constructor(cb: ResizeObserverCallback) {
        callbacks.push(cb);
      }
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    }

    globalThis.ResizeObserver = MockResizeObserver;

    const emptyStats = {
      dailyListens: {},
      dailyListensDuration: {},
      dailyTopTrack: {},
    } as WrappedStats;

    try {
      const root = mount(h(ActivityHeatmap, { stats: emptyStats }));
      expect(root.querySelectorAll('.bym-heatmap-grid')).toHaveLength(1);

      // Medium width (520px) -> 2 clean rows
      for (const cb of callbacks) {
        cb(
          [{ contentRect: { width: 520, height: 140 } } as ResizeObserverEntry],
          {} as ResizeObserver,
        );
      }
      await new Promise((resolve) => setTimeout(resolve, 15));
      expect(root.querySelectorAll('.bym-heatmap-grid')).toHaveLength(2);

      // Narrow width (320px) -> 4 quarterly rows
      for (const cb of callbacks) {
        cb(
          [{ contentRect: { width: 320, height: 140 } } as ResizeObserverEntry],
          {} as ResizeObserver,
        );
      }
      await new Promise((resolve) => setTimeout(resolve, 15));
      expect(root.querySelectorAll('.bym-heatmap-grid')).toHaveLength(4);
    } finally {
      globalThis.ResizeObserver = OriginalResizeObserver;
    }
  });

  it('renders DonutChart with percentage shares and legend rows', () => {
    const root = mount(
      h(DonutChart, {
        slices: [
          { label: 'Artist A', value: 75, color: '#ffdb4d' },
          { label: 'Artist B', value: 25, color: '#ff9f43' },
        ],
        unitLabel: 'мин.',
      }),
    );

    expect(root.querySelector('.bym-donut-center-value')?.textContent).toBe('100');
    const pcts = Array.from(root.querySelectorAll('.bym-donut-legend-pct')).map(
      (el) => el.textContent,
    );
    expect(pcts).toEqual(['75%', '25%']);
  });

  it('renders BarChart cleanly in both horizontal and vertical modes', () => {
    const hRoot = mount(
      h(BarChart, {
        items: [
          { label: 'Очень длинное название жанра электроника', value: 18 },
          { label: 'Инди', value: 9 },
        ],
        barColor: '#ffdb4d',
        horizontal: true,
        unitLabel: 'тр.',
      }),
    );

    expect(hRoot.querySelectorAll('.bym-hbar-item')).toHaveLength(2);
    expect(hRoot.querySelector('.bym-hbar-val')?.textContent).toBe('18 тр.');

    const vRoot = mount(
      h(BarChart, {
        items: [
          { label: 'Пн', value: 4 },
          { label: 'Вт', value: 12 },
        ],
        barColor: '#ff9f43',
        unitLabel: 'тр.',
      }),
    );

    expect(vRoot.querySelectorAll('.bym-vbar-col')).toHaveLength(2);
  });

  it('renders TasteRadarChart, TasteEvolutionChart, ArtistBubblePack, and CollaborationGraph', () => {
    const onOpenArtist = vi.fn();

    const radarRoot = mount(
      h(TasteRadarChart, {
        axes: [
          { key: 'novelty', label: 'Новизна', value: 70, detail: '7 из 10' },
          { key: 'loyalty', label: 'Верность', value: 50, detail: '50%' },
          { key: 'freshness', label: 'Свежесть', value: 85, detail: '2024' },
          { key: 'night', label: 'Ночь', value: 40, detail: '40%' },
          { key: 'diversity', label: 'Жанры', value: 60, detail: '5 жанров' },
          { key: 'explicit', label: 'Explicit', value: 30, detail: '30%' },
        ],
      }),
    );
    expect(radarRoot.querySelector('svg polygon[stroke-width="2"]')).not.toBeNull();

    const evoRoot = mount(
      h(TasteEvolutionChart, {
        data: {
          genres: [
            {
              id: 'pop',
              label: 'Поп-музыка',
              color: '#ffdb4d',
              values: [0, 2, 4, 3, 1, 0, 0, 0, 2, 5, 6, 4],
              ranks: [null, 1, 1, 1, 2, null, null, null, 1, 1, 1, 1],
            },
            {
              id: 'rock',
              label: 'Рок',
              color: '#ff6b6b',
              values: [1, 1, 2, 1, 3, 2, 0, 0, 1, 2, 3, 2],
              ranks: [1, 2, 2, 2, 1, 1, null, null, 2, 2, 2, 2],
            },
          ],
          artists: [],
        },
      }),
    );
    expect(evoRoot.querySelectorAll('.bym-evo-svg path').length).toBeGreaterThanOrEqual(2);

    const bubbleRoot = mount(
      h(ArtistBubblePack, {
        artists: [
          { artist: { id: 'a1', name: 'Alpha', cover: '' }, duration: 600, count: 3 },
          { artist: { id: 'a2', name: 'Beta', cover: '' }, duration: 300, count: 2 },
        ],
        onOpenArtist,
      }),
    );
    expect(bubbleRoot.querySelectorAll('.bym-bubble-svg clipPath')).toHaveLength(2);

    const collabRoot = mount(
      h(CollaborationGraph, {
        stats: {
          pairs: [
            {
              artistA: { id: 'a1', name: 'Alpha', cover: '' },
              artistB: { id: 'a2', name: 'Beta', cover: '' },
              sharedTracks: 2,
              listens: 5,
            },
          ],
          nodes: [
            { artist: { id: 'a1', name: 'Alpha', cover: '' }, weight: 5 },
            { artist: { id: 'a2', name: 'Beta', cover: '' }, weight: 5 },
          ],
        },
        onOpenArtist,
      }),
    );
    expect(collabRoot.querySelectorAll('.bym-collab-row')).toHaveLength(1);
    const firstBtn = collabRoot.querySelector<HTMLButtonElement>('.bym-wrapped-link-btn');
    firstBtn?.click();
    expect(onOpenArtist).toHaveBeenCalledWith('a1');
  });

  it('resolves high-contrast WrappedThemePalette across presets, native light, and custom themes', () => {
    const darkDef = resolveWrappedTheme('default', undefined, false);
    expect(darkDef.isLight).toBe(false);
    expect(darkDef.accent).toBe('#ffdb4d');
    expect(darkDef.accentFg).toBe('#111114');

    const lightDef = resolveWrappedTheme('default', undefined, true);
    expect(lightDef.isLight).toBe(true);
    expect(lightDef.cardBg).toBe('#ffffff');

    const oled = resolveWrappedTheme('oled');
    expect(oled.isLight).toBe(false);
    expect(oled.cssVars['--bym-w-overlay']).toContain('0, 0, 0');

    const cyber = resolveWrappedTheme('cyberpunk');
    expect(cyber.accent).toBe('#ff007f');
    expect(cyber.accentFg).toBe('#ffffff');

    const sakura = resolveWrappedTheme('sakura');
    expect(sakura.isLight).toBe(true);
    expect(sakura.accentFg).toBe('#ffffff');

    const customLight = resolveWrappedTheme('custom', {
      bg: '#f8fafc',
      accent: '#1d4ed8',
      text: '#0f172a',
    });
    expect(customLight.isLight).toBe(true);
    expect(customLight.accent).toBe('#1d4ed8');
    expect(customLight.accentFg).toBe('#ffffff');
    expect(customLight.heatmapSwatches).toHaveLength(5);
  });
});
