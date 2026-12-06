import { createEmptyLandingFeedData, landingFeedDataSignal } from './state.ts';
import type {
  ChartEntry,
  ConcertEntry,
  EditorialItemWrapper,
  EditorialSectionConfig,
  InStyleTab,
  LandingFeedData,
  LikesAndHistoryData,
  MixMusicItem,
  NewReleaseEntry,
  PremiereData,
  WaveCategoryGroup,
} from './types.ts';

export const FEED_CACHE_TTL_MS = 180_000;

export const EDITORIAL_TRENDS_SECTIONS: ReadonlyArray<EditorialSectionConfig> = [
  {
    id: 'ml_playlists',
    title: 'Редакция х Алгоритмы',
    description: 'Плейлисты для любого настроения',
    viewAllActionLink: '/entities/editorial-compilation/ml_playlists',
    endpoint: 'https://api.music.yandex.ru/landing/block/editorial/compilation/ml_playlists',
  },
  {
    id: 'editors_playlists',
    title: 'Редакция лайкает',
    description: 'Музыка, которую мы слушаем прямо сейчас',
    viewAllActionLink: '/entities/editorial-compilation/editors_playlists',
    endpoint: 'https://api.music.yandex.ru/landing/block/editorial/compilation/editors_playlists',
  },
  {
    id: 'foreign',
    title: 'Вы могли пропустить',
    description: '',
    viewAllActionLink: '/entities/editorial-compilation/foreign',
    endpoint: 'https://api.music.yandex.ru/landing/block/editorial/compilation/foreign',
  },
  {
    id: 'letnyaya_podborka',
    title: 'Осенняя',
    description: '',
    viewAllActionLink: '/entities/editorial-compilation/letnyaya_podborka',
    endpoint: 'https://api.music.yandex.ru/landing/block/editorial/compilation/letnyaya_podborka',
  },
  {
    id: 'RUSSIA_newcomers',
    title: 'Открытия',
    description: 'Восходящие звёзды музыкальной сцены',
    viewAllActionLink: '/entities/editorial-compilation/RUSSIA_newcomers',
    endpoint: 'https://api.music.yandex.ru/landing/block/editorial/compilation/RUSSIA_newcomers',
  },
  {
    id: 'ALL_isrka',
    title: 'Зажглись от Искры',
    description: 'Взлетели в Моей волне, засияли в нашем плейлисте',
    viewAllActionLink: '/entities/editorial-artists/ALL_isrka',
    testId: 'EDITORIAL_ARTISTS',
    endpoint: 'https://api.music.yandex.ru/landing/block/editorial/artists/ALL_isrka',
  },
  {
    id: 'ALL_albums_with_commentary',
    title: 'Артисты комментируют',
    description: 'Истории создания альбомов от первого лица',
    viewAllActionLink: '/entities/editorial-compilation/ALL_albums_with_commentary',
    endpoint:
      'https://api.music.yandex.ru/landing/block/editorial/compilation/ALL_albums_with_commentary',
  },
  {
    id: 'nitro_playlists',
    title: 'Они взлетели в Нитро',
    description: 'Треки, покорившие Мою волну за последний месяц',
    viewAllActionLink: '/entities/editorial-compilation/nitro_playlists',
    endpoint: 'https://api.music.yandex.ru/landing/block/editorial/compilation/nitro_playlists',
  },
  {
    id: 'RUSSIA_editorial_compilation',
    title: 'Выбор редакции',
    description: 'Лучшие плейлисты по версии музыкальных редакторов',
    viewAllActionLink: '/entities/editorial-compilation/RUSSIA_editorial_compilation',
    endpoint:
      'https://api.music.yandex.ru/landing/block/editorial/compilation/RUSSIA_editorial_compilation',
  },
];

interface StatePatchItem {
  path?: string;
  value?: { items?: MixMusicItem[] };
}

export function extractMixesFromStatePatches(patches?: unknown): MixMusicItem[] | null {
  const source =
    patches ??
    (typeof window !== 'undefined'
      ? (window as unknown as { __STATE_PATCHES__?: unknown }).__STATE_PATCHES__
      : undefined);

  if (!Array.isArray(source)) return null;
  for (const batch of source) {
    if (!Array.isArray(batch)) continue;
    for (const patch of batch as StatePatchItem[]) {
      const path = patch?.path ?? '';
      if (path.includes('blocks/0/data') || path.includes('/landing/tabs/data/1/blocks/0/data')) {
        const items = patch.value?.items;
        if (Array.isArray(items) && items.length > 0 && items.some((it) => Boolean(it?.title))) {
          return items;
        }
      }
    }
  }
  return null;
}

export function parseMixesFromLandingHtml(html: string): MixMusicItem[] | null {
  if (!html || typeof html !== 'string') return null;

  const needle1 = '/landing/tabs/data/1/blocks/0/data';
  const needle2 = '\\u002Flanding\\u002Ftabs\\u002Fdata\\u002F1\\u002Fblocks\\u002F0\\u002Fdata';
  let idx = html.indexOf(needle1);
  if (idx === -1) idx = html.indexOf(needle2);
  if (idx === -1) {
    const moodIdx = html.indexOf('music_moods');
    if (moodIdx !== -1) {
      const itemsBefore = html.lastIndexOf('"items":', moodIdx);
      if (itemsBefore !== -1) idx = itemsBefore;
    }
  }
  if (idx === -1) return null;

  const itemsIdx = html.indexOf('"items":', idx);
  if (itemsIdx === -1) return null;

  const arrStart = html.indexOf('[', itemsIdx);
  if (arrStart === -1) return null;

  let depth = 0;
  let arrEnd = -1;
  for (let i = arrStart; i < html.length; i++) {
    const ch = html[i];
    if (ch === '[') depth++;
    else if (ch === ']') {
      depth--;
      if (depth === 0) {
        arrEnd = i + 1;
        break;
      }
    }
  }

  if (arrEnd === -1) return null;
  try {
    const parsed = JSON.parse(html.slice(arrStart, arrEnd)) as unknown;
    if (
      Array.isArray(parsed) &&
      parsed.length > 0 &&
      parsed.some((it) => Boolean((it as MixMusicItem | null)?.title))
    ) {
      return parsed as MixMusicItem[];
    }
  } catch {
    return null;
  }
  return null;
}

async function fetchJsonSafe(fetchFn: typeof fetch, url: string): Promise<unknown> {
  try {
    const res = await fetchFn(url, { credentials: 'include' });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

async function fetchMixesData(fetchFn: typeof fetch): Promise<MixMusicItem[] | null> {
  const fromPatches = extractMixesFromStatePatches();
  if (fromPatches) return fromPatches;

  try {
    const res = await fetchFn('/landing/main?tab=popular', { credentials: 'include' });
    if (res.ok) {
      const html = await res.text();
      return parseMixesFromLandingHtml(html);
    }
  } catch {
    // Ignore HTML scrape failures
  }
  return null;
}

function unwrapResult<T>(raw: unknown): T | null {
  if (!raw || typeof raw !== 'object') return null;
  const rec = raw as { result?: T };
  return rec.result ?? (raw as T) ?? null;
}

let inFlightPromise: Promise<LandingFeedData> | null = null;

export function resetFeedFetchCache(): void {
  inFlightPromise = null;
  landingFeedDataSignal.value = createEmptyLandingFeedData();
}

/**
 * Fetches all landing feed sections in parallel with a 3-minute cache and partial failure resilience.
 */
export async function fetchLandingFeedData(
  fetchFn: typeof fetch = window.fetch.bind(window),
  force = false,
): Promise<LandingFeedData> {
  const cached = landingFeedDataSignal.value;
  const now = Date.now();
  if (!force && cached.timestamp > 0 && now - cached.timestamp < FEED_CACHE_TTL_MS) {
    return cached;
  }
  if (inFlightPromise && !force) {
    return inFlightPromise;
  }

  inFlightPromise = (async () => {
    const next: LandingFeedData = {
      ...cached,
      editorialCompilations: { ...cached.editorialCompilations },
    };

    const editorialPromises = EDITORIAL_TRENDS_SECTIONS.map((cfg) =>
      fetchJsonSafe(fetchFn, cfg.endpoint),
    );

    const [
      lhRaw,
      mwRaw,
      wavesRaw,
      inStyleRaw,
      nrRaw,
      concertsRaw,
      premRaw,
      amRaw,
      chartRaw,
      mixesRaw,
      ...editorialRaw
    ] = await Promise.all([
      fetchJsonSafe(fetchFn, 'https://api.music.yandex.ru/landing-blocks/likes-and-history'),
      fetchJsonSafe(fetchFn, 'https://api.music.yandex.ru/landing-blocks/mixes-waves'),
      fetchJsonSafe(fetchFn, 'https://api.music.yandex.ru/landing-blocks/waves'),
      fetchJsonSafe(fetchFn, 'https://api.music.yandex.ru/landing-blocks/in-style'),
      fetchJsonSafe(fetchFn, 'https://api.music.yandex.ru/landing-blocks/new-releases'),
      fetchJsonSafe(fetchFn, 'https://api.music.yandex.ru/concerts/landing/personal'),
      fetchJsonSafe(
        fetchFn,
        'https://api.music.yandex.ru/landing/block/premiere/smart-open-playlist/RECENT_TRACKS',
      ),
      fetchJsonSafe(
        fetchFn,
        'https://api.music.yandex.ru/landing/block/editorial/new-releases/ALL_albums_of_the_month',
      ),
      fetchJsonSafe(fetchFn, 'https://api.music.yandex.ru/landing/block/chart'),
      fetchMixesData(fetchFn),
      ...editorialPromises,
    ]);

    const lh = unwrapResult<LikesAndHistoryData>(lhRaw);
    if (lh) next.likesHistory = lh;

    const mw = unwrapResult<{ waves?: WaveCategoryGroup[] }>(mwRaw);
    if (Array.isArray(mw?.waves)) next.mixesWaves = mw.waves;

    const waves = unwrapResult<{ waves?: WaveCategoryGroup[] }>(wavesRaw);
    if (Array.isArray(waves?.waves)) next.waves = waves.waves;

    const inStyle = unwrapResult<{ inStyleTabs?: InStyleTab[] }>(inStyleRaw);
    if (Array.isArray(inStyle?.inStyleTabs)) next.inStyle = inStyle.inStyleTabs;

    const nr = unwrapResult<{ newReleases?: NewReleaseEntry[] }>(nrRaw);
    if (Array.isArray(nr?.newReleases)) next.newReleases = nr.newReleases;

    const concerts = unwrapResult<{ concerts?: ConcertEntry[] }>(concertsRaw);
    if (Array.isArray(concerts?.concerts)) next.concerts = concerts.concerts;

    const premiere = unwrapResult<PremiereData>(premRaw);
    if (premiere) next.premiere = premiere;

    const albumsMonth = unwrapResult<{ newReleases?: NewReleaseEntry[] }>(amRaw);
    if (Array.isArray(albumsMonth?.newReleases)) next.albumsMonth = albumsMonth.newReleases;

    const chart = unwrapResult<{ chart?: { tracks?: ChartEntry[] } | ChartEntry[] }>(chartRaw);
    if (chart?.chart) {
      const tracks = Array.isArray(chart.chart) ? chart.chart : (chart.chart.tracks ?? []);
      if (Array.isArray(tracks)) next.chart = tracks;
    }

    if (Array.isArray(mixesRaw)) {
      next.mixesMusic = mixesRaw.filter((it) =>
        Boolean(it && (it.title || it.covers || it.weblink)),
      );
    }

    editorialRaw.forEach((raw, idx) => {
      const cfg = EDITORIAL_TRENDS_SECTIONS[idx];
      if (!cfg || !raw) return;
      const unwrapped = unwrapResult<{ items?: EditorialItemWrapper[] }>(raw);
      if (Array.isArray(unwrapped?.items)) {
        next.editorialCompilations[cfg.id] = unwrapped.items;
      }
    });

    next.timestamp = Date.now();
    landingFeedDataSignal.value = next;
    return next;
  })().finally(() => {
    inFlightPromise = null;
  });

  return inFlightPromise;
}
