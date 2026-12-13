export interface LyricSegment {
  text: string;
  timing?: { start: number; end: number };
}

export interface LyricVoice {
  id: string;
  name?: string;
  group?: boolean;
}

export interface LyricLine {
  time: number;
  end?: number;
  text: string;
  segments?: LyricSegment[];
  voice?: LyricVoice;
}

export function isTimedLyricWord(segment: LyricSegment): boolean {
  return Boolean(segment.timing) && /^\S+$/u.test(segment.text.trim());
}

export function hasWordTiming(lines: readonly LyricLine[]): boolean {
  return lines.some((line) => line.segments?.some(isTimedLyricWord));
}

const TIMESTAMP_GLOBAL_RE = /\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g;
const WORD_TIMESTAMP_RE = /<(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?>/g;
const TITLE_NOISE_RE =
  /\s*[[(]\s*(?:remastered|feat\.?|ft\.?|with|explicit|single|mix|remix|deluxe|version|radio edit|bonus track)[^)\]]*[\])]/gi;

/**
 * Parses standard LRC text into a chronologically sorted array of `{ time, text }` entries.
 * Supports multiple timestamps per line (e.g. `[00:12.34][01:02.00]Chorus`).
 */
export function parseLrc(lrcText: string): LyricLine[] {
  if (!lrcText) return [];

  const lines: LyricLine[] = [];
  const rawLines = lrcText.split(/\r?\n/);

  for (const rawLine of rawLines) {
    const timestamps: number[] = [];
    TIMESTAMP_GLOBAL_RE.lastIndex = 0;

    let match = TIMESTAMP_GLOBAL_RE.exec(rawLine);
    while (match !== null) {
      timestamps.push(parseTimestamp(match));
      match = TIMESTAMP_GLOBAL_RE.exec(rawLine);
    }

    if (timestamps.length === 0) continue;

    const content = rawLine.replace(TIMESTAMP_GLOBAL_RE, '').trim();
    const text = content.replace(WORD_TIMESTAMP_RE, '').trim();
    if (!text) continue;

    for (const time of timestamps) {
      const start = timestamps[0] ?? time;
      const { end, segments } = parseWordTimestamps(content, start, time - start);
      lines.push(segments ? { time, text, end, segments } : { time, text });
    }
  }

  return lines.sort((a, b) => a.time - b.time);
}

function parseTimestamp(match: RegExpMatchArray): number {
  return Number(match[1]) * 60 + Number(match[2]) + Number(`0.${match[3] ?? '0'}`);
}

function parseWordTimestamps(content: string, start: number, offset: number) {
  const tags = Array.from(content.matchAll(WORD_TIMESTAMP_RE));
  const segments: LyricSegment[] = [];
  let cursor = 0;
  let time = start;

  for (const tag of tags) {
    const nextTime = parseTimestamp(tag);
    if (nextTime < time) return {};
    const text = content.slice(cursor, tag.index);
    if (text) {
      segments.push({
        text,
        timing: nextTime > time ? { start: time + offset, end: nextTime + offset } : undefined,
      });
    }
    cursor = tag.index + tag[0].length;
    time = nextTime;
  }

  const tail = content.slice(cursor);
  if (tail) segments.push({ text: tail });
  if (!segments.some((segment) => segment.timing && segment.text.trim())) return {};
  return { segments, end: tail.trim() ? undefined : time + offset };
}

/**
 * Splits plain (unsynced) lyrics into trimmed lines while preserving intentional stanza breaks.
 */
export function parsePlainLyrics(plainText: string): string[] {
  if (!plainText) return [];
  return plainText
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) => line.trim());
}

/**
 * Cleans track title & artist names for higher LRCLib match accuracy.
 */
export function cleanTrackQuery(title: string, artist: string): { title: string; artist: string } {
  const cleanedTitle = title.replace(TITLE_NOISE_RE, '').trim() || title.trim();
  const primaryArtist = (artist.split(',')[0] ?? artist).trim();
  return {
    title: cleanedTitle,
    artist: primaryArtist,
  };
}

/**
 * Returns the index of the currently active synced lyric line for `positionSec`,
 * or `-1` if playback is before the first line.
 */
export function findActiveLyricIndex(
  lines: readonly { time: number }[],
  positionSec: number,
): number {
  if (lines.length === 0 || positionSec < 0) return -1;

  let lo = 0;
  let hi = lines.length - 1;
  let result = -1;

  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const line = lines[mid];
    if (line && line.time <= positionSec) {
      result = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }

  return result;
}

/**
 * Formats seconds as `m:ss` for search result duration labels.
 */
export function formatDurationLabel(seconds?: number): string {
  if (!seconds || !Number.isFinite(seconds) || seconds <= 0) return '';
  const total = Math.round(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}
