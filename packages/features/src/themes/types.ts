export type ThemeId = 'default' | 'oled' | 'cyberpunk' | 'nord' | 'sakura' | 'custom';

export interface CustomThemeColors {
  bg: string;
  accent: string;
  text: string;
}

export interface ThemeOptionMeta {
  id: ThemeId;
  name: string;
}

export const ALLOWED_THEMES: ReadonlyArray<ThemeId> = [
  'default',
  'oled',
  'cyberpunk',
  'nord',
  'sakura',
  'custom',
];

export const THEME_OPTIONS: ReadonlyArray<ThemeOptionMeta> = [
  { id: 'default', name: 'Стандартная' },
  { id: 'oled', name: 'OLED Black (Глубокий чёрный)' },
  { id: 'cyberpunk', name: 'Neon Cyber (Киберпанк)' },
  { id: 'nord', name: 'Nord Frost (Арктический синий)' },
  { id: 'sakura', name: 'Sakura Pastel (Пастельный розовый)' },
  { id: 'custom', name: 'Своя тема' },
];

export const DEFAULT_CUSTOM_COLORS: CustomThemeColors = {
  bg: '#000000',
  accent: '#ffdb4d',
  text: '#ffffff',
};

export function isThemeId(value: unknown): value is ThemeId {
  return typeof value === 'string' && (ALLOWED_THEMES as ReadonlyArray<string>).includes(value);
}
