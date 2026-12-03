import type { LyricLine } from '../lyrics/lrc.ts';

export interface GeniusReferent {
  id: string;
  fragment: string;
  html: string;
  authorNames: string;
}

export interface GeniusSongMatch {
  songId: number;
  songUrl: string | null;
}

interface GeniusSearchHit {
  type?: string;
  index?: string;
  result?: {
    id?: number;
    title?: string;
    url?: string;
    annotation_count?: number;
    primary_artist?: { name?: string };
  };
}

interface GeniusSearchResponse {
  response?: {
    sections?: Array<{
      hits?: GeniusSearchHit[];
    }>;
  };
}

const SLAVIC_CHAR_MAP: Record<string, string> = {
  э: 'е',
  ў: 'у',
  і: 'и',
  є: 'е',
  ї: 'и',
  ґ: 'г',
};

const ALLOWED_HTML_TAGS: ReadonlySet<string> = new Set([
  'p',
  'a',
  'b',
  'i',
  'strong',
  'em',
  'br',
  'blockquote',
  'img',
  'hr',
  'div',
  'span',
]);

/**
 * Normalizes lyrics text for cross-source alignment (Genius <-> LRCLib).
 */
export function normalizeLyricsText(text: string): string {
  if (!text) return '';
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[эўієїґ]/g, (ch) => SLAVIC_CHAR_MAP[ch] ?? ch)
    .replace(/[\s\p{P}]/gu, '')
    .replace(/ё/g, 'е')
    .replace(/й/g, 'и')
    .trim();
}

function getNormalizedWords(str: string): string[] {
  return str
    .toLowerCase()
    .replace(/[эўієїґ]/g, (ch) => SLAVIC_CHAR_MAP[ch] ?? ch)
    .replace(/ё/g, 'е')
    .replace(/й/g, 'и')
    .replace(/[^\w\sа-яё]/gi, '')
    .split(/\s+/)
    .filter((w) => w.length > 1);
}

function levenshteinDistance(s1: string, s2: string): number {
  if (s1 === s2) return 0;
  if (s1.length === 0) return s2.length;
  if (s2.length === 0) return s1.length;

  let prev = Array.from({ length: s1.length + 1 }, (_, i) => i);
  let curr = new Array<number>(s1.length + 1);

  for (let j = 1; j <= s2.length; j++) {
    curr[0] = j;
    for (let i = 1; i <= s1.length; i++) {
      const cost = s1[i - 1] === s2[j - 1] ? 0 : 1;
      curr[i] = Math.min((curr[i - 1] ?? 0) + 1, (prev[i] ?? 0) + 1, (prev[i - 1] ?? 0) + cost);
    }
    const tmp = prev;
    prev = curr;
    curr = tmp;
  }

  return prev[s1.length] ?? 0;
}

/**
 * Matches a Genius lyric line against LRCLib timestamped lines using 4 tiers:
 * exact -> substring -> Jaccard word similarity -> Levenshtein similarity.
 */
export function findClosestLyricIndex(text: string, lrclibLines: readonly LyricLine[]): number {
  if (!text || lrclibLines.length === 0) return -1;
  const normGenius = normalizeLyricsText(text);
  if (!normGenius) return -1;

  // 1. Exact normalized match
  const exactIdx = lrclibLines.findIndex((l) => normalizeLyricsText(l.text) === normGenius);
  if (exactIdx !== -1) return exactIdx;

  // 2. Substring match
  const subIdx = lrclibLines.findIndex((l) => {
    const normLrc = normalizeLyricsText(l.text);
    return Boolean(normLrc && (normLrc.includes(normGenius) || normGenius.includes(normLrc)));
  });
  if (subIdx !== -1) return subIdx;

  // 3. Word-level Jaccard similarity (> 0.45)
  const wordsGenius = getNormalizedWords(text);
  if (wordsGenius.length > 0) {
    let bestIdx = -1;
    let bestScore = 0;
    for (let i = 0; i < lrclibLines.length; i++) {
      const line = lrclibLines[i];
      if (!line) continue;
      const wordsLrc = getNormalizedWords(line.text);
      if (wordsLrc.length === 0) continue;
      const setLrc = new Set(wordsLrc);
      let intersection = 0;
      for (const w of wordsGenius) {
        if (setLrc.has(w)) intersection++;
      }
      const union = new Set([...wordsGenius, ...wordsLrc]).size;
      const score = union > 0 ? intersection / union : 0;
      if (score > 0.45 && score > bestScore) {
        bestScore = score;
        bestIdx = i;
      }
    }
    if (bestIdx !== -1) return bestIdx;
  }

  // 4. Levenshtein similarity (> 0.50)
  let bestLevIdx = -1;
  let bestLevScore = 0;
  for (let i = 0; i < lrclibLines.length; i++) {
    const line = lrclibLines[i];
    if (!line) continue;
    const normLrc = normalizeLyricsText(line.text);
    if (!normLrc) continue;
    const maxLen = Math.max(normGenius.length, normLrc.length);
    if (maxLen === 0) continue;
    const score = 1 - levenshteinDistance(normGenius, normLrc) / maxLen;
    if (score > 0.5 && score > bestLevScore) {
      bestLevScore = score;
      bestLevIdx = i;
    }
  }

  return bestLevIdx;
}

/**
 * Selects the highest-scoring song match from Genius `/api/search/multi` response.
 */
export function extractGeniusSongMatch(
  searchResponse: unknown,
  searchTitleText: string,
  searchArtistText: string,
): GeniusSongMatch | null {
  const sections = (searchResponse as GeniusSearchResponse | null)?.response?.sections;
  if (!Array.isArray(sections)) return null;

  const cleanStr = (s?: string) => (s ?? '').toLowerCase().replace(/[^\w\sа-яё]/gi, '');
  const searchArtist = cleanStr(searchArtistText);
  const searchTitle = cleanStr(searchTitleText);

  let bestHit: NonNullable<GeniusSearchHit['result']> | null = null;
  let bestScore = -999;

  for (const sec of sections) {
    if (!Array.isArray(sec.hits)) continue;
    for (const hit of sec.hits) {
      if ((hit.type !== 'song' && hit.index !== 'song') || !hit.result?.id) continue;

      const hitArtist = cleanStr(hit.result.primary_artist?.name);
      const hitTitle = cleanStr(hit.result.title);
      let score = 0;

      if (hitArtist && searchArtist) {
        if (hitArtist === searchArtist) score += 10;
        else if (searchArtist.includes(hitArtist) || hitArtist.includes(searchArtist)) score += 5;

        const parts = searchArtist.split(/(?:и|and|feat|ft)/);
        for (const p of parts) {
          if (p.length > 2 && hitArtist.includes(p)) score += 3;
        }
      }

      if (hitTitle && searchTitle) {
        if (hitTitle === searchTitle) score += 10;
        else if (searchTitle.includes(hitTitle) || hitTitle.includes(searchTitle)) score += 5;
      }

      if (
        hitTitle.includes('tracklist') ||
        hitTitle.includes('calendar') ||
        hitTitle.includes('annotated') ||
        hitArtist.includes('genius')
      ) {
        score -= 50;
      }

      if ((hit.result.annotation_count ?? 0) > 0) {
        score += 2;
      }

      if (score > bestScore) {
        bestScore = score;
        bestHit = hit.result;
      }
    }
  }

  if (!bestHit?.id) return null;
  return {
    songId: bestHit.id,
    songUrl: bestHit.url ?? null,
  };
}

/**
 * Finds the matching Genius referent annotation for a given lyric line.
 */
export function findGeniusReferentForLine(
  lineText: string,
  referents: readonly GeniusReferent[],
): GeniusReferent | null {
  if (!lineText || referents.length === 0) return null;
  const normLine = normalizeLyricsText(lineText);
  if (!normLine) return null;

  for (const ref of referents) {
    for (const refLine of ref.fragment.split('\n')) {
      if (normalizeLyricsText(refLine) === normLine) {
        return ref;
      }
    }
  }

  for (const ref of referents) {
    for (const refLine of ref.fragment.split('\n')) {
      const normRef = normalizeLyricsText(refLine);
      if (normRef.length >= 6 && (normLine.includes(normRef) || normRef.includes(normLine))) {
        return ref;
      }
    }
    const normFull = normalizeLyricsText(ref.fragment);
    if (normFull.length >= 8 && (normLine.includes(normFull) || normFull.includes(normLine))) {
      return ref;
    }
  }

  return null;
}

export interface RenderSafeHtmlOptions {
  /**
   * When true, stores sanitized image URLs in `data-bym-img-src` instead of `src`
   * so callers can hydrate them as `data:` URLs via `PlatformBridge.net.fetch`
   * without triggering Yandex Music's strict `img-src` CSP.
   */
  deferImageLoad?: boolean;
}

/**
 * Secure HTML sanitizer/renderer using DOMParser and strict tag/attribute whitelisting.
 * Never assigns to `innerHTML`.
 */
export function renderSafeHtmlInto(
  container: HTMLElement,
  htmlString: string,
  options: RenderSafeHtmlOptions = {},
): void {
  container.replaceChildren();
  if (!htmlString) return;

  const parser = new DOMParser();
  const doc = parser.parseFromString(htmlString, 'text/html');

  const sanitizeAndAppend = (srcNode: Node, destParent: Node) => {
    for (const child of srcNode.childNodes) {
      if (child.nodeType === Node.TEXT_NODE) {
        destParent.appendChild(document.createTextNode(child.textContent ?? ''));
      } else if (child.nodeType === Node.ELEMENT_NODE) {
        const el = child as Element;
        const tagName = el.tagName.toLowerCase();

        if (!ALLOWED_HTML_TAGS.has(tagName)) {
          sanitizeAndAppend(el, destParent);
          continue;
        }

        const newEl = document.createElement(tagName);

        if (tagName === 'a') {
          const href = el.getAttribute('href') ?? '';
          const refMatch =
            href.match(/^\/(\d+)(?:\/|$)/) ?? href.match(/^https:\/\/genius\.com\/(\d+)(?:\/|$)/);
          const refId = refMatch?.[1] ?? el.getAttribute('data-id');

          if (refId) {
            newEl.setAttribute('data-id', refId);
            newEl.className = 'ym-lyric-annotated';
            if (href.startsWith('https://') || href.startsWith('http://')) {
              newEl.setAttribute('href', href);
            } else if (href.startsWith('/')) {
              newEl.setAttribute('href', `https://genius.com${href}`);
            }
          } else if (href) {
            if (
              href.startsWith('https://') ||
              href.startsWith('http://') ||
              href.startsWith('mailto:')
            ) {
              newEl.setAttribute('href', href);
            } else if (href.startsWith('/')) {
              newEl.setAttribute('href', `https://genius.com${href}`);
            }
          }

          newEl.setAttribute('target', '_blank');
          newEl.setAttribute('rel', 'noopener noreferrer');
        } else if (tagName === 'img') {
          const rawSrc = (el.getAttribute('src') ?? el.getAttribute('data-src') ?? '').trim();
          const normalizedSrc = rawSrc.startsWith('//') ? `https:${rawSrc}` : rawSrc;
          if (
            normalizedSrc &&
            (normalizedSrc.startsWith('https://') || normalizedSrc.startsWith('http://'))
          ) {
            newEl.setAttribute('data-bym-img-src', normalizedSrc);
            if (!options.deferImageLoad) {
              newEl.setAttribute('src', normalizedSrc);
            }
          }
          newEl.setAttribute('referrerpolicy', 'no-referrer');
          newEl.setAttribute('loading', 'lazy');
          const alt = el.getAttribute('alt');
          if (alt) newEl.setAttribute('alt', alt);
          const width = el.getAttribute('width');
          if (width) newEl.setAttribute('width', width);
          const height = el.getAttribute('height');
          if (height) newEl.setAttribute('height', height);
        } else if (tagName === 'span' || tagName === 'div') {
          const className = el.getAttribute('class');
          if (className) {
            const safeClasses = className.split(/\s+/).filter((c) => c.startsWith('ym-'));
            if (safeClasses.length > 0) {
              newEl.className = safeClasses.join(' ');
            }
          }
          const dataIdx = el.getAttribute('data-idx');
          if (dataIdx) {
            newEl.setAttribute('data-idx', dataIdx);
          }
        }

        sanitizeAndAppend(el, newEl);
        destParent.appendChild(newEl);
      }
    }
  };

  sanitizeAndAppend(doc.body, container);
}

/**
 * Aligns sanitized Genius lyrics DOM nodes against LRCLib timestamped lines so Genius
 * lyrics highlight in sync with playback (or gracefully render in static mode).
 */
export function alignGeniusDomWithLyrics(
  rootEl: HTMLElement,
  lrclibLines: readonly LyricLine[],
): void {
  let hasAnyMatches = false;
  if (lrclibLines.length > 0) {
    const walker = document.createTreeWalker(rootEl, NodeFilter.SHOW_TEXT);
    let node = walker.nextNode();
    while (node) {
      const text = (node.textContent ?? '').trim();
      if (text && !(text.startsWith('[') && text.endsWith(']'))) {
        if (findClosestLyricIndex(text, lrclibLines) !== -1) {
          hasAnyMatches = true;
          break;
        }
      }
      node = walker.nextNode();
    }
  }

  const isStaticFallback = !hasAnyMatches;

  const traverse = (element: Element) => {
    const childNodes = Array.from(element.childNodes);
    for (const child of childNodes) {
      if (child.nodeType === Node.TEXT_NODE) {
        const text = child.textContent ?? '';
        const trimmed = text.trim();
        if (!trimmed) continue;

        if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
          const span = document.createElement('span');
          span.className = 'ym-genius-header-label ym-genius-lyric-line ym-fullscreen-lyric-line';
          span.textContent = text;
          element.replaceChild(span, child);
          continue;
        }

        if (isStaticFallback) {
          const span = document.createElement('span');
          span.className = 'ym-genius-lyric-line ym-fullscreen-lyric-line static';
          span.textContent = text;
          element.replaceChild(span, child);
        } else {
          const matchedIdx = findClosestLyricIndex(text, lrclibLines);
          if (matchedIdx !== -1) {
            const span = document.createElement('span');
            span.className = 'ym-genius-lyric-line ym-fullscreen-lyric-line';
            span.setAttribute('data-idx', String(matchedIdx));
            span.textContent = text;
            element.replaceChild(span, child);
          } else {
            child.remove();
          }
        }
      } else if (child.nodeType === Node.ELEMENT_NODE) {
        const childEl = child as Element;
        if (childEl.classList.contains('ym-genius-lyric-line')) continue;
        traverse(childEl);
      }
    }
  };

  traverse(rootEl);

  // Clean up empty wrapper elements left behind after unmatched node pruning
  const cleanupTags = ['a', 'span', 'b', 'i', 'strong', 'em', 'p'];
  let changed = true;
  while (changed) {
    changed = false;
    for (const tag of cleanupTags) {
      for (const el of Array.from(rootEl.querySelectorAll(tag))) {
        if (!el.parentNode) continue;
        const hasImage = Boolean(el.querySelector('img'));
        const hasLine = Boolean(el.querySelector('.ym-genius-lyric-line'));
        if (!(el.textContent ?? '').trim() && !hasImage && !hasLine) {
          el.remove();
          changed = true;
        }
      }
    }
  }

  // Collapse leading or consecutive <br> elements
  for (const br of Array.from(rootEl.querySelectorAll('br'))) {
    if (!br.parentNode) continue;

    let prev = br.previousSibling;
    let isFirst = true;
    while (prev) {
      if (prev.nodeType === Node.ELEMENT_NODE) {
        isFirst = false;
        break;
      }
      if (prev.nodeType === Node.TEXT_NODE && (prev.textContent ?? '').trim()) {
        isFirst = false;
        break;
      }
      prev = prev.previousSibling;
    }
    if (isFirst) {
      br.remove();
      continue;
    }

    let next = br.nextSibling;
    let hasConsecutiveBr = false;
    while (next) {
      if (next.nodeType === Node.ELEMENT_NODE) {
        if ((next as Element).tagName.toLowerCase() === 'br') {
          hasConsecutiveBr = true;
        }
        break;
      }
      if (next.nodeType === Node.TEXT_NODE && (next.textContent ?? '').trim()) {
        break;
      }
      next = next.nextSibling;
    }
    if (hasConsecutiveBr) {
      br.remove();
    }
  }
}
