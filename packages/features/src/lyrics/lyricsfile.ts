import { parse } from 'yaml';
import type { LyricLine, LyricSegment } from './lrc.ts';

interface LyricsfilePart {
  text?: unknown;
  start_ms?: unknown;
  end_ms?: unknown;
  words?: unknown;
}

function readParts(value: unknown): LyricsfilePart[] {
  return Array.isArray(value)
    ? value.filter((part): part is LyricsfilePart => part !== null && typeof part === 'object')
    : [];
}

function toSeconds(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
    ? value / 1000
    : undefined;
}

export function parseLyricsfile(source: string): LyricLine[] {
  try {
    const data = parse(source, { maxAliasCount: 0 }) as { lines?: unknown } | null;
    const lines: LyricLine[] = [];

    for (const part of readParts(data?.lines)) {
      const time = toSeconds(part.start_ms);
      if (time === undefined || typeof part.text !== 'string' || !part.text.trim()) continue;

      const line: LyricLine = { time, text: part.text };
      const end = toSeconds(part.end_ms);
      if (end !== undefined && end > time) line.end = end;

      const words = readParts(part.words);
      const segments: LyricSegment[] = [];
      for (const [index, word] of words.entries()) {
        if (typeof word.text !== 'string' || !word.text) continue;

        const start = toSeconds(word.start_ms);
        const wordEnd = toSeconds(word.end_ms) ?? toSeconds(words[index + 1]?.start_ms) ?? line.end;
        if (start !== undefined && wordEnd !== undefined && wordEnd > start) {
          segments.push({ text: word.text, timing: { start, end: wordEnd } });
        } else {
          segments.push({ text: word.text });
        }
      }

      if (segments.some((segment) => segment.timing && segment.text.trim()))
        line.segments = segments;
      lines.push(line);
    }

    return lines.sort((first, second) => first.time - second.time);
  } catch {
    return [];
  }
}
