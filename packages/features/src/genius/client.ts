import { type PlatformBridge, isAllowedProxyUrl } from '@bym/platform';
import type { TrackSnapshot } from '@bym/types';
import { type GeniusReferent, extractGeniusSongMatch } from './sanitize.ts';

export interface GeniusTrackPayload {
  songId: number;
  songUrl: string | null;
  referents: GeniusReferent[];
  lyricsHtml: string | null;
}

interface RawReferentItem {
  id?: number | string;
  fragment?: string;
  annotations?: Array<{
    body?: { html?: string };
    authors?: Array<{ user?: { name?: string; login?: string } }>;
  }>;
}

interface RawReferentsResponse {
  response?: {
    referents?: RawReferentItem[];
  };
}

const MAX_CACHE_ENTRIES = 60;
const EXCLUDE_SELECTORS = [
  '[class*="LyricsHeader__Container"]',
  '[data-exclude-from-selection="true"]',
  '[class*="ContributorsCreditSong__Container"]',
  '[class*="Dropdown__Container"]',
];

function extractLyricsHtmlFromPage(songHtml: string): string | null {
  if (!songHtml) return null;
  const parser = new DOMParser();
  const doc = parser.parseFromString(songHtml, 'text/html');
  const containers = doc.querySelectorAll('[data-lyrics-container="true"]');

  if (containers.length > 0) {
    const wrapper = document.createElement('div');
    for (const container of containers) {
      const clone = container.cloneNode(true) as Element;
      for (const sel of EXCLUDE_SELECTORS) {
        for (const el of clone.querySelectorAll(sel)) {
          el.remove();
        }
      }
      wrapper.appendChild(clone);
    }
    return wrapper.innerHTML;
  }

  const fallbackDiv = doc.querySelector('.lyrics');
  return fallbackDiv ? fallbackDiv.innerHTML : null;
}

function isGeniusHttpsUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return (
      parsed.protocol === 'https:' &&
      (parsed.hostname === 'genius.com' || parsed.hostname.endsWith('.genius.com'))
    );
  } catch {
    return false;
  }
}

export class GeniusClient {
  private readonly cache = new Map<string, GeniusTrackPayload | null>();
  private readonly imageCache = new Map<string, string | null>();

  constructor(private readonly net: PlatformBridge['net']) {}

  /**
   * Fetches a Genius annotation image through `PlatformBridge.net.fetch` as a base64 `data:` URL
   * so it renders cleanly under Yandex Music's strict `img-src` Content Security Policy.
   */
  async fetchImageAsDataUrl(rawUrl: string): Promise<string | null> {
    const url = rawUrl.startsWith('http://') ? `https://${rawUrl.slice(7)}` : rawUrl;
    if (!isAllowedProxyUrl(url)) return null;

    if (this.imageCache.has(url)) {
      return this.imageCache.get(url) ?? null;
    }

    try {
      const res = await this.net.fetch({
        url,
        method: 'GET',
        responseType: 'base64',
        headers: { Accept: 'image/*,*/*;q=0.8' },
      });
      if (!res.ok || !res.body) {
        this.cacheImage(url, null);
        return null;
      }

      const rawType = (res.contentType ?? '').split(';')[0]?.trim().toLowerCase() ?? '';
      const mime = rawType.startsWith('image/') ? rawType : 'image/jpeg';
      if (mime === 'image/svg+xml') {
        this.cacheImage(url, null);
        return null;
      }

      const dataUrl = `data:${mime};base64,${res.body}`;
      this.cacheImage(url, dataUrl);
      return dataUrl;
    } catch {
      this.cacheImage(url, null);
      return null;
    }
  }

  private cacheImage(url: string, dataUrl: string | null): void {
    if (this.imageCache.size >= MAX_CACHE_ENTRIES) {
      const oldest = this.imageCache.keys().next().value;
      if (oldest !== undefined) {
        this.imageCache.delete(oldest);
      }
    }
    this.imageCache.set(url, dataUrl);
  }

  async fetchForTrack(track: TrackSnapshot): Promise<GeniusTrackPayload | null> {
    if (this.cache.has(track.id)) {
      return this.cache.get(track.id) ?? null;
    }

    const searchData = await this.searchSong(track.title, track.artist);
    const match = extractGeniusSongMatch(searchData, track.title, track.artist);
    if (!match) {
      this.setCached(track.id, null);
      return null;
    }

    const [referents, songHtml] = await Promise.all([
      this.fetchReferents(match.songId),
      match.songUrl && isGeniusHttpsUrl(match.songUrl)
        ? this.fetchSongHtml(match.songUrl)
        : Promise.resolve(null),
    ]);

    const payload: GeniusTrackPayload = {
      songId: match.songId,
      songUrl: match.songUrl,
      referents,
      lyricsHtml: songHtml ? extractLyricsHtmlFromPage(songHtml) : null,
    };

    this.setCached(track.id, payload);
    return payload;
  }

  private setCached(trackId: string, value: GeniusTrackPayload | null): void {
    if (this.cache.size >= MAX_CACHE_ENTRIES) {
      const oldest = this.cache.keys().next().value;
      if (oldest !== undefined) {
        this.cache.delete(oldest);
      }
    }
    this.cache.set(trackId, value);
  }

  private async searchSong(title: string, artist: string): Promise<unknown> {
    const query = `${artist} - ${title}`;
    const url = `https://genius.com/api/search/multi?q=${encodeURIComponent(query)}`;
    const res = await this.net.fetch({
      url,
      method: 'GET',
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return null;
    return JSON.parse(res.body) as unknown;
  }

  private async fetchReferents(songId: number): Promise<GeniusReferent[]> {
    const referents: GeniusReferent[] = [];
    for (let page = 1; page <= 5; page++) {
      const url = `https://genius.com/api/referents?song_id=${songId}&text_format=html&per_page=50&page=${page}`;
      const res = await this.net.fetch({
        url,
        method: 'GET',
        headers: { Accept: 'application/json' },
      });
      if (!res.ok) break;
      const parsed = JSON.parse(res.body) as RawReferentsResponse;
      const pageRefs = parsed.response?.referents;
      if (!Array.isArray(pageRefs) || pageRefs.length === 0) break;

      for (const ref of pageRefs) {
        const html = ref.annotations?.[0]?.body?.html;
        if (!ref.fragment || !html || ref.id === undefined) continue;
        const authors = ref.annotations?.[0]?.authors ?? [];
        const authorNames = authors
          .map((a) => a.user?.name ?? a.user?.login ?? '')
          .filter(Boolean)
          .join(', ');

        referents.push({
          id: String(ref.id),
          fragment: ref.fragment,
          html,
          authorNames,
        });
      }

      if (pageRefs.length < 50) break;
    }
    return referents;
  }

  private async fetchSongHtml(url: string): Promise<string | null> {
    const res = await this.net.fetch({
      url,
      method: 'GET',
      headers: { Accept: 'text/html' },
    });
    return res.ok ? res.body : null;
  }
}
