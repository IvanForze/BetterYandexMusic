export interface RztRatings {
  withReviews: number | null;
  withoutReviews: number | null;
  flomaster: number | null;
}

interface RztArtistEntry {
  title?: string;
  name?: string;
}

interface RztReleaseRecord {
  title?: string;
  artists?: Array<string | RztArtistEntry>;
  meta?: {
    total_rating?: number | null;
    score_reviews_avg?: number | null;
    users_avg_total?: number | null;
  };
}

export function rztNormalizeText(text: string): string {
  if (!text) return '';
  return text
    .toLowerCase()
    .replace(/\u200b|\u200c|\u200d|\uFEFF/g, '')
    .replace(/[^a-zа-яё0-9\s\-_]/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function rztHasArtistMatch(
  artistListOrString: ReadonlyArray<string | RztArtistEntry> | string | undefined,
  targetArtist: string,
): boolean {
  if (!targetArtist) return true;
  const cleanTarget = rztNormalizeText(targetArtist);
  if (!cleanTarget) return true;

  let artistNames: string[] = [];
  if (Array.isArray(artistListOrString)) {
    artistNames = artistListOrString.map((a) =>
      typeof a === 'string' ? a : (a.title ?? a.name ?? ''),
    );
  } else if (typeof artistListOrString === 'string') {
    artistNames = [artistListOrString];
  }

  const combined = artistNames.map((a) => rztNormalizeText(a)).join(' ');
  if (combined && (combined.includes(cleanTarget) || cleanTarget.includes(combined))) {
    return true;
  }

  const targetTokens = targetArtist
    .split(/(?:feat\.?|feat|&|,|\bи\b|\/|\+)/i)
    .map((a) => rztNormalizeText(a))
    .filter(Boolean);

  for (const token of targetTokens) {
    if (combined.includes(token)) return true;
    for (const artist of artistNames) {
      const cleanArtist = rztNormalizeText(artist);
      if (cleanArtist && (cleanArtist.includes(token) || token.includes(cleanArtist))) {
        return true;
      }
    }
  }

  return false;
}

export function buildRztSearchUrl(trackTitle: string): string {
  const cleanTitle = trackTitle.replace(/[([{].*?[)\]}]/g, '').trim();
  const query = cleanTitle || trackTitle;
  return `https://risazatvorchestvo.com/search?query=${encodeURIComponent(query)}&type=releases`;
}

export function parseRztRscReleases(html: string): RztReleaseRecord[] {
  const releases: RztReleaseRecord[] = [];
  const unescaped = html.replace(/\\"/g, '"').replace(/\\\\/g, '\\');

  const fullRegex =
    /"data"\s*:\s*(\{\s*"kind"\s*:\s*"release"[\s\S]*?"nestEnabled"\s*:\s*true\s*\})/g;
  let match = fullRegex.exec(unescaped);
  while (match !== null) {
    try {
      const parsed = JSON.parse(match[1] ?? '') as RztReleaseRecord;
      if (parsed?.title) {
        releases.push(parsed);
      }
    } catch {
      // Ignore malformed JSON slice
    }
    match = fullRegex.exec(unescaped);
  }

  if (releases.length === 0) {
    const blockRegex =
      /"kind"\s*:\s*"release"[\s\S]*?"title"\s*:\s*"([^"]+)"[\s\S]*?"artists"\s*:\s*(\[[^\]]*\])[\s\S]*?"meta"\s*:\s*\{([^}]+)\}/g;
    let bMatch = blockRegex.exec(unescaped);
    while (bMatch !== null) {
      const title = bMatch[1] ?? '';
      let artists: Array<string | RztArtistEntry> = [];
      let meta: RztReleaseRecord['meta'] = {};
      try {
        artists = JSON.parse(bMatch[2] ?? '[]') as Array<string | RztArtistEntry>;
      } catch {
        // Ignore artist parse error
      }
      try {
        meta = JSON.parse(`{${bMatch[3] ?? ''}}`) as RztReleaseRecord['meta'];
      } catch {
        // Ignore meta parse error
      }
      if (title) {
        releases.push({ title, artists, meta });
      }
      bMatch = blockRegex.exec(unescaped);
    }
  }

  return releases;
}

function metaToRatings(meta: RztReleaseRecord['meta'], allowZeroFlomaster: boolean): RztRatings {
  const total = meta?.total_rating;
  const reviews = meta?.score_reviews_avg;
  const users = meta?.users_avg_total;
  return {
    flomaster:
      typeof total === 'number' && (total > 0 || (allowZeroFlomaster && total === 0))
        ? total
        : null,
    withReviews: typeof reviews === 'number' && reviews > 0 ? reviews : null,
    withoutReviews: typeof users === 'number' && users > 0 ? users : null,
  };
}

function extractCirclesFromHtmlChunk(chunk: string): RztRatings | null {
  const circleRegex =
    /(?:rounded-full|size-8|size-7|size-12)[^>]*>\s*(?:<span[^>]*>)?\s*([0-9]{1,3})\s*(?:<\/span>)?\s*<\/div>/g;
  const matches = [...chunk.matchAll(circleRegex)]
    .map((m) => Number.parseInt(m[1] ?? '', 10))
    .filter((n) => Number.isFinite(n) && n >= 0 && n <= 100);

  if (matches.length >= 2) {
    return {
      withReviews: matches[0] ?? null,
      withoutReviews: matches[1] ?? null,
      flomaster: matches[2] ?? null,
    };
  }
  return null;
}

export function parseRztScoresFromHtml(
  html: string,
  trackTitle: string,
  artistName: string,
): RztRatings | null {
  if (!html) return null;
  const titleClean = rztNormalizeText(trackTitle);
  const simpleTitle = rztNormalizeText(trackTitle.split(/[([/]/)[0] ?? '');

  // 1. Next.js RSC structured release data
  const releases = parseRztRscReleases(html);
  if (releases.length > 0) {
    for (const rel of releases) {
      const relTitle = rztNormalizeText(rel.title ?? '');
      if (!relTitle) continue;
      if (
        relTitle === titleClean ||
        relTitle === simpleTitle ||
        titleClean.includes(relTitle) ||
        relTitle.includes(titleClean)
      ) {
        if (rztHasArtistMatch(rel.artists, artistName)) {
          return metaToRatings(rel.meta, true);
        }
      }
    }

    for (const rel of releases) {
      const relTitle = rztNormalizeText(rel.title ?? '');
      if (relTitle && (relTitle === titleClean || relTitle === simpleTitle)) {
        return metaToRatings(rel.meta, false);
      }
    }
  }

  // 2. Fallback: circle score badges in rendered HTML
  const unescaped = html.replace(/\\"/g, '"').replace(/\\\\/g, '\\');
  const lower = unescaped.toLowerCase();
  const indices: number[] = [];

  if (titleClean) {
    let idx = lower.indexOf(titleClean);
    while (idx !== -1) {
      indices.push(idx);
      idx = lower.indexOf(titleClean, idx + 1);
    }
  }
  if (indices.length === 0 && simpleTitle && simpleTitle !== titleClean) {
    let idx2 = lower.indexOf(simpleTitle);
    while (idx2 !== -1) {
      indices.push(idx2);
      idx2 = lower.indexOf(simpleTitle, idx2 + 1);
    }
  }

  for (const pos of indices) {
    const chunk = unescaped.slice(pos, pos + 4000);
    if (rztHasArtistMatch(chunk, artistName)) {
      const scores = extractCirclesFromHtmlChunk(chunk);
      if (scores) return scores;
    }
  }

  const firstPos = indices[0];
  if (firstPos !== undefined) {
    const chunk = unescaped.slice(firstPos, firstPos + 4000);
    const scores = extractCirclesFromHtmlChunk(chunk);
    if (scores) return scores;
  }

  return null;
}
