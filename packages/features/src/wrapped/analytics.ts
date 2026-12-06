import type {
  CollaborationNode,
  CollaborationPair,
  CollaborationStats,
  CompletionStats,
  DailyTopTrack,
  EraCounts,
  MonthlyTopTrack,
  ObsessionStats,
  PaletteGenreItem,
  PeriodComparison,
  ResolvedWrappedTrack,
  TasteEvolutionData,
  TasteEvolutionSeries,
  TasteRadarAxis,
  TopArtistItem,
  TopGenreItem,
  TopTrackItem,
  WrappedArtistRecord,
  WrappedListenRecord,
  WrappedPeriod,
  WrappedStats,
  WrappedTrackRecord,
} from './types.ts';

export const DEFAULT_WRAPPED_COVER =
  'https://music.yandex.ru/blocks/playlist-cover/playlist-cover_like.png';

const MONTHS_GENITIVE_RU = [
  'января',
  'февраля',
  'марта',
  'апреля',
  'мая',
  'июня',
  'июля',
  'августа',
  'сентября',
  'октября',
  'ноября',
  'декабря',
];

const DAYS_RU = ['Воскресенье', 'Понедельник', 'Вторник', 'Среда', 'Четверг', 'Пятница', 'Суббота'];

const EVOLUTION_PALETTE = ['#ffdb4d', '#ff9f43', '#ff6b6b', '#54a0ff', '#a29bfe'] as const;

const GENRE_DICT: Record<string, { name: string; color: string }> = {
  rusrap: { name: 'Русский Рэп', color: '#9b5de5' },
  ruspop: { name: 'Русский Поп', color: '#f15bb5' },
  rusrock: { name: 'Русский Рок', color: '#e63946' },
  pop: { name: 'Поп-музыка', color: '#00bbf9' },
  rap: { name: 'Рэп / Хип-хоп', color: '#3f37c9' },
  hiphop: { name: 'Хип-хоп', color: '#54a0ff' },
  foreignrap: { name: 'Зарубежный Рэп', color: '#7c5dfa' },
  rock: { name: 'Рок', color: '#e63946' },
  punk: { name: 'Панк', color: '#ff595e' },
  postpunk: { name: 'Пост-панк', color: '#ef476f' },
  alternative: { name: 'Альтернатива', color: '#a8dadc' },
  electronic: { name: 'Электроника', color: '#00f5d4' },
  phonk: { name: 'Фонк', color: '#ff9f1c' },
  house: { name: 'Хаус', color: '#2ec4b6' },
  techno: { name: 'Техно', color: '#00b4d8' },
  dnb: { name: 'Drum & Bass', color: '#06d6a0' },
  trance: { name: 'Транс', color: '#4cc9f0' },
  dubstep: { name: 'Дабстеп', color: '#7209b7' },
  ambient: { name: 'Эмбиент', color: '#8ecae6' },
  dance: { name: 'Танцевальная', color: '#fee440' },
  indie: { name: 'Инди', color: '#48cae4' },
  'local-indie': { name: 'Локальный инди', color: '#0096c7' },
  metal: { name: 'Метал', color: '#64748b' },
  jazz: { name: 'Джаз', color: '#fb8500' },
  blues: { name: 'Блюз', color: '#3a86ff' },
  classical: { name: 'Классика', color: '#e0e0e0' },
  soundtrack: { name: 'Саундтреки', color: '#ffb703' },
  rnb: { name: 'R&B', color: '#9d4edd' },
  soul: { name: 'Соул', color: '#f77f00' },
  funk: { name: 'Фанк', color: '#fcbf49' },
  disco: { name: 'Диско', color: '#ff4d6d' },
  kpop: { name: 'K-Pop', color: '#ff70a6' },
  lofi: { name: 'Лоу-фай', color: '#b5e2fa' },
  chillout: { name: 'Чиллаут', color: '#90e0ef' },
  latin: { name: 'Латино', color: '#ff477e' },
  folk: { name: 'Фолк', color: '#ad2831' },
  reggae: { name: 'Регги', color: '#52b788' },
  country: { name: 'Кантри', color: '#dda15e' },
  shanson: { name: 'Шансон', color: '#bc6c25' },
  estrada: { name: 'Эстрада', color: '#ff99c8' },
};

const DAY_MS = 24 * 60 * 60 * 1000;
const MARATHON_GAP_MS = 15 * 60 * 1000;

export function formatGenreName(code: string): string {
  const clean = code.toLowerCase().trim();
  const dict = GENRE_DICT[clean];
  if (dict) return dict.name;
  return clean ? clean.charAt(0).toUpperCase() + clean.slice(1) : code;
}

export function normalizeCoverUrl(cover?: string | null): string {
  if (!cover) return DEFAULT_WRAPPED_COVER;
  if (cover.startsWith('http://') || cover.startsWith('https://')) return cover;
  if (cover.startsWith('//')) return `https:${cover}`;
  return `https://${cover}`;
}

function hashColor(seed: string): string {
  const sum = seed.split('').reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
  const hex = Math.floor((Math.abs(Math.sin(sum) * 16777215) % 1 || 0.35) * 16777215)
    .toString(16)
    .padStart(6, '0');
  return `#${hex}`;
}

function formatDateRu(ts: number): string {
  const d = new Date(ts);
  const monthName = MONTHS_GENITIVE_RU[d.getMonth()] ?? '';
  return `${d.getDate()} ${monthName} ${d.getFullYear()}`;
}

function toDayKey(ts: number): string {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate(),
  ).padStart(2, '0')}`;
}

function resolveTrackRecord(
  rawTrack: WrappedTrackRecord,
  artistsMap: ReadonlyMap<string, WrappedArtistRecord>,
): ResolvedWrappedTrack {
  const resolvedArtists: WrappedArtistRecord[] = Array.isArray(rawTrack.artists)
    ? rawTrack.artists.map((artistId) => {
        const artistObj = artistsMap.get(String(artistId));
        return {
          id: String(artistId),
          name: artistObj?.name || 'Неизвестный исполнитель',
          cover: artistObj?.cover ? normalizeCoverUrl(artistObj.cover) : '',
        };
      })
    : [];

  return {
    ...rawTrack,
    cover: normalizeCoverUrl(rawTrack.cover),
    artists: resolvedArtists,
  };
}

function resolveArtistNames(
  artistIds: ReadonlyArray<string | WrappedArtistRecord> | undefined,
  artistsMap: ReadonlyMap<string, WrappedArtistRecord>,
): string {
  if (!Array.isArray(artistIds)) return '';
  return artistIds
    .map((entry) => {
      if (entry && typeof entry === 'object') {
        return entry.name || 'Неизвестный исполнитель';
      }
      const found = artistsMap.get(String(entry));
      return found?.name ?? String(entry);
    })
    .filter(Boolean)
    .join(', ');
}

export function filterListensByPeriod(
  listens: readonly WrappedListenRecord[],
  period: WrappedPeriod,
  now = Date.now(),
): { current: WrappedListenRecord[]; previous: WrappedListenRecord[] | null } {
  if (period === 'all') {
    return { current: [...listens], previous: null };
  }

  let startMs: number;
  let prevStartMs: number;
  let prevEndMs: number;

  if (period === '7d') {
    startMs = now - 7 * DAY_MS;
    prevStartMs = startMs - 7 * DAY_MS;
    prevEndMs = startMs;
  } else if (period === '30d') {
    startMs = now - 30 * DAY_MS;
    prevStartMs = startMs - 30 * DAY_MS;
    prevEndMs = startMs;
  } else {
    const yearStart = new Date(new Date(now).getFullYear(), 0, 1).getTime();
    const prevYearStart = new Date(new Date(now).getFullYear() - 1, 0, 1).getTime();
    startMs = yearStart;
    prevStartMs = prevYearStart;
    prevEndMs = yearStart;
  }

  const current: WrappedListenRecord[] = [];
  const previous: WrappedListenRecord[] = [];
  for (const item of listens) {
    if (item.timestamp >= startMs && item.timestamp <= now + DAY_MS) {
      current.push(item);
    } else if (item.timestamp >= prevStartMs && item.timestamp < prevEndMs) {
      previous.push(item);
    }
  }
  return { current, previous };
}

function computeDeltaPct(current: number, prev: number): number | null {
  if (prev <= 0) return null;
  return Math.round(((current - prev) / prev) * 100);
}

function computeListeningStreaks(
  dayKeys: readonly string[],
  now: number,
): {
  longestDays: number;
  currentDays: number;
} {
  if (dayKeys.length === 0) return { longestDays: 0, currentDays: 0 };

  const uniqueEpochDays = Array.from(
    new Set(
      dayKeys.map((key) => {
        const [y, m, d] = key.split('-').map((n) => Number.parseInt(n, 10));
        return Math.floor(Date.UTC(y || 1970, (m || 1) - 1, d || 1) / DAY_MS);
      }),
    ),
  ).sort((a, b) => a - b);

  let longest = 1;
  let run = 1;
  for (let i = 1; i < uniqueEpochDays.length; i++) {
    const prev = uniqueEpochDays[i - 1] ?? 0;
    const curr = uniqueEpochDays[i] ?? 0;
    if (curr === prev + 1) {
      run++;
      if (run > longest) longest = run;
    } else {
      run = 1;
    }
  }

  // Current streak is active if user listened today or yesterday
  const nowDate = new Date(now);
  const todayEpoch = Math.floor(
    Date.UTC(nowDate.getFullYear(), nowDate.getMonth(), nowDate.getDate()) / DAY_MS,
  );
  const lastDay = uniqueEpochDays[uniqueEpochDays.length - 1] ?? -1;
  let currentDays = 0;
  if (todayEpoch - lastDay <= 1) {
    currentDays = 1;
    for (let i = uniqueEpochDays.length - 2; i >= 0; i--) {
      const curr = uniqueEpochDays[i + 1] ?? 0;
      const prev = uniqueEpochDays[i] ?? 0;
      if (curr === prev + 1) {
        currentDays++;
      } else {
        break;
      }
    }
  }

  return { longestDays: longest, currentDays };
}

function buildEvolutionSeries(
  monthlyBuckets: ReadonlyArray<Record<string, number>>,
  topIds: readonly string[],
  labelResolver: (id: string) => string,
  colorResolver: (id: string, idx: number) => string,
): TasteEvolutionSeries[] {
  const series = topIds.map((id, idx) => {
    const values = new Array<number>(12).fill(0);
    for (let m = 0; m < 12; m++) {
      values[m] = monthlyBuckets[m]?.[id] ?? 0;
    }
    return {
      id,
      label: labelResolver(id),
      color: colorResolver(id, idx),
      values,
      ranks: new Array<number | null>(12).fill(null),
    };
  });

  // Compute monthly ranks 1..N among the top series (null if 0 listens that month)
  for (let m = 0; m < 12; m++) {
    const active = series
      .map((s, idx) => ({ idx, val: s.values[m] ?? 0 }))
      .filter((entry) => entry.val > 0)
      .sort((a, b) => b.val - a.val);

    active.forEach((entry, rankIdx) => {
      const target = series[entry.idx];
      if (target) {
        target.ranks[m] = rankIdx + 1;
      }
    });
  }

  return series;
}

export interface AggregateStatsOptions {
  previousListens?: readonly WrappedListenRecord[] | null;
  now?: number;
}

/**
 * Pure aggregation engine for Local Wrapped statistics.
 * Compatible 1:1 with the IndexedDB records written by legacy BetterYandexMusic.
 */
export function aggregateWrappedStats(
  listens: readonly WrappedListenRecord[],
  tracksMap: ReadonlyMap<string, WrappedTrackRecord>,
  artistsMap: ReadonlyMap<string, WrappedArtistRecord>,
  options?: AggregateStatsOptions,
): WrappedStats {
  const now = options?.now ?? Date.now();
  const totalListens = listens.length;
  let totalDurationSec = 0;

  const trackCounts: Record<string, number> = {};
  const artistCounts: Record<string, number> = {};
  const artistDuration: Record<string, number> = {};
  const genreCounts: Record<string, number> = {};

  const listensByMonth = new Array<number>(12).fill(0);
  const hourlyListens = new Array<number>(24).fill(0);
  const weeklyListens = new Array<number>(7).fill(0);

  const eraCounts: EraCounts = {
    '2020s': 0,
    '2010s': 0,
    '2000s': 0,
    '90s': 0,
    Earlier: 0,
  };
  let explicitCount = 0;
  let nightListensCount = 0;
  let yearSum = 0;
  let yearCount = 0;

  const monthlyTrackCounts: Array<Record<string, number>> = Array.from({ length: 12 }, () => ({}));
  const monthlyGenreCounts: Array<Record<string, number>> = Array.from({ length: 12 }, () => ({}));
  const monthlyArtistCounts: Array<Record<string, number>> = Array.from({ length: 12 }, () => ({}));

  const dailyListens: Record<string, number> = {};
  const dailyListensDuration: Record<string, number> = {};
  const dailyTrackCounts: Record<string, Record<string, number>> = {};
  const slotCounts: Record<string, number> = {};
  let weekdayListensCount = 0;
  let weekendListensCount = 0;

  // Completion tracking
  let completedCount = 0;
  let completionTrackedCount = 0;
  const trackCompletionAgg: Record<string, { ratioSum: number; count: number }> = {};

  // Collaboration tracking
  const pairStats = new Map<
    string,
    { idA: string; idB: string; trackIds: Set<string>; listens: number }
  >();

  for (const listen of listens) {
    const strTrackId = String(listen.trackId);
    const track = tracksMap.get(strTrackId);
    if (!track) continue;

    const trackDur = track.duration || 0;
    totalDurationSec += trackDur;

    trackCounts[strTrackId] = (trackCounts[strTrackId] ?? 0) + 1;

    const listenDate = new Date(listen.timestamp);
    const month = listenDate.getMonth();
    const hour = listenDate.getHours();
    const day = listenDate.getDay();

    const uniqueTrackArtistIds: string[] = [];
    if (Array.isArray(track.artists)) {
      const seenArtists = new Set<string>();
      for (const artistId of track.artists) {
        const strArtistId = String(artistId);
        if (!strArtistId || seenArtists.has(strArtistId)) continue;
        seenArtists.add(strArtistId);
        uniqueTrackArtistIds.push(strArtistId);

        artistCounts[strArtistId] = (artistCounts[strArtistId] ?? 0) + 1;
        artistDuration[strArtistId] = (artistDuration[strArtistId] ?? 0) + trackDur;

        const mArtistBucket = monthlyArtistCounts[month];
        if (mArtistBucket) {
          mArtistBucket[strArtistId] = (mArtistBucket[strArtistId] ?? 0) + 1;
        }
      }
    }

    // Track artist collaborations (tracks with 2+ artists)
    if (uniqueTrackArtistIds.length >= 2) {
      for (let i = 0; i < uniqueTrackArtistIds.length; i++) {
        for (let j = i + 1; j < uniqueTrackArtistIds.length; j++) {
          const a = uniqueTrackArtistIds[i] ?? '';
          const b = uniqueTrackArtistIds[j] ?? '';
          if (!a || !b) continue;
          const [idA, idB] = a < b ? [a, b] : [b, a];
          const pairKey = `${idA}::${idB}`;
          let entry = pairStats.get(pairKey);
          if (!entry) {
            entry = { idA, idB, trackIds: new Set<string>(), listens: 0 };
            pairStats.set(pairKey, entry);
          }
          entry.trackIds.add(strTrackId);
          entry.listens++;
        }
      }
    }

    if (track.genre) {
      const cleanGenre = track.genre.toLowerCase().trim();
      genreCounts[cleanGenre] = (genreCounts[cleanGenre] ?? 0) + 1;
      const mGenreBucket = monthlyGenreCounts[month];
      if (mGenreBucket) {
        mGenreBucket[cleanGenre] = (mGenreBucket[cleanGenre] ?? 0) + 1;
      }
    }

    if (track.year) {
      const year = Number(track.year);
      if (Number.isFinite(year) && year > 1900 && year <= 2100) {
        yearSum += year;
        yearCount++;
      }
      if (year >= 2020) eraCounts['2020s']++;
      else if (year >= 2010) eraCounts['2010s']++;
      else if (year >= 2000) eraCounts['2000s']++;
      else if (year >= 1990) eraCounts['90s']++;
      else eraCounts.Earlier++;
    }

    if (track.explicit) {
      explicitCount++;
    }

    if (hour >= 22 || hour < 5) {
      nightListensCount++;
    }

    // Completion ratio
    if (trackDur > 0) {
      const listened = listen.durationListened > 0 ? listen.durationListened : trackDur;
      const ratio = Math.min(1, Math.max(0, listened / trackDur));
      completionTrackedCount++;
      if (ratio >= 0.85) completedCount++;
      let agg = trackCompletionAgg[strTrackId];
      if (!agg) {
        agg = { ratioSum: 0, count: 0 };
        trackCompletionAgg[strTrackId] = agg;
      }
      agg.ratioSum += ratio;
      agg.count++;
    }

    listensByMonth[month] = (listensByMonth[month] ?? 0) + 1;
    const monthBucket = monthlyTrackCounts[month];
    if (monthBucket) {
      monthBucket[strTrackId] = (monthBucket[strTrackId] ?? 0) + 1;
    }

    hourlyListens[hour] = (hourlyListens[hour] ?? 0) + 1;
    weeklyListens[day] = (weeklyListens[day] ?? 0) + 1;

    if (day === 0 || day === 6) weekendListensCount++;
    else weekdayListensCount++;

    const dateStr = toDayKey(listen.timestamp);
    dailyListens[dateStr] = (dailyListens[dateStr] ?? 0) + 1;
    dailyListensDuration[dateStr] =
      (dailyListensDuration[dateStr] ?? 0) + (listen.durationListened || trackDur);

    let dayTracks = dailyTrackCounts[dateStr];
    if (!dayTracks) {
      dayTracks = {};
      dailyTrackCounts[dateStr] = dayTracks;
    }
    dayTracks[strTrackId] = (dayTracks[strTrackId] ?? 0) + 1;

    const slotKey = `${day}_${hour}`;
    slotCounts[slotKey] = (slotCounts[slotKey] ?? 0) + 1;
  }

  const topTracks: TopTrackItem[] = Object.entries(trackCounts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([id, count]) => {
      const rawTrack = tracksMap.get(String(id));
      if (!rawTrack) return { track: null, count };
      return { track: resolveTrackRecord(rawTrack, artistsMap), count };
    });

  const sortedArtists = Object.entries(artistDuration)
    .sort((a, b) => b[1] - a[1])
    .map(([id, duration]): TopArtistItem => {
      const artistObj = artistsMap.get(String(id));
      return {
        artist: artistObj
          ? {
              ...artistObj,
              cover: artistObj.cover ? normalizeCoverUrl(artistObj.cover) : '',
            }
          : undefined,
        duration,
        count: artistCounts[id] ?? 0,
      };
    });

  const topArtists = sortedArtists.slice(0, 10);
  const topArtistsBubble = sortedArtists.slice(0, 15);

  const sortedGenreEntries = Object.entries(genreCounts).sort((a, b) => b[1] - a[1]);
  const topGenres: TopGenreItem[] = sortedGenreEntries.slice(0, 5).map(([code, count]) => ({
    code,
    name: formatGenreName(code),
    count,
  }));

  const explicitPercentage =
    totalListens > 0 ? Math.round((explicitCount / totalListens) * 100) : 0;

  // Listening persona
  const topArtistDurationSec = topArtists[0]?.duration ?? 0;
  const topArtistPercent =
    totalDurationSec > 0 ? (topArtistDurationSec / totalDurationSec) * 100 : 0;

  const totalEraCount = Object.values(eraCounts).reduce((a, b) => a + b, 0);
  const olderEraCount = eraCounts['2000s'] + eraCounts['90s'] + eraCounts.Earlier;
  const olderEraPercent = totalEraCount > 0 ? (olderEraCount / totalEraCount) * 100 : 0;

  const uniqueTracksCount = Object.keys(trackCounts).length;
  const uniqueArtistsCount = Object.keys(artistCounts).length;
  const uniqueGenresCount = sortedGenreEntries.length;
  const explorerRatio = totalListens > 0 ? uniqueArtistsCount / totalListens : 0;
  const peakHour = hourlyListens.indexOf(Math.max(...hourlyListens));

  let personaName = 'Меломан';
  let personaDescription =
    'Вы любите самую разную музыку и находите идеальный баланс во всех жанрах и эпохах.';
  if (olderEraPercent > 30) {
    personaName = 'Путешественник во времени';
    personaDescription =
      'Ваше сердце бьется под ритмы прошлых десятилетий. Вы цените классику и проверенные временем хиты.';
  } else if (topArtistPercent > 25) {
    personaName = 'Преданный фанат';
    const artistName = topArtists[0]?.artist?.name || 'своего любимого артиста';
    personaDescription = `Вы невероятно верны своему вкусу. Ваше прослушивание во многом крутится вокруг творчества ${artistName}.`;
  } else if (explorerRatio > 0.5) {
    personaName = 'Первооткрыватель';
    personaDescription =
      'Вы постоянно ищете новое звучание. Ваша фонотека полна уникальных имен, а знакомые треки редко повторяются.';
  } else if (peakHour >= 0 && peakHour < 6) {
    personaName = 'Ночная сова';
    personaDescription =
      'Для вас музыка — лучший спутник под покровом ночи. Вы часто слушаете треки, когда весь остальной мир спит.';
  } else if (peakHour >= 6 && peakHour < 12) {
    personaName = 'Ранняя пташка';
    personaDescription =
      'Музыка заряжает вас энергией на весь день. Вы предпочитаете слушать любимые плейлисты в утренние часы.';
  }

  // Monthly top tracks
  const monthlyTopTracks: Array<MonthlyTopTrack | null> = new Array(12).fill(null);
  for (let m = 0; m < 12; m++) {
    const entries = Object.entries(monthlyTrackCounts[m] ?? {});
    if (entries.length === 0) continue;
    entries.sort((a, b) => b[1] - a[1]);
    const topEntry = entries[0];
    if (!topEntry) continue;
    const [trackId, count] = topEntry;
    const track = tracksMap.get(String(trackId));
    if (!track) continue;

    monthlyTopTracks[m] = {
      trackId,
      albumId: track.albumId ?? null,
      title: track.title,
      cover: normalizeCoverUrl(track.cover),
      artist: resolveArtistNames(track.artists, artistsMap),
      count,
    };
  }

  // Daily top track
  const dailyTopTrack: Record<string, DailyTopTrack> = {};
  for (const [dStr, counts] of Object.entries(dailyTrackCounts)) {
    const entries = Object.entries(counts);
    if (entries.length === 0) continue;
    entries.sort((a, b) => b[1] - a[1]);
    const topEntry = entries[0];
    if (!topEntry) continue;
    const [trackId, count] = topEntry;
    const track = tracksMap.get(String(trackId));
    if (!track) continue;
    dailyTopTrack[dStr] = {
      title: track.title,
      artist: resolveArtistNames(track.artists, artistsMap),
      count,
    };
  }

  // Personal records
  let peakDay = '-';
  let peakDayCount = 0;
  const dailyEntries = Object.entries(dailyListens);
  if (dailyEntries.length > 0) {
    dailyEntries.sort((a, b) => b[1] - a[1]);
    const best = dailyEntries[0];
    if (best) {
      peakDayCount = best[1];
      const parts = best[0].split('-');
      const y = parts[0];
      const m = Number.parseInt(parts[1] ?? '1', 10);
      const d = Number.parseInt(parts[2] ?? '1', 10);
      const monthName = MONTHS_GENITIVE_RU[m - 1] ?? '';
      peakDay = y && monthName ? `${d} ${monthName} ${y}` : best[0];
    }
  }

  const weekdayPercent =
    totalListens > 0 ? Math.round((weekdayListensCount / totalListens) * 100) : 0;
  const weekendPercent =
    totalListens > 0 ? Math.round((weekendListensCount / totalListens) * 100) : 0;

  let favSlot = '-';
  const slotEntries = Object.entries(slotCounts);
  if (slotEntries.length > 0) {
    slotEntries.sort((a, b) => b[1] - a[1]);
    const bestSlot = slotEntries[0];
    if (bestSlot) {
      const [dayStr, hourStr] = bestSlot[0].split('_');
      const dayName = DAYS_RU[Number.parseInt(dayStr ?? '0', 10)] ?? '';
      if (dayName) {
        favSlot = `${dayName}, около ${hourStr}:00`;
      }
    }
  }

  const avgTrackDurationMin =
    totalListens > 0 ? Math.round((totalDurationSec / totalListens / 60) * 10) / 10 : 0;

  // Genre palette
  const top3Genres: PaletteGenreItem[] = sortedGenreEntries.slice(0, 3).map(([code, count]) => {
    const dict = GENRE_DICT[code];
    return {
      code,
      name: dict?.name ?? formatGenreName(code),
      color: dict?.color ?? hashColor(code),
      count,
    };
  });

  let paletteGradient =
    'linear-gradient(135deg, rgba(255, 255, 255, 0.05) 0%, rgba(255, 255, 255, 0.02) 100%)';
  if (top3Genres.length === 1 && top3Genres[0]) {
    paletteGradient = `linear-gradient(135deg, ${top3Genres[0].color}25 0%, ${top3Genres[0].color}08 100%)`;
  } else if (top3Genres.length === 2 && top3Genres[0] && top3Genres[1]) {
    paletteGradient = `linear-gradient(135deg, ${top3Genres[0].color}25 0%, ${top3Genres[1].color}14 100%)`;
  } else if (top3Genres.length >= 3 && top3Genres[0] && top3Genres[1] && top3Genres[2]) {
    paletteGradient = `linear-gradient(135deg, ${top3Genres[0].color}25 0%, ${top3Genres[1].color}16 50%, ${top3Genres[2].color}10 100%)`;
  }

  // Period comparison (current vs previous window)
  let periodComparison: PeriodComparison | null = null;
  if (options?.previousListens) {
    let prevDurationSec = 0;
    for (const prev of options.previousListens) {
      const t = tracksMap.get(String(prev.trackId));
      if (t) prevDurationSec += t.duration || 0;
    }
    periodComparison = {
      listensDeltaPct: computeDeltaPct(totalListens, options.previousListens.length),
      hoursDeltaPct: computeDeltaPct(totalDurationSec, prevDurationSec),
      prevListens: options.previousListens.length,
    };
  }

  // Taste Radar (6 normalized axes: 0..100)
  const noveltyScore =
    totalListens > 0 ? Math.min(100, Math.round((uniqueTracksCount / totalListens) * 100)) : 0;
  const top5Listens = topTracks.slice(0, 5).reduce((sum, item) => sum + item.count, 0);
  const loyaltyScore =
    totalListens > 0 ? Math.min(100, Math.round((top5Listens / totalListens) * 100)) : 0;
  const currentYear = new Date(now).getFullYear();
  const avgYear = yearCount > 0 ? Math.round(yearSum / yearCount) : currentYear;
  const freshnessScore =
    yearCount > 0
      ? Math.min(
          100,
          Math.max(0, Math.round(((avgYear - 1985) / Math.max(1, currentYear - 1985)) * 100)),
        )
      : 50;
  const nightScore = totalListens > 0 ? Math.round((nightListensCount / totalListens) * 100) : 0;
  const diversityScore =
    uniqueGenresCount > 0 ? Math.min(100, Math.round((uniqueGenresCount / 8) * 100)) : 0;

  const tasteRadar: TasteRadarAxis[] = [
    {
      key: 'novelty',
      label: 'Новизна',
      value: noveltyScore,
      detail: `${uniqueTracksCount} уникальных из ${totalListens} прослушиваний`,
    },
    {
      key: 'loyalty',
      label: 'Верность',
      value: loyaltyScore,
      detail: `${loyaltyScore}% прослушиваний — ваши топ-5 треков`,
    },
    {
      key: 'freshness',
      label: 'Свежесть',
      value: freshnessScore,
      detail: yearCount > 0 ? `Средний год релизов — ${avgYear}` : 'Нет данных по годам',
    },
    {
      key: 'night',
      label: 'Ночной режим',
      value: nightScore,
      detail: `${nightScore}% треков включено с 22:00 до 05:00`,
    },
    {
      key: 'diversity',
      label: 'Жанры',
      value: diversityScore,
      detail: `${uniqueGenresCount} разных жанров в истории`,
    },
    {
      key: 'explicit',
      label: 'Explicit',
      value: explicitPercentage,
      detail: `${explicitPercentage}% треков с пометкой E`,
    },
  ];

  // Taste Evolution by month (Streamgraph + Bump Chart)
  const top5GenreCodes = sortedGenreEntries.slice(0, 5).map(([code]) => code);
  const top5ArtistIds = sortedArtists
    .slice(0, 5)
    .map((a) => a.artist?.id)
    .filter((id): id is string => Boolean(id));

  const evolutionByMonth: TasteEvolutionData = {
    genres: buildEvolutionSeries(
      monthlyGenreCounts,
      top5GenreCodes,
      (code) => formatGenreName(code),
      (_code, idx) => EVOLUTION_PALETTE[idx % EVOLUTION_PALETTE.length] ?? '#ffdb4d',
    ),
    artists: buildEvolutionSeries(
      monthlyArtistCounts,
      top5ArtistIds,
      (id) => artistsMap.get(id)?.name ?? 'Неизвестный',
      (_id, idx) => EVOLUTION_PALETTE[idx % EVOLUTION_PALETTE.length] ?? '#ffdb4d',
    ),
  };

  // Obsession / Binge Detection (chronological scan)
  const chronological = [...listens].sort((a, b) => a.timestamp - b.timestamp);
  let bestTrackStreakId: string | null = null;
  let bestTrackStreakCount = 0;
  let bestTrackStreakTs = 0;

  let curTrackId: string | null = null;
  let curTrackCount = 0;
  let curTrackTs = 0;

  let bestMarathonSec = 0;
  let bestMarathonTracks = 0;
  let bestMarathonTs = 0;

  let curMarathonSec = 0;
  let curMarathonTracks = 0;
  let curMarathonStartTs = 0;
  let prevEndTs = 0;

  for (const listen of chronological) {
    const strTrackId = String(listen.trackId);
    const track = tracksMap.get(strTrackId);
    if (!track) continue;

    // Track repeat streak
    if (strTrackId === curTrackId) {
      curTrackCount++;
    } else {
      curTrackId = strTrackId;
      curTrackCount = 1;
      curTrackTs = listen.timestamp;
    }
    if (curTrackCount > bestTrackStreakCount) {
      bestTrackStreakCount = curTrackCount;
      bestTrackStreakId = strTrackId;
      bestTrackStreakTs = curTrackTs;
    }

    // Continuous listening marathon (gap <= 15 min)
    const durSec = listen.durationListened || track.duration || 180;
    if (curMarathonTracks === 0 || listen.timestamp - prevEndTs > MARATHON_GAP_MS) {
      curMarathonSec = durSec;
      curMarathonTracks = 1;
      curMarathonStartTs = listen.timestamp;
    } else {
      curMarathonSec += durSec;
      curMarathonTracks++;
    }
    prevEndTs = listen.timestamp + durSec * 1000;

    if (
      curMarathonSec > bestMarathonSec ||
      (curMarathonSec === bestMarathonSec && curMarathonTracks > bestMarathonTracks)
    ) {
      bestMarathonSec = curMarathonSec;
      bestMarathonTracks = curMarathonTracks;
      bestMarathonTs = curMarathonStartTs;
    }
  }

  const bestStreakRawTrack = bestTrackStreakId ? tracksMap.get(bestTrackStreakId) : undefined;
  const obsession: ObsessionStats = {
    maxTrackStreak:
      bestStreakRawTrack && bestTrackStreakCount >= 2
        ? {
            track: resolveTrackRecord(bestStreakRawTrack, artistsMap),
            count: bestTrackStreakCount,
            dateLabel: formatDateRu(bestTrackStreakTs),
          }
        : null,
    longestMarathon:
      bestMarathonTracks >= 2
        ? {
            durationMin: Math.max(1, Math.round(bestMarathonSec / 60)),
            tracksCount: bestMarathonTracks,
            dateLabel: formatDateRu(bestMarathonTs),
          }
        : null,
    listeningStreak: computeListeningStreaks(Object.keys(dailyListens), now),
  };

  // Completion Rate & Unskippable Track
  const completionRate =
    completionTrackedCount > 0 ? Math.round((completedCount / completionTrackedCount) * 100) : 100;
  const skipRate = Math.max(0, 100 - completionRate);

  const completionCandidates = Object.entries(trackCompletionAgg)
    .map(([id, agg]) => ({
      id,
      count: agg.count,
      avgRatio: agg.ratioSum / agg.count,
    }))
    .filter((c) => tracksMap.has(c.id));

  const multiPlayCandidates = completionCandidates.filter((c) => c.count >= 2);
  const candidatePool = multiPlayCandidates.length > 0 ? multiPlayCandidates : completionCandidates;
  candidatePool.sort((a, b) => {
    const scoreA = a.avgRatio * 100 + Math.min(20, a.count * 2);
    const scoreB = b.avgRatio * 100 + Math.min(20, b.count * 2);
    return scoreB - scoreA;
  });

  const topUnskippable = candidatePool[0];
  const topUnskippableRaw = topUnskippable ? tracksMap.get(topUnskippable.id) : undefined;
  const completion: CompletionStats = {
    completionRate,
    skipRate,
    trackedCount: completionTrackedCount,
    unskippableTrack:
      topUnskippable && topUnskippableRaw
        ? {
            track: resolveTrackRecord(topUnskippableRaw, artistsMap),
            avgRatioPct: Math.round(topUnskippable.avgRatio * 100),
            count: topUnskippable.count,
          }
        : null,
  };

  // Collaborations & Artist Graph
  const collabPairs: CollaborationPair[] = Array.from(pairStats.values())
    .sort((a, b) => b.listens - a.listens || b.trackIds.size - a.trackIds.size)
    .slice(0, 8)
    .map((entry) => {
      const rawA = artistsMap.get(entry.idA);
      const rawB = artistsMap.get(entry.idB);
      const artistA: WrappedArtistRecord = rawA
        ? { ...rawA, cover: rawA.cover ? normalizeCoverUrl(rawA.cover) : '' }
        : { id: entry.idA, name: 'Артист', cover: '' };
      const artistB: WrappedArtistRecord = rawB
        ? { ...rawB, cover: rawB.cover ? normalizeCoverUrl(rawB.cover) : '' }
        : { id: entry.idB, name: 'Артист', cover: '' };
      return {
        artistA,
        artistB,
        sharedTracks: entry.trackIds.size,
        listens: entry.listens,
      };
    });

  const nodeWeights = new Map<string, { artist: WrappedArtistRecord; weight: number }>();
  for (const pair of collabPairs) {
    const addNode = (artist: WrappedArtistRecord) => {
      const existing = nodeWeights.get(artist.id);
      if (existing) {
        existing.weight += pair.listens;
      } else {
        nodeWeights.set(artist.id, { artist, weight: pair.listens });
      }
    };
    addNode(pair.artistA);
    addNode(pair.artistB);
  }
  const collabNodes: CollaborationNode[] = Array.from(nodeWeights.values())
    .sort((a, b) => b.weight - a.weight)
    .slice(0, 10);

  const collaborations: CollaborationStats = {
    pairs: collabPairs,
    nodes: collabNodes,
  };

  return {
    totalListens,
    totalDurationSec,
    totalHours: (totalDurationSec / 3600).toFixed(1),
    topTracks,
    topArtists,
    topArtistsBubble,
    topGenres,
    eraCounts,
    listensByMonth,
    hourlyListens,
    weeklyListens,
    explicitPercentage,
    listeningPersona: {
      name: personaName,
      description: personaDescription,
    },
    monthlyTopTracks,
    personalRecords: {
      peakDay,
      peakDayCount,
      weekdayPercent,
      weekendPercent,
      favSlot,
      avgTrackDurationMin,
    },
    top3Genres,
    paletteGradient,
    dailyListensDuration,
    dailyListens,
    dailyTopTrack,
    periodComparison,
    tasteRadar,
    evolutionByMonth,
    obsession,
    completion,
    collaborations,
  };
}
