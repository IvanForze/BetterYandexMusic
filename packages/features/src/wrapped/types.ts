export interface WrappedArtistRecord {
  id: string;
  name: string;
  cover: string;
}

export interface WrappedTrackRecord {
  id: string;
  title: string;
  cover: string | null;
  duration: number;
  artists: string[];
  genre: string | null;
  year: number | null;
  explicit: boolean;
}

export interface WrappedListenRecord {
  id?: number;
  trackId: string;
  timestamp: number;
  durationListened: number;
}

export interface WrappedTrackInput {
  id: string;
  title: string;
  cover: string | null;
  duration: number;
  artists: WrappedArtistRecord[];
  genre: string | null;
  year: number | null;
  explicit: boolean;
}

export interface ResolvedWrappedTrack {
  id: string;
  title: string;
  cover: string | null;
  duration: number;
  artists: WrappedArtistRecord[];
  genre: string | null;
  year: number | null;
  explicit: boolean;
}

export interface TopTrackItem {
  track: ResolvedWrappedTrack | null;
  count: number;
}

export interface TopArtistItem {
  artist: WrappedArtistRecord | undefined;
  duration: number;
  count: number;
}

export interface TopGenreItem {
  name: string;
  count: number;
}

export interface PaletteGenreItem {
  code: string;
  name: string;
  color: string;
  count: number;
}

export interface MonthlyTopTrack {
  trackId: string;
  title: string;
  cover: string;
  artist: string;
  count: number;
}

export interface DailyTopTrack {
  title: string;
  artist: string;
  count: number;
}

export interface EraCounts {
  '2020s': number;
  '2010s': number;
  '2000s': number;
  '90s': number;
  Earlier: number;
}

export interface WrappedStats {
  totalListens: number;
  totalDurationSec: number;
  totalHours: string;
  topTracks: TopTrackItem[];
  topArtists: TopArtistItem[];
  topGenres: TopGenreItem[];
  eraCounts: EraCounts;
  listensByMonth: number[];
  hourlyListens: number[];
  weeklyListens: number[];
  explicitPercentage: number;
  listeningPersona: {
    name: string;
    description: string;
  };
  monthlyTopTracks: Array<MonthlyTopTrack | null>;
  personalRecords: {
    peakDay: string;
    peakDayCount: number;
    weekdayPercent: number;
    weekendPercent: number;
    favSlot: string;
    avgTrackDurationMin: number;
  };
  top3Genres: PaletteGenreItem[];
  paletteGradient: string;
  dailyListensDuration: Record<string, number>;
  dailyListens: Record<string, number>;
  dailyTopTrack: Record<string, DailyTopTrack>;
}

export interface WrappedExportPayload {
  version: number;
  source: 'web' | 'desktop' | string;
  exportedAt: string;
  listens: WrappedListenRecord[];
  tracks: WrappedTrackRecord[];
  artists: WrappedArtistRecord[];
}
