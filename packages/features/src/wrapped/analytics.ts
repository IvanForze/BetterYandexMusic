import type {
  DailyTopTrack,
  EraCounts,
  MonthlyTopTrack,
  PaletteGenreItem,
  ResolvedWrappedTrack,
  TopArtistItem,
  TopGenreItem,
  TopTrackItem,
  WrappedArtistRecord,
  WrappedListenRecord,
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

const GENRE_DICT: Record<string, { name: string; color: string }> = {
  rusrap: { name: 'Русский Рэп', color: '#9b5de5' },
  ruspop: { name: 'Русский Поп', color: '#f15bb5' },
  pop: { name: 'Поп-музыка', color: '#00bbf9' },
  rap: { name: 'Рэп / Хип-хоп', color: '#3f37c9' },
  rock: { name: 'Рок', color: '#e63946' },
  alternative: { name: 'Альтернатива', color: '#a8dadc' },
  electronic: { name: 'Электроника', color: '#00f5d4' },
  dance: { name: 'Танцевальная', color: '#fee440' },
  indie: { name: 'Инди', color: '#48cae4' },
  metal: { name: 'Метал', color: '#475569' },
  jazz: { name: 'Джаз', color: '#fb8500' },
  classical: { name: 'Классика', color: '#e0e0e0' },
  soundtrack: { name: 'Саундтреки', color: '#ffb703' },
  rnb: { name: 'R&B', color: '#7209b7' },
  lofi: { name: 'Лоу-фай', color: '#b5e2fa' },
  chillout: { name: 'Чиллаут', color: '#90e0ef' },
  latin: { name: 'Латино', color: '#ff477e' },
  folk: { name: 'Фолк', color: '#ad2831' },
  'local-indie': { name: 'Локальный инди', color: '#0096c7' },
};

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

/**
 * Pure aggregation engine for Local Wrapped statistics.
 * Compatible 1:1 with the IndexedDB records written by legacy BetterYandexMusic.
 */
export function aggregateWrappedStats(
  listens: readonly WrappedListenRecord[],
  tracksMap: ReadonlyMap<string, WrappedTrackRecord>,
  artistsMap: ReadonlyMap<string, WrappedArtistRecord>,
): WrappedStats {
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

  const monthlyTrackCounts: Array<Record<string, number>> = Array.from({ length: 12 }, () => ({}));
  const dailyListens: Record<string, number> = {};
  const dailyListensDuration: Record<string, number> = {};
  const dailyTrackCounts: Record<string, Record<string, number>> = {};
  const slotCounts: Record<string, number> = {};
  let weekdayListensCount = 0;
  let weekendListensCount = 0;

  for (const listen of listens) {
    const strTrackId = String(listen.trackId);
    const track = tracksMap.get(strTrackId);
    if (!track) continue;

    const trackDur = track.duration || 0;
    totalDurationSec += trackDur;

    trackCounts[strTrackId] = (trackCounts[strTrackId] ?? 0) + 1;

    if (Array.isArray(track.artists)) {
      for (const artistId of track.artists) {
        const strArtistId = String(artistId);
        artistCounts[strArtistId] = (artistCounts[strArtistId] ?? 0) + 1;
        artistDuration[strArtistId] = (artistDuration[strArtistId] ?? 0) + trackDur;
      }
    }

    if (track.genre) {
      genreCounts[track.genre] = (genreCounts[track.genre] ?? 0) + 1;
    }

    if (track.year) {
      const year = Number(track.year);
      if (year >= 2020) eraCounts['2020s']++;
      else if (year >= 2010) eraCounts['2010s']++;
      else if (year >= 2000) eraCounts['2000s']++;
      else if (year >= 1990) eraCounts['90s']++;
      else eraCounts.Earlier++;
    }

    if (track.explicit) {
      explicitCount++;
    }

    const listenDate = new Date(listen.timestamp);
    const month = listenDate.getMonth();
    const hour = listenDate.getHours();
    const day = listenDate.getDay();

    listensByMonth[month] = (listensByMonth[month] ?? 0) + 1;
    const monthBucket = monthlyTrackCounts[month];
    if (monthBucket) {
      monthBucket[strTrackId] = (monthBucket[strTrackId] ?? 0) + 1;
    }

    hourlyListens[hour] = (hourlyListens[hour] ?? 0) + 1;
    weeklyListens[day] = (weeklyListens[day] ?? 0) + 1;

    if (day === 0 || day === 6) weekendListensCount++;
    else weekdayListensCount++;

    const dateStr = `${listenDate.getFullYear()}-${String(month + 1).padStart(2, '0')}-${String(
      listenDate.getDate(),
    ).padStart(2, '0')}`;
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

      const track: ResolvedWrappedTrack = {
        ...rawTrack,
        cover: normalizeCoverUrl(rawTrack.cover),
        artists: resolvedArtists,
      };
      return { track, count };
    });

  const topArtists: TopArtistItem[] = Object.entries(artistDuration)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([id, duration]) => {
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

  const topGenres: TopGenreItem[] = Object.entries(genreCounts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([name, count]) => ({ name, count }));

  const explicitPercentage =
    totalListens > 0 ? Math.round((explicitCount / totalListens) * 100) : 0;

  // Listening persona
  const topArtistDurationSec = topArtists[0]?.duration ?? 0;
  const topArtistPercent =
    totalDurationSec > 0 ? (topArtistDurationSec / totalDurationSec) * 100 : 0;

  const totalEraCount = Object.values(eraCounts).reduce((a, b) => a + b, 0);
  const olderEraCount = eraCounts['2000s'] + eraCounts['90s'] + eraCounts.Earlier;
  const olderEraPercent = totalEraCount > 0 ? (olderEraCount / totalEraCount) * 100 : 0;

  const uniqueArtistsCount = Object.keys(artistCounts).length;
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
  const top3Genres: PaletteGenreItem[] = topGenres.slice(0, 3).map((g) => {
    const cleanName = g.name.toLowerCase().trim();
    const dict = GENRE_DICT[cleanName];
    return {
      code: g.name,
      name: dict?.name ?? g.name,
      color: dict?.color ?? hashColor(cleanName),
      count: g.count,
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

  return {
    totalListens,
    totalDurationSec,
    totalHours: (totalDurationSec / 3600).toFixed(1),
    topTracks,
    topArtists,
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
  };
}
