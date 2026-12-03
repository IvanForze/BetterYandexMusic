import type { PlatformBridge } from '@bym/platform';
import type { TranslationLanguage } from './state.ts';

const TRANSLATE_ENDPOINT = 'https://translate.googleapis.com/translate_a/single';
const CHUNK_SIZE = 25;
const MAX_CACHE_ENTRIES = 100;

export function extractGoogleTranslation(payload: unknown): string {
  if (!Array.isArray(payload) || !Array.isArray(payload[0])) return '';
  let out = '';
  for (const segment of payload[0]) {
    if (Array.isArray(segment) && typeof segment[0] === 'string') {
      out += segment[0];
    }
  }
  return out;
}

export class TranslationClient {
  private readonly cache = new Map<string, string[]>();

  constructor(private readonly net: PlatformBridge['net']) {}

  getCached(cacheKey: string): string[] | undefined {
    return this.cache.get(cacheKey);
  }

  private setCached(cacheKey: string, lines: string[]): void {
    if (this.cache.size >= MAX_CACHE_ENTRIES) {
      const oldest = this.cache.keys().next().value;
      if (oldest !== undefined) {
        this.cache.delete(oldest);
      }
    }
    this.cache.set(cacheKey, lines);
  }

  async translateText(text: string, targetLang: TranslationLanguage): Promise<string> {
    if (!text.trim()) return '';
    const params = new URLSearchParams({
      client: 'gtx',
      sl: 'auto',
      tl: targetLang,
      dt: 't',
      q: text,
    });
    const res = await this.net.fetch({
      url: `${TRANSLATE_ENDPOINT}?${params.toString()}`,
      method: 'GET',
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) {
      throw new Error(`Translation request failed with HTTP ${res.status}`);
    }
    const parsed = JSON.parse(res.body) as unknown;
    return extractGoogleTranslation(parsed);
  }

  async translateLines(
    cacheKey: string,
    lines: readonly string[],
    targetLang: TranslationLanguage,
  ): Promise<string[]> {
    const cached = this.cache.get(cacheKey);
    if (cached && cached.length === lines.length) {
      return cached;
    }

    const result: string[] = [];
    for (let i = 0; i < lines.length; i += CHUNK_SIZE) {
      const chunk = lines.slice(i, i + CHUNK_SIZE);
      const joined = chunk.map((line) => (line.trim() ? line : ' ')).join('\n');
      try {
        const translatedChunk = await this.translateText(joined, targetLang);
        const split = translatedChunk.split('\n');
        for (let idx = 0; idx < chunk.length; idx++) {
          const original = chunk[idx]?.trim() ?? '';
          const translated = split[idx]?.trim() ?? '';
          result.push(original ? translated : '');
        }
      } catch {
        for (let idx = 0; idx < chunk.length; idx++) {
          result.push('');
        }
      }
    }

    if (result.some((line) => line.length > 0)) {
      this.setCached(cacheKey, result);
    }
    return result;
  }
}
