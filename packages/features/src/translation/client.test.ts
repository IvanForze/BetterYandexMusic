import type { PlatformBridge } from '@bym/platform';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TranslationClient, extractGoogleTranslation } from './client.ts';
import {
  TARGET_LANG_KEY,
  TRANSLATION_ENABLED_KEY,
  readTargetLang,
  readTranslationEnabled,
  saveTargetLang,
  saveTranslationEnabled,
} from './state.ts';

describe('extractGoogleTranslation', () => {
  it('concatenates translated segments from Google Translate payload', () => {
    const payload = [
      [
        ['Привет мир\n', 'Hello world\n'],
        ['Вторая строка', 'Second line'],
      ],
      null,
      'en',
    ];
    expect(extractGoogleTranslation(payload)).toBe('Привет мир\nВторая строка');
  });

  it('returns empty string for invalid payloads', () => {
    expect(extractGoogleTranslation(null)).toBe('');
    expect(extractGoogleTranslation({})).toBe('');
  });
});

describe('TranslationClient', () => {
  it('translates lines and caches subsequent calls', async () => {
    const fetchMock = vi.fn<PlatformBridge['net']['fetch']>().mockResolvedValue({
      ok: true,
      status: 200,
      body: JSON.stringify([[['Привет\nМир', 'Hello\nWorld']]]),
    });

    const client = new TranslationClient({ fetch: fetchMock });
    const first = await client.translateLines('custom:t1:ru', ['Hello', 'World'], 'ru');
    expect(first).toEqual(['Привет', 'Мир']);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const second = await client.translateLines('custom:t1:ru', ['Hello', 'World'], 'ru');
    expect(second).toEqual(['Привет', 'Мир']);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe('translation legacy storage keys', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('persists enabled state and target language under legacy keys', () => {
    expect(readTranslationEnabled()).toBe(true);
    expect(readTargetLang()).toBe('ru');

    saveTranslationEnabled(false);
    saveTargetLang('en');

    expect(localStorage.getItem(TRANSLATION_ENABLED_KEY)).toBe('false');
    expect(localStorage.getItem(TARGET_LANG_KEY)).toBe('en');
    expect(readTranslationEnabled()).toBe(false);
    expect(readTargetLang()).toBe('en');
  });
});
