import type { LyricLine, LyricSegment, LyricVoice } from './lrc.ts';

const CLOCK_TIME = /^(?:(\d+):)?(\d{1,2}):(\d{2}(?:\.\d+)?)$/;
const OFFSET_TIME = /^(\d+(?:\.\d+)?)(ms|s|m|h)?$/;
const TIME_UNITS = { ms: 0.001, s: 1, m: 60, h: 3600 } as const;
const METADATA_NS = 'http://www.w3.org/ns/ttml#metadata';
const XML_NS = 'http://www.w3.org/XML/1998/namespace';

function readVoiceNames(root: Element): Map<string, LyricVoice> {
  const voices = new Map<string, LyricVoice>();
  const head = Array.from(root.children).find((element) => element.localName === 'head');
  if (!head) return voices;

  for (const agent of head.getElementsByTagName('*')) {
    if (agent.namespaceURI !== METADATA_NS || agent.localName !== 'agent') continue;
    const id = agent.getAttributeNS(XML_NS, 'id') ?? agent.getAttribute('xml:id');
    if (!id) continue;
    const name = Array.from(agent.children)
      .find((child) => child.namespaceURI === METADATA_NS && child.localName === 'name')
      ?.textContent?.trim();
    const type = agent.getAttribute('type');
    voices.set(id, {
      id,
      name: name || undefined,
      group: type === 'group' || type === 'organization',
    });
  }
  return voices;
}

function readLineVoice(
  paragraph: Element,
  voices: ReadonlyMap<string, LyricVoice>,
): LyricVoice | undefined {
  for (let element: Element | null = paragraph; element; element = element.parentElement) {
    const id = (
      element.getAttributeNS(METADATA_NS, 'agent') ?? element.getAttribute('ttm:agent')
    )?.trim();
    if (!id) continue;
    if (/\s|^v[12]000$/u.test(id)) return { ...voices.get(id), id, group: true };
    return voices.get(id) ?? { id };
  }
}

function parseTime(value: string | null): number | undefined {
  const time = value?.trim() ?? '';
  const clock = CLOCK_TIME.exec(time);
  if (clock) return Number(clock[1] ?? 0) * 3600 + Number(clock[2]) * 60 + Number(clock[3]);
  const offset = OFFSET_TIME.exec(time);
  if (offset) {
    const unit = (offset[2] ?? 's') as keyof typeof TIME_UNITS;
    return Number(offset[1]) * TIME_UNITS[unit];
  }
}

function collectSegments(parent: Element, segments: LyricSegment[]): void {
  for (const child of parent.childNodes) {
    if (child.nodeType === Node.TEXT_NODE || child.nodeType === Node.CDATA_SECTION_NODE) {
      if (child.textContent) segments.push({ text: child.textContent });
      continue;
    }
    if (child.nodeType !== Node.ELEMENT_NODE) continue;

    const element = child as Element;
    const role = element.getAttributeNS(METADATA_NS, 'role') ?? element.getAttribute('ttm:role');
    if (role === 'x-translation' || role === 'x-roman') continue;
    if (element.localName === 'br') {
      segments.push({ text: ' ' });
      continue;
    }

    const start = parseTime(element.getAttribute('begin'));
    const end = parseTime(element.getAttribute('end'));
    const text = element.textContent;
    if (
      element.localName === 'span' &&
      text &&
      start !== undefined &&
      end !== undefined &&
      end > start &&
      !element.childElementCount
    ) {
      segments.push({ text, timing: { start, end } });
    } else {
      collectSegments(element, segments);
    }
  }
}

/** Parses the absolute line and syllable timings used by music TTML providers. */
export function parseTtml(source: string): LyricLine[] {
  const doc = new DOMParser().parseFromString(source, 'application/xml');
  const root = doc.documentElement;
  if (root?.localName !== 'tt' || doc.querySelector('parsererror')) return [];

  const body = root.getElementsByTagNameNS(root.namespaceURI, 'body')[0];
  if (!body) return [];

  const voices = readVoiceNames(root);
  const lines: LyricLine[] = [];
  for (const paragraph of body.getElementsByTagNameNS(root.namespaceURI, 'p')) {
    const parts: LyricSegment[] = [];
    collectSegments(paragraph, parts);
    const text = parts
      .map((part) => part.text)
      .join('')
      .replace(/\s+/g, ' ')
      .trim();
    if (!text) continue;

    const timings = parts.flatMap((part) => (part.timing ? [part.timing] : []));
    const time =
      parseTime(paragraph.getAttribute('begin')) ??
      Math.min(...timings.map((timing) => timing.start));
    if (!Number.isFinite(time)) continue;

    const end =
      parseTime(paragraph.getAttribute('end')) ?? Math.max(...timings.map((timing) => timing.end));
    const line: LyricLine = { time, text };
    const voice = readLineVoice(paragraph, voices);
    if (voice) line.voice = voice;
    if (Number.isFinite(end) && end > time) line.end = end;
    if (timings.length > 0) line.segments = parts;
    lines.push(line);
  }
  return lines.sort((first, second) => first.time - second.time);
}
