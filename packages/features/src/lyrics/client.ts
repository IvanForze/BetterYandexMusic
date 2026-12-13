import type { PlatformBridge } from '@bym/platform';
import type { TrackSnapshot } from '@bym/types';
import {
  type LyricLine,
  cleanTrackQuery,
  hasWordTiming,
  parseLrc,
  parsePlainLyrics,
} from './lrc.ts';
import { parseLyricsfile } from './lyricsfile.ts';
import { parseQrc } from './qrc.ts';
import { parseTtml } from './ttml.ts';
import { getCreditedArtists, getLeadVoice } from './voices.ts';

export interface LrclibApiRecord {
  id?: number;
  trackName?: string;
  artistName?: string;
  albumName?: string;
  duration?: number;
  instrumental?: boolean;
  hasWordSync?: boolean;
  lyricsfile?: string | null;
  plainLyrics?: string | null;
  syncedLyrics?: string | null;
}

export interface LyricsResult {
  source: 'lrclib' | 'better-lyrics';
  trackName: string;
  artistName: string;
  duration?: number;
  synced: LyricLine[];
  plain: string[];
  instrumental: boolean;
}

const LRCLIB_BASE = 'https://lrclib.net/api';
const MAX_CACHE_ENTRIES = 100;
const LRCLIB_HEADERS = {
  Accept: 'application/json',
  'Lrclib-Client': 'BetterYandexMusic (https://github.com/IvanForze/BetterYandexMusic)',
};

interface LyricsLookup {
  title: string;
  artist: string;
}

function featuredTrackLookup(track: TrackSnapshot): LyricsLookup | undefined {
  const [artist, ...guests] = getCreditedArtists(track.artist);
  if (!artist || guests.length === 0) return;
  const names =
    guests.length === 1 ? guests[0] : `${guests.slice(0, -1).join(', ')} & ${guests.at(-1)}`;
  const title = /\b(?:feat|ft|featuring)\b/i.test(track.title)
    ? track.title
    : `${track.title} (feat. ${names})`;
  return { title, artist };
}

function timingQuality(result: LyricsResult | null, artist: string): number {
  if (!result) return 0;
  return 1 + (hasWordTiming(result.synced) ? 2 : 0) + (getLeadVoice(result.synced, artist) ? 1 : 0);
}

export async function fetchBetterLyrics(
  net: PlatformBridge['net'],
  track: TrackSnapshot,
  format: 'ttml' | 'qrc' = 'ttml',
  lookup: LyricsLookup = track,
): Promise<LyricsResult | null> {
  const title = lookup.title.trim();
  const artist = lookup.artist.trim();
  const duration = Math.round(track.durationMs / 1000);
  if (!title || !artist || !Number.isFinite(duration) || duration <= 0) return null;

  const query = new URLSearchParams({
    s: title,
    a: artist,
    al: track.album.trim(),
    d: String(duration),
  });
  try {
    const path = format === 'ttml' ? '/getLyrics' : '/qq/getLyrics';
    const response = await net.fetch({
      url: `https://api.betterlyrics.org${path}?${query}`,
      method: 'GET',
      headers: { Accept: 'application/json' },
      timeoutMs: 5000,
    });
    if (!response.ok) return null;

    const payload = JSON.parse(response.body) as { ttml?: unknown; lyrics?: unknown };
    const raw = format === 'ttml' ? payload.ttml : payload.lyrics;
    if (typeof raw !== 'string') return null;
    const synced = format === 'ttml' ? parseTtml(raw) : parseQrc(raw, track.artist);
    if (synced.length === 0 || synced.some((line) => (line.end ?? line.time) > duration + 5))
      return null;

    return {
      source: 'better-lyrics',
      trackName: track.title,
      artistName: track.artist,
      duration,
      synced,
      plain: [],
      instrumental: false,
    };
  } catch {
    return null;
  }
}

export function normalizeLrclibRecord(
  record: LrclibApiRecord,
  fallbackTitle = '',
  fallbackArtist = '',
): LyricsResult | null {
  const wordSynced =
    record.hasWordSync && record.lyricsfile ? parseLyricsfile(record.lyricsfile) : [];
  const synced = wordSynced.some((line) => line.segments)
    ? wordSynced
    : record.syncedLyrics
      ? parseLrc(record.syncedLyrics)
      : [];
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

export class LyricsClient {
  private readonly cache = new Map<string, LyricsResult | null>();

  constructor(private readonly net: PlatformBridge['net']) {}

  getCached(trackId: string): LyricsResult | null | undefined {
    return this.cache.get(trackId);
  }

  setCached(trackId: string, value: LyricsResult | null): void {
    if (!this.cache.has(trackId) && this.cache.size >= MAX_CACHE_ENTRIES) {
      const oldestKey = this.cache.keys().next().value;
      if (oldestKey !== undefined) {
        this.cache.delete(oldestKey);
      }
    }
    this.cache.set(trackId, value);
  }

  private cacheLookup(trackId: string, value: LyricsResult | null): LyricsResult | null {
    const cached = this.getCached(trackId);
    if (cached !== undefined) return cached;
    this.setCached(trackId, value);
    return value;
  }

  async fetchForTrack(
    track: TrackSnapshot,
    isCurrent: () => boolean = () => true,
  ): Promise<LyricsResult | null> {
    const cached = this.getCached(track.id);
    if (cached !== undefined) return cached;

    let ttml = await fetchBetterLyrics(this.net, track);
    if (!isCurrent()) return null;

    const featuredLookup = featuredTrackLookup(track);
    if (featuredLookup && !getLeadVoice(ttml?.synced ?? [], track.artist)) {
      const alternate = await fetchBetterLyrics(this.net, track, 'ttml', featuredLookup);
      if (!isCurrent()) return null;
      if (timingQuality(alternate, track.artist) > timingQuality(ttml, track.artist))
        ttml = alternate;
    }
    if (ttml && hasWordTiming(ttml.synced)) return this.cacheLookup(track.id, ttml);

    const qrc = await fetchBetterLyrics(this.net, track, 'qrc');
    if (!isCurrent()) return null;
    if (qrc && hasWordTiming(qrc.synced)) return this.cacheLookup(track.id, qrc);

    const lrclib = await this.fetchLrclibLyrics(track, isCurrent);
    if (!isCurrent()) return null;
    const best = lrclib && hasWordTiming(lrclib.synced) ? lrclib : (ttml ?? qrc ?? lrclib);
    return this.cacheLookup(track.id, best);
  }

  private async fetchLrclibLyrics(
    track: TrackSnapshot,
    isCurrent: () => boolean,
  ): Promise<LyricsResult | null> {
    const { title, artist } = cleanTrackQuery(track.title, track.artist);
    if (!title || !artist) return null;

    const durationSec = track.durationMs > 0 ? Math.round(track.durationMs / 1000) : 0;

    if (durationSec > 0) {
      const withDuration = await this.fetchGetEndpoint({
        artist_name: artist,
        track_name: title,
        duration: String(durationSec),
      });
      if (!isCurrent()) return null;
      if (withDuration) {
        const normalized = normalizeLrclibRecord(withDuration, track.title, track.artist);
        if (normalized) {
          return normalized;
        }
      }
    }

    const withoutDuration = await this.fetchGetEndpoint({
      artist_name: artist,
      track_name: title,
    });
    if (!isCurrent()) return null;
    if (withoutDuration) {
      const normalized = normalizeLrclibRecord(withoutDuration, track.title, track.artist);
      if (normalized) {
        return normalized;
      }
    }

    // Fallback: fuzzy search (handles collab tracks where only primary artist is tagged, e.g. "PHARAOH" vs "PHARAOH, FrozenGangBeatz")
    const searchFallback = await this.fetchSearchFallback(title, artist, durationSec);
    if (searchFallback) {
      const normalized = normalizeLrclibRecord(searchFallback, track.title, track.artist);
      if (normalized) {
        return normalized;
      }
    }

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

        let score = (titleExact ? 50 : 20) + (rec.hasWordSync ? 35 : rec.syncedLyrics ? 30 : 10);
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
      headers: LRCLIB_HEADERS,
      timeoutMs: 5000,
    });

    if (!res.ok) return [];

    const parsed = JSON.parse(res.body) as unknown;
    if (!Array.isArray(parsed)) return [];

    return (parsed as LrclibApiRecord[])
      .filter((item) => Boolean(item.syncedLyrics || item.plainLyrics || item.hasWordSync))
      .slice(0, 15);
  }

  private async fetchGetEndpoint(query: Record<string, string>): Promise<LrclibApiRecord | null> {
    const params = new URLSearchParams(query);
    try {
      const res = await this.net.fetch({
        url: `${LRCLIB_BASE}/get?${params.toString()}`,
        method: 'GET',
        headers: LRCLIB_HEADERS,
        timeoutMs: 5000,
      });
      if (!res.ok) return null;
      return JSON.parse(res.body) as LrclibApiRecord;
    } catch {
      return null;
    }
  }
}
