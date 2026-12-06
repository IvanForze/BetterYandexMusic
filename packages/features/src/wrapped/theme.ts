import { adjustColorBrightness, isLightHexColor, isValidHexColor } from '../themes/colors.ts';
import { type CustomThemeColors, DEFAULT_CUSTOM_COLORS, type ThemeId } from '../themes/types.ts';

export interface WrappedThemePalette {
  isLight: boolean;
  accent: string;
  accentFg: string;
  secondary: string;
  danger: string;
  positive: string;
  cardBg: string;
  axisText: string;
  gridLine: string;
  gridBaseline: string;
  crosshair: string;
  seriesColors: readonly [string, string, string, string, string, string, string];
  heatmapSwatches: readonly [string, string, string, string, string];
  cssVars: Record<string, string>;
}

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const num = Number.parseInt(full, 16);
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}

function rgba(hex: string, alpha: number): string {
  const { r, g, b } = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function buildHeatmapRamp(
  accentHex: string,
  isLight: boolean,
): readonly [string, string, string, string, string] {
  const empty = isLight ? 'rgba(0, 0, 0, 0.06)' : 'rgba(255, 255, 255, 0.05)';
  return [
    empty,
    rgba(accentHex, isLight ? 0.24 : 0.22),
    rgba(accentHex, isLight ? 0.48 : 0.46),
    rgba(accentHex, isLight ? 0.74 : 0.74),
    accentHex,
  ];
}

export function detectNativeLightMode(): boolean {
  if (typeof document === 'undefined') return false;
  const html = document.documentElement;
  const body = document.body;
  if (html?.hasAttribute('data-bym-theme')) return false;
  if (
    html?.classList.contains('ym-dark-theme') ||
    html?.classList.contains('ym-black-theme') ||
    body?.classList.contains('ym-dark-theme') ||
    body?.classList.contains('ym-black-theme')
  ) {
    return false;
  }
  if (
    html?.classList.contains('ym-light-theme') ||
    html?.classList.contains('theme-light') ||
    html?.getAttribute('data-theme') === 'light' ||
    body?.classList.contains('ym-light-theme')
  ) {
    return true;
  }
  try {
    return window.matchMedia?.('(prefers-color-scheme: light)').matches ?? false;
  } catch {
    return false;
  }
}

interface PaletteSpec {
  isLight: boolean;
  overlayBg: string;
  sidebarBg: string;
  cardBg: string;
  cardHoverBg: string;
  surfaceBg: string;
  surfaceHoverBg: string;
  border: string;
  borderStrong: string;
  text: string;
  textMuted: string;
  textDim: string;
  accent: string;
  accentHover: string;
  secondary: string;
  danger: string;
  positive: string;
  seriesColors: readonly [string, string, string, string, string, string, string];
}

function materializePalette(spec: PaletteSpec): WrappedThemePalette {
  const accentFg = isLightHexColor(spec.accent) ? '#111114' : '#ffffff';
  const gridLine = spec.isLight ? 'rgba(0, 0, 0, 0.08)' : 'rgba(255, 255, 255, 0.06)';
  const gridBaseline = spec.isLight ? 'rgba(0, 0, 0, 0.16)' : 'rgba(255, 255, 255, 0.13)';
  const crosshair = spec.isLight ? 'rgba(0, 0, 0, 0.25)' : 'rgba(255, 255, 255, 0.24)';

  return {
    isLight: spec.isLight,
    accent: spec.accent,
    accentFg,
    secondary: spec.secondary,
    danger: spec.danger,
    positive: spec.positive,
    cardBg: spec.cardBg,
    axisText: spec.textDim,
    gridLine,
    gridBaseline,
    crosshair,
    seriesColors: spec.seriesColors,
    heatmapSwatches: buildHeatmapRamp(spec.accent, spec.isLight),
    cssVars: {
      '--bym-w-overlay': spec.overlayBg,
      '--bym-w-sidebar': spec.sidebarBg,
      '--bym-w-card': spec.cardBg,
      '--bym-w-card-hover': spec.cardHoverBg,
      '--bym-w-surface': spec.surfaceBg,
      '--bym-w-surface-hover': spec.surfaceHoverBg,
      '--bym-w-border': spec.border,
      '--bym-w-border-strong': spec.borderStrong,
      '--bym-w-text': spec.text,
      '--bym-w-text-muted': spec.textMuted,
      '--bym-w-text-dim': spec.textDim,
      '--bym-w-accent': spec.accent,
      '--bym-w-accent-hover': spec.accentHover,
      '--bym-w-accent-fg': accentFg,
      '--bym-w-accent-soft': rgba(spec.accent, spec.isLight ? 0.14 : 0.12),
      '--bym-w-accent-border': rgba(spec.accent, spec.isLight ? 0.34 : 0.24),
      '--bym-w-hero-glow': rgba(spec.accent, spec.isLight ? 0.14 : 0.11),
      '--bym-w-secondary': spec.secondary,
      '--bym-w-danger': spec.danger,
      '--bym-w-positive': spec.positive,
      '--bym-w-tooltip-bg': spec.isLight ? 'rgba(255, 255, 255, 0.98)' : 'rgba(20, 20, 25, 0.98)',
      '--bym-w-tooltip-shadow': spec.isLight ? 'rgba(0, 0, 0, 0.16)' : 'rgba(0, 0, 0, 0.55)',
      '--bym-w-track-bg': spec.isLight ? 'rgba(0, 0, 0, 0.07)' : 'rgba(255, 255, 255, 0.06)',
    },
  };
}

const DARK_SERIES: readonly [string, string, string, string, string, string, string] = [
  '#ffdb4d',
  '#ff9f43',
  '#ff6b6b',
  '#a29bfe',
  '#54a0ff',
  '#1dd1a1',
  '#f368e0',
];

const LIGHT_SERIES: readonly [string, string, string, string, string, string, string] = [
  '#d49b00',
  '#e67e22',
  '#e04848',
  '#6c5ce7',
  '#2e86de',
  '#10ac84',
  '#c44569',
];

export function resolveWrappedTheme(
  themeId: ThemeId,
  customColors?: CustomThemeColors,
  nativeLight = detectNativeLightMode(),
): WrappedThemePalette {
  if (themeId === 'oled') {
    return materializePalette({
      isLight: false,
      overlayBg: 'rgba(0, 0, 0, 0.96)',
      sidebarBg: '#050507',
      cardBg: '#0c0c0f',
      cardHoverBg: '#121216',
      surfaceBg: 'rgba(255, 255, 255, 0.035)',
      surfaceHoverBg: 'rgba(255, 255, 255, 0.07)',
      border: 'rgba(255, 255, 255, 0.08)',
      borderStrong: 'rgba(255, 255, 255, 0.16)',
      text: '#ffffff',
      textMuted: 'rgba(255, 255, 255, 0.62)',
      textDim: 'rgba(255, 255, 255, 0.44)',
      accent: '#ffdb4d',
      accentHover: '#ffe370',
      secondary: '#ff9f43',
      danger: '#ff6b6b',
      positive: '#2ee5b5',
      seriesColors: DARK_SERIES,
    });
  }

  if (themeId === 'cyberpunk') {
    return materializePalette({
      isLight: false,
      overlayBg: 'rgba(13, 6, 25, 0.95)',
      sidebarBg: '#130924',
      cardBg: '#1a0e2f',
      cardHoverBg: '#22123d',
      surfaceBg: 'rgba(255, 0, 127, 0.07)',
      surfaceHoverBg: 'rgba(255, 0, 127, 0.14)',
      border: 'rgba(255, 0, 127, 0.24)',
      borderStrong: 'rgba(0, 255, 255, 0.34)',
      text: '#e8ffff',
      textMuted: 'rgba(0, 255, 255, 0.72)',
      textDim: 'rgba(0, 255, 255, 0.5)',
      accent: '#ff007f',
      accentHover: '#ff3399',
      secondary: '#00f0ff',
      danger: '#ff4d6d',
      positive: '#00f5d4',
      seriesColors: ['#ff007f', '#00f0ff', '#a855f7', '#ffdb4d', '#38bdf8', '#2ee5b5', '#fb7185'],
    });
  }

  if (themeId === 'nord') {
    return materializePalette({
      isLight: false,
      overlayBg: 'rgba(38, 44, 56, 0.96)',
      sidebarBg: '#2e3440',
      cardBg: '#363e4d',
      cardHoverBg: '#3e4758',
      surfaceBg: 'rgba(216, 222, 233, 0.05)',
      surfaceHoverBg: 'rgba(216, 222, 233, 0.1)',
      border: 'rgba(216, 222, 233, 0.11)',
      borderStrong: 'rgba(136, 192, 208, 0.34)',
      text: '#eceff4',
      textMuted: 'rgba(216, 222, 233, 0.74)',
      textDim: 'rgba(216, 222, 233, 0.52)',
      accent: '#88c0d0',
      accentHover: '#9fd0de',
      secondary: '#ebcb8b',
      danger: '#bf616a',
      positive: '#a3be8c',
      seriesColors: ['#88c0d0', '#ebcb8b', '#bf616a', '#b48ead', '#81a1c1', '#a3be8c', '#d08770'],
    });
  }

  if (themeId === 'sakura') {
    return materializePalette({
      isLight: true,
      overlayBg: 'rgba(255, 240, 245, 0.96)',
      sidebarBg: '#ffe6ef',
      cardBg: '#ffffff',
      cardHoverBg: '#fff7fa',
      surfaceBg: 'rgba(224, 33, 138, 0.05)',
      surfaceHoverBg: 'rgba(224, 33, 138, 0.1)',
      border: 'rgba(224, 33, 138, 0.16)',
      borderStrong: 'rgba(224, 33, 138, 0.32)',
      text: '#3f2e30',
      textMuted: 'rgba(63, 46, 48, 0.72)',
      textDim: 'rgba(63, 46, 48, 0.52)',
      accent: '#e0218a',
      accentHover: '#c91b7a',
      secondary: '#d97706',
      danger: '#dc2626',
      positive: '#059669',
      seriesColors: ['#e0218a', '#f59e0b', '#e11d48', '#8b5cf6', '#3b82f6', '#10b981', '#ec4899'],
    });
  }

  if (themeId === 'custom') {
    const colors = customColors ?? DEFAULT_CUSTOM_COLORS;
    const bg = isValidHexColor(colors.bg) ? colors.bg : DEFAULT_CUSTOM_COLORS.bg;
    const accent = isValidHexColor(colors.accent) ? colors.accent : DEFAULT_CUSTOM_COLORS.accent;
    const text = isValidHexColor(colors.text) ? colors.text : DEFAULT_CUSTOM_COLORS.text;
    const isLight = isLightHexColor(bg);
    const cardBg = isLight ? '#ffffff' : adjustColorBrightness(bg, 10);
    const sidebarBg = adjustColorBrightness(bg, isLight ? -6 : 4);
    const cardHoverBg = isLight ? adjustColorBrightness(bg, -3) : adjustColorBrightness(bg, 16);
    const baseSeries = isLight ? LIGHT_SERIES : DARK_SERIES;

    return materializePalette({
      isLight,
      overlayBg: rgba(bg, 0.96),
      sidebarBg,
      cardBg,
      cardHoverBg,
      surfaceBg: isLight ? 'rgba(0, 0, 0, 0.04)' : 'rgba(255, 255, 255, 0.04)',
      surfaceHoverBg: isLight ? 'rgba(0, 0, 0, 0.08)' : 'rgba(255, 255, 255, 0.08)',
      border: isLight ? 'rgba(0, 0, 0, 0.1)' : 'rgba(255, 255, 255, 0.09)',
      borderStrong: isLight ? 'rgba(0, 0, 0, 0.2)' : 'rgba(255, 255, 255, 0.18)',
      text,
      textMuted: rgba(text, 0.72),
      textDim: rgba(text, 0.5),
      accent,
      accentHover: adjustColorBrightness(accent, isLightHexColor(accent) ? -10 : 12),
      secondary: baseSeries[1],
      danger: isLight ? '#dc2626' : '#ff6b6b',
      positive: isLight ? '#059669' : '#2ee5b5',
      seriesColors: [
        accent,
        baseSeries[1],
        baseSeries[2],
        baseSeries[3],
        baseSeries[4],
        baseSeries[5],
        baseSeries[6],
      ],
    });
  }

  // Default Yandex Music Light theme
  if (nativeLight) {
    return materializePalette({
      isLight: true,
      overlayBg: 'rgba(244, 245, 247, 0.96)',
      sidebarBg: '#ffffff',
      cardBg: '#ffffff',
      cardHoverBg: '#fafafa',
      surfaceBg: 'rgba(0, 0, 0, 0.035)',
      surfaceHoverBg: 'rgba(0, 0, 0, 0.07)',
      border: 'rgba(0, 0, 0, 0.08)',
      borderStrong: 'rgba(0, 0, 0, 0.16)',
      text: '#141418',
      textMuted: 'rgba(20, 20, 24, 0.65)',
      textDim: 'rgba(20, 20, 24, 0.48)',
      accent: '#d49b00',
      accentHover: '#bf8b00',
      secondary: '#e67e22',
      danger: '#dc2626',
      positive: '#059669',
      seriesColors: LIGHT_SERIES,
    });
  }

  // Default Yandex Music Dark theme
  return materializePalette({
    isLight: false,
    overlayBg: 'rgba(11, 11, 14, 0.94)',
    sidebarBg: 'rgba(17, 17, 21, 0.94)',
    cardBg: '#16161b',
    cardHoverBg: '#1b1b22',
    surfaceBg: 'rgba(255, 255, 255, 0.03)',
    surfaceHoverBg: 'rgba(255, 255, 255, 0.065)',
    border: 'rgba(255, 255, 255, 0.075)',
    borderStrong: 'rgba(255, 255, 255, 0.16)',
    text: '#f4f4f6',
    textMuted: 'rgba(255, 255, 255, 0.62)',
    textDim: 'rgba(255, 255, 255, 0.46)',
    accent: '#ffdb4d',
    accentHover: '#ffe370',
    secondary: '#ff9f43',
    danger: '#ff6b6b',
    positive: '#2ee5b5',
    seriesColors: DARK_SERIES,
  });
}
