import type { PlatformBridge } from '@bym/platform';
import type { TrackSnapshot } from '@bym/types';
import { type RztRatings, buildRztSearchUrl, parseRztScoresFromHtml } from './parser.ts';

const MAX_CACHE_ENTRIES = 100;

export class RztClient {
  private readonly cache = new Map<string, RztRatings | null>();

  constructor(private readonly net: PlatformBridge['net']) {}

  async fetchTrackRatings(track: TrackSnapshot): Promise<RztRatings | null> {
    if (this.cache.has(track.id)) {
      return this.cache.get(track.id) ?? null;
    }

    const url = buildRztSearchUrl(track.title);
    const res = await this.net.fetch({
      url,
      method: 'GET',
      headers: {
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'ru-RU,ru;q=0.9,en-US;q=0.8,en;q=0.7',
      },
    });

    if (!res.ok) {
      return null;
    }

    const ratings = parseRztScoresFromHtml(res.body, track.title, track.artist);
    if (this.cache.size >= MAX_CACHE_ENTRIES) {
      const oldest = this.cache.keys().next().value;
      if (oldest !== undefined) {
        this.cache.delete(oldest);
      }
    }
    this.cache.set(track.id, ratings);
    return ratings;
  }
}
