export interface LyricLine {
  time: number;
  text: string;
}

const TIMESTAMP_GLOBAL_RE = /\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g;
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
      const minutes = Number.parseInt(match[1] ?? '0', 10);
      const seconds = Number.parseInt(match[2] ?? '0', 10);
      const fractionStr = match[3];
      const fraction = fractionStr ? Number.parseFloat(`0.${fractionStr}`) : 0;
      timestamps.push(minutes * 60 + seconds + fraction);
      match = TIMESTAMP_GLOBAL_RE.exec(rawLine);
    }

    if (timestamps.length === 0) continue;

    const text = rawLine.replace(TIMESTAMP_GLOBAL_RE, '').trim();
    if (!text) continue;

    for (const time of timestamps) {
      lines.push({ time, text });
    }
  }

  return lines.sort((a, b) => a.time - b.time);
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
export function findActiveLyricIndex(lines: readonly LyricLine[], positionSec: number): number {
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
