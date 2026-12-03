import { injectStyle } from '@bym/ui';
import { signal } from '@preact/signals';
import { isValidHexColor } from './colors.ts';
import { buildThemeCss } from './presets.ts';
import { type CustomThemeColors, DEFAULT_CUSTOM_COLORS, type ThemeId, isThemeId } from './types.ts';

export const THEME_STYLE_ID = 'ym-theme-styles';
export const THEME_STORAGE_KEY = 'ymActiveTheme';
export const CUSTOM_COLORS_STORAGE_KEY = 'ymCustomThemeColors';

export const activeThemeSignal = signal<ThemeId>('default');
export const customColorsSignal = signal<CustomThemeColors>({ ...DEFAULT_CUSTOM_COLORS });
export const themePopoverAnchor = signal<HTMLElement | null>(null);

export function normalizeCustomColors(raw: unknown): CustomThemeColors {
  let obj: unknown = raw;
  if (typeof raw === 'string') {
    try {
      obj = JSON.parse(raw);
    } catch {
      return { ...DEFAULT_CUSTOM_COLORS };
    }
  }
  if (!obj || typeof obj !== 'object') {
    return { ...DEFAULT_CUSTOM_COLORS };
  }
  const rec = obj as Partial<CustomThemeColors>;
  return {
    bg: isValidHexColor(rec.bg) ? rec.bg : DEFAULT_CUSTOM_COLORS.bg,
    accent: isValidHexColor(rec.accent) ? rec.accent : DEFAULT_CUSTOM_COLORS.accent,
    text: isValidHexColor(rec.text) ? rec.text : DEFAULT_CUSTOM_COLORS.text,
  };
}

export function readLocalTheme(): { theme: ThemeId; colors: CustomThemeColors } {
  let theme: ThemeId = 'default';
  let colors: CustomThemeColors = { ...DEFAULT_CUSTOM_COLORS };
  try {
    const rawTheme = localStorage.getItem(THEME_STORAGE_KEY);
    if (isThemeId(rawTheme)) theme = rawTheme;
    const rawColors = localStorage.getItem(CUSTOM_COLORS_STORAGE_KEY);
    if (rawColors) colors = normalizeCustomColors(rawColors);
  } catch {
    // Ignore storage access errors
  }
  return { theme, colors };
}

export function applyThemeToDom(themeId: ThemeId, colors: CustomThemeColors): void {
  const safeTheme: ThemeId = isThemeId(themeId) ? themeId : 'default';

  if (safeTheme === 'default') {
    document.documentElement?.removeAttribute('data-bym-theme');
    document.getElementById(THEME_STYLE_ID)?.remove();
    return;
  }

  document.documentElement?.setAttribute('data-bym-theme', safeTheme);
  injectStyle(THEME_STYLE_ID, buildThemeCss(safeTheme, colors));
}
