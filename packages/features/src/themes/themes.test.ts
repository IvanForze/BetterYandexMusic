import { beforeEach, describe, expect, it } from 'vitest';
import { adjustColorBrightness, isLightHexColor, isValidHexColor } from './colors.ts';
import { buildThemeCss } from './presets.ts';
import { THEME_STYLE_ID, applyThemeToDom, normalizeCustomColors } from './state.ts';
import { DEFAULT_CUSTOM_COLORS } from './types.ts';

describe('themes color helpers & CSS generation', () => {
  beforeEach(() => {
    document.documentElement.removeAttribute('data-bym-theme');
    document.getElementById(THEME_STYLE_ID)?.remove();
  });

  it('validates hex colors and detects luminance', () => {
    expect(isValidHexColor('#ffdb4d')).toBe(true);
    expect(isValidHexColor('#000')).toBe(false);
    expect(isValidHexColor('red')).toBe(false);

    expect(isLightHexColor('#ffffff')).toBe(true);
    expect(isLightHexColor('#fff0f5')).toBe(true);
    expect(isLightHexColor('#0f081d')).toBe(false);
    expect(adjustColorBrightness('#808080', -50)).toBe('#404040');
  });

  it('normalizes invalid custom color payloads to safe defaults', () => {
    expect(normalizeCustomColors('{"bg":"#112233","accent":"bad"}')).toEqual({
      bg: '#112233',
      accent: DEFAULT_CUSTOM_COLORS.accent,
      text: DEFAULT_CUSTOM_COLORS.text,
    });
    expect(normalizeCustomColors('not-json')).toEqual(DEFAULT_CUSTOM_COLORS);
  });

  it('applies and clears theme styles and data-bym-theme attribute', () => {
    applyThemeToDom('cyberpunk', DEFAULT_CUSTOM_COLORS);
    expect(document.documentElement.getAttribute('data-bym-theme')).toBe('cyberpunk');
    const styleEl = document.getElementById(THEME_STYLE_ID);
    expect(styleEl?.textContent).toContain('#0f081d');
    expect(styleEl?.textContent).toContain('--vibe-gradient-stop-15: #0f081d');

    applyThemeToDom('default', DEFAULT_CUSTOM_COLORS);
    expect(document.documentElement.getAttribute('data-bym-theme')).toBeNull();
    expect(document.getElementById(THEME_STYLE_ID)).toBeNull();
  });

  it('builds custom theme CSS with user palette', () => {
    const css = buildThemeCss('custom', { bg: '#102030', accent: '#aa55ff', text: '#f0f0f0' });
    expect(css).toContain('--bym-accent: #aa55ff !important;');
    expect(css).toContain('--color-bg-primary: #102030 !important;');
    expect(css).toContain('--color-text-primary: #f0f0f0 !important;');
  });
});
