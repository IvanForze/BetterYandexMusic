export type WrappedPeriod = 'all' | 'year' | '30d' | '7d';

export interface WrappedArtistRecord {
  id: string;
  name: string;
  cover: string;
}

export interface WrappedTrackRecord {
  id: string;
  albumId?: string | null;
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
  albumId?: string | null;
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
  albumId?: string | null;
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
  code?: string;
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
  albumId?: string | null;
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

export interface PeriodComparison {
  listensDeltaPct: number | null;
  hoursDeltaPct: number | null;
  prevListens: number;
}

export interface TasteRadarAxis {
  key: string;
  label: string;
  value: number;
  detail: string;
}

export interface TasteEvolutionSeries {
  id: string;
  label: string;
  color: string;
  values: number[];
  ranks: Array<number | null>;
}

export interface TasteEvolutionData {
  genres: TasteEvolutionSeries[];
  artists: TasteEvolutionSeries[];
}

export interface ObsessionStats {
  maxTrackStreak: {
    track: ResolvedWrappedTrack;
    count: number;
    dateLabel: string;
  } | null;
  longestMarathon: {
    durationMin: number;
    tracksCount: number;
    dateLabel: string;
  } | null;
  listeningStreak: {
    longestDays: number;
    currentDays: number;
  };
}

export interface CompletionStats {
  completionRate: number;
  skipRate: number;
  trackedCount: number;
  unskippableTrack: {
    track: ResolvedWrappedTrack;
    avgRatioPct: number;
    count: number;
  } | null;
}

export interface CollaborationPair {
  artistA: WrappedArtistRecord;
  artistB: WrappedArtistRecord;
  sharedTracks: number;
  listens: number;
}

export interface CollaborationNode {
  artist: WrappedArtistRecord;
  weight: number;
}

export interface CollaborationStats {
  pairs: CollaborationPair[];
  nodes: CollaborationNode[];
}

export interface WrappedStats {
  totalListens: number;
  totalDurationSec: number;
  totalHours: string;
  topTracks: TopTrackItem[];
  topArtists: TopArtistItem[];
  topArtistsBubble: TopArtistItem[];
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
  periodComparison: PeriodComparison | null;
  tasteRadar: TasteRadarAxis[];
  evolutionByMonth: TasteEvolutionData;
  obsession: ObsessionStats;
  completion: CompletionStats;
  collaborations: CollaborationStats;
}

export interface WrappedExportPayload {
  version: number;
  source: 'web' | 'desktop' | string;
  exportedAt: string;
  listens: WrappedListenRecord[];
  tracks: WrappedTrackRecord[];
  artists: WrappedArtistRecord[];
}
