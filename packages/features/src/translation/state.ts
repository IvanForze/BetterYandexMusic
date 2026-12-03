import { signal } from '@preact/signals';

export type TranslationLanguage = 'ru' | 'en' | 'es' | 'de' | 'fr' | 'zh' | 'ja';

export const TRANSLATION_LANGUAGES: ReadonlyArray<{ value: TranslationLanguage; label: string }> = [
  { value: 'ru', label: 'Русский' },
  { value: 'en', label: 'English' },
  { value: 'es', label: 'Español' },
  { value: 'de', label: 'Deutsch' },
  { value: 'fr', label: 'Français' },
  { value: 'zh', label: '中文' },
  { value: 'ja', label: '日本語' },
];

/** Legacy storage keys preserved 1:1 for seamless upgrades. */
export const TRANSLATION_ENABLED_KEY = 'ymTranslationEnabled';
export const TARGET_LANG_KEY = 'ymTargetLang';

const VALID_LANGS: ReadonlySet<string> = new Set(TRANSLATION_LANGUAGES.map((l) => l.value));

export function readTranslationEnabled(): boolean {
  try {
    return localStorage.getItem(TRANSLATION_ENABLED_KEY) !== 'false';
  } catch {
    return true;
  }
}

export function saveTranslationEnabled(enabled: boolean): void {
  translationEnabledSignal.value = enabled;
  try {
    localStorage.setItem(TRANSLATION_ENABLED_KEY, enabled ? 'true' : 'false');
  } catch {
    // Ignore storage errors
  }
}

export function readTargetLang(): TranslationLanguage {
  try {
    const raw = localStorage.getItem(TARGET_LANG_KEY);
    if (raw && VALID_LANGS.has(raw)) {
      return raw as TranslationLanguage;
    }
  } catch {
    // Ignore storage errors
  }
  return 'ru';
}

export function saveTargetLang(lang: TranslationLanguage): void {
  targetLangSignal.value = lang;
  try {
    localStorage.setItem(TARGET_LANG_KEY, lang);
  } catch {
    // Ignore storage errors
  }
}

export interface TranslatedLyricsEntry {
  trackId: string;
  lang: TranslationLanguage;
  lines: string[];
}

export const translationEnabledSignal = signal<boolean>(readTranslationEnabled());
export const targetLangSignal = signal<TranslationLanguage>(readTargetLang());
export const translatedLyricsSignal = signal<TranslatedLyricsEntry | null>(null);
