import type { PlatformBridge } from '@bym/platform';
import type { TrackSnapshot } from '@bym/types';
import { type LyricLine, cleanTrackQuery, parseLrc, parsePlainLyrics } from './lrc.ts';

export interface LrclibApiRecord {
  id?: number;
  trackName?: string;
  artistName?: string;
  albumName?: string;
  duration?: number;
  instrumental?: boolean;
  plainLyrics?: string | null;
  syncedLyrics?: string | null;
}

export interface LyricsResult {
  source: 'lrclib';
  trackName: string;
  artistName: string;
  duration?: number;
  synced: LyricLine[];
  plain: string[];
  instrumental: boolean;
}

const LRCLIB_BASE = 'https://lrclib.net/api';
const MAX_CACHE_ENTRIES = 100;

export function normalizeLrclibRecord(
  record: LrclibApiRecord,
  fallbackTitle = '',
  fallbackArtist = '',
): LyricsResult | null {
  const synced = record.syncedLyrics ? parseLrc(record.syncedLyrics) : [];
  const plain = record.plainLyrics ? parsePlainLyrics(record.plainLyrics) : [];
  const hasPlainText = plain.some((line) => line.length > 0);
  const instrumental = Boolean(record.instrumental) && synced.length === 0 && !hasPlainText;

  if (synced.length === 0 && !hasPlainText && !instrumental) {
    return null;
  }

  return {
    source: 'lrclib',
    trackName: record.trackName?.trim() || fallbackTitle,
    artistName: record.artistName?.trim() || fallbackArtist,
    duration: typeof record.duration === 'number' ? record.duration : undefined,
    synced,
    plain: hasPlainText ? plain : [],
    instrumental,
  };
}

export class LrclibClient {
  private readonly cache = new Map<string, LyricsResult | null>();

  constructor(private readonly net: PlatformBridge['net']) {}

  getCached(trackId: string): LyricsResult | null | undefined {
    return this.cache.get(trackId);
  }

  setCached(trackId: string, value: LyricsResult | null): void {
    if (this.cache.size >= MAX_CACHE_ENTRIES) {
      const oldestKey = this.cache.keys().next().value;
      if (oldestKey !== undefined) {
        this.cache.delete(oldestKey);
      }
    }
    this.cache.set(trackId, value);
  }

  async fetchForTrack(track: TrackSnapshot): Promise<LyricsResult | null> {
    if (this.cache.has(track.id)) {
      return this.cache.get(track.id) ?? null;
    }

    const { title, artist } = cleanTrackQuery(track.title, track.artist);
    if (!title || !artist) {
      this.setCached(track.id, null);
      return null;
    }

    const durationSec = track.durationMs > 0 ? Math.round(track.durationMs / 1000) : 0;

    if (durationSec > 0) {
      const withDuration = await this.fetchGetEndpoint({
        artist_name: artist,
        track_name: title,
        duration: String(durationSec),
      });
      if (withDuration) {
        const normalized = normalizeLrclibRecord(withDuration, track.title, track.artist);
        if (normalized) {
          this.setCached(track.id, normalized);
          return normalized;
        }
      }
    }

    const withoutDuration = await this.fetchGetEndpoint({
      artist_name: artist,
      track_name: title,
    });
    if (withoutDuration) {
      const normalized = normalizeLrclibRecord(withoutDuration, track.title, track.artist);
      if (normalized) {
        this.setCached(track.id, normalized);
        return normalized;
      }
    }

    // Fallback: fuzzy search (handles collab tracks where only primary artist is tagged, e.g. "PHARAOH" vs "PHARAOH, FrozenGangBeatz")
    const searchFallback = await this.fetchSearchFallback(title, artist, durationSec);
    if (searchFallback) {
      const normalized = normalizeLrclibRecord(searchFallback, track.title, track.artist);
      if (normalized) {
        this.setCached(track.id, normalized);
        return normalized;
      }
    }

    this.setCached(track.id, null);
    return null;
  }

  private async fetchSearchFallback(
    title: string,
    artist: string,
    durationSec: number,
  ): Promise<LrclibApiRecord | null> {
    try {
      const candidates = await this.search(`${artist} ${title}`);
      if (candidates.length === 0) return null;

      const norm = (s: string) =>
        s
          .toLowerCase()
          .replace(/[^\p{L}\p{N}\s]/gu, ' ')
          .replace(/\s+/g, ' ')
          .trim();
      const targetTitle = norm(title);
      const targetArtist = norm(artist);

      let best: { record: LrclibApiRecord; score: number } | null = null;
      for (const rec of candidates) {
        const recTitle = norm(rec.trackName ?? '');
        const recArtist = norm(rec.artistName ?? '');
        if (!recTitle) continue;

        const titleExact = recTitle === targetTitle;
        const titleContains = recTitle.includes(targetTitle) || targetTitle.includes(recTitle);
        const artistMatch =
          recArtist === targetArtist ||
          recArtist.includes(targetArtist) ||
          targetArtist.includes(recArtist);
        if (!titleContains || !artistMatch) continue;

        let score = (titleExact ? 50 : 20) + (rec.syncedLyrics ? 30 : 10);
        if (durationSec > 0 && typeof rec.duration === 'number') {
          const diff = Math.abs(rec.duration - durationSec);
          if (diff <= 5) score += 25;
          else if (diff <= 15) score += 10;
          else if (diff > 30) score -= 20;
        }
        if (!best || score > best.score) {
          best = { record: rec, score };
        }
      }
      return best?.record ?? null;
    } catch {
      return null;
    }
  }

  async search(query: string): Promise<LrclibApiRecord[]> {
    const trimmed = query.trim();
    if (!trimmed) return [];

    const params = new URLSearchParams({ q: trimmed });
    const res = await this.net.fetch({
      url: `${LRCLIB_BASE}/search?${params.toString()}`,
      method: 'GET',
      headers: { Accept: 'application/json' },
    });

    if (!res.ok) return [];

    const parsed = JSON.parse(res.body) as unknown;
    if (!Array.isArray(parsed)) return [];

    return (parsed as LrclibApiRecord[])
      .filter((item) => Boolean(item.syncedLyrics || item.plainLyrics))
      .slice(0, 15);
  }

  private async fetchGetEndpoint(query: Record<string, string>): Promise<LrclibApiRecord | null> {
    const params = new URLSearchParams(query);
    try {
      const res = await this.net.fetch({
        url: `${LRCLIB_BASE}/get?${params.toString()}`,
        method: 'GET',
        headers: { Accept: 'application/json' },
      });
      if (!res.ok) return null;
      return JSON.parse(res.body) as LrclibApiRecord;
    } catch {
      return null;
    }
  }
}
