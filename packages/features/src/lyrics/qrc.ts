import type { LyricLine, LyricSegment, LyricVoice } from './lrc.ts';
import { artistNameKey, getCreditedArtists } from './voices.ts';

const LINE_HEADER = /\[(\d+),(\d+)\]/g;
const WORD_END = /\((\d+),(\d+)\)/g;
const CREDIT =
  /^(?:lyrics(?: by)?|composed by|arranged by|producer|作[词詞曲]|[词詞曲]|[编編]曲|制作人)\s*[:：]/iu;

/** QQ's QRC XML stores absolute millisecond timings inside a lyric attribute. */
export function parseQrc(xml: string, artist = ''): LyricLine[] {
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  const root = doc.documentElement;
  if (root?.localName !== 'QrcInfos' || doc.querySelector('parsererror')) return [];
  const body =
    root.getElementsByTagNameNS(root.namespaceURI, 'Lyric_1')[0]?.getAttribute('LyricContent') ??
    '';
  const headers = Array.from(body.matchAll(LINE_HEADER));
  const lines: LyricLine[] = [];
  const artists = new Map(getCreditedArtists(artist).map((name) => [artistNameKey(name), name]));
  let voice: LyricVoice | undefined;

  for (const [index, header] of headers.entries()) {
    const timeMs = Number(header[1]);
    const time = timeMs / 1000;
    let end = (timeMs + Number(header[2])) / 1000;
    const content = body.slice(header.index + header[0].length, headers[index + 1]?.index).trim();
    const segments: LyricSegment[] = [];
    let offset = 0;

    for (const token of content.matchAll(WORD_END)) {
      const text = content.slice(offset, token.index);
      offset = token.index + token[0].length;
      if (!text) continue;

      const startMs = Number(token[1]);
      const durationMs = Number(token[2]);
      if (durationMs > 0) {
        const wordEnd = (startMs + durationMs) / 1000;
        end = Math.max(end, wordEnd);
        segments.push({ text, timing: { start: startMs / 1000, end: wordEnd } });
      } else {
        segments.push({ text });
      }
    }

    const tail = content.slice(offset);
    if (tail) segments.push({ text: tail });
    const rawText = segments.map((segment) => segment.text).join('');
    if (!rawText.trim() || CREDIT.test(rawText.trimStart())) continue;

    const prefix = /^([^:：]{1,80})[:：]\s*/u.exec(rawText);
    const id = artistNameKey(prefix?.[1] ?? '');
    const name = artists.get(id);
    if (prefix && name) {
      voice = { id, name };
      let skip = prefix[0].length;
      while (segments[0] && skip >= segments[0].text.length) {
        skip -= segments[0].text.length;
        segments.shift();
      }
      if (segments[0]) segments[0].text = segments[0].text.slice(skip);
    }

    const text = segments
      .map((segment) => segment.text)
      .join('')
      .trim();
    if (!text) continue;
    const vocalStart =
      prefix && name ? segments.find((segment) => segment.timing)?.timing?.start : undefined;
    const start = Math.max(time, vocalStart ?? time);
    lines.push({
      time: start,
      end: end > start ? end : undefined,
      text,
      segments,
      ...(voice && { voice }),
    });
  }

  return lines.sort((first, second) => first.time - second.time);
}
