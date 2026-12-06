import type { PlaylistReference } from '@bym/ym-bridge';

export type VibeDesignMode = 'default' | 'no_wheel' | 'vibe_with_landing' | 'classic';

export type WheelCategory = 'all' | 'mood' | 'genre' | 'artist' | 'character' | 'main' | 'other';

export type LandingTab = 'for_you' | 'trends';

export interface WheelItem {
  id: string;
  index: number;
  name: string;
  description: string;
  category: Exclude<WheelCategory, 'all'>;
  color: string;
  coverUrl: string;
  seeds: string[];
}

export interface YandexCover {
  uri?: string;
  color?: string;
}

export interface YandexArtistRef {
  id?: string | number;
  name?: string;
  cover?: YandexCover;
  trailer?: { available?: boolean };
}

export interface YandexAlbumRef {
  id?: string | number;
  title?: string;
  type?: string;
  albumType?: string;
  releaseDate?: string;
  contentWarning?: string;
  explicit?: boolean;
  contentRestrictions?: { disclaimers?: string[]; explicit?: boolean };
  cover?: YandexCover;
  coverUri?: string;
  artists?: YandexArtistRef[];
  trailer?: { available?: boolean };
  hasTrailer?: boolean;
}

export interface YandexTrackRef {
  id?: string | number;
  realId?: string | number;
  title?: string;
  durationMs?: number;
  coverUri?: string;
  ogImage?: string;
  contentWarning?: string;
  contentRestrictions?: { explicit?: boolean };
  disclaimers?: string[];
  liked?: boolean;
  hasTrailer?: boolean;
  trailer?: { available?: boolean };
  artists?: YandexArtistRef[];
  albums?: YandexAlbumRef[];
}

export interface LikesAndHistoryData {
  favorites?: {
    url?: string;
    playlistUuid?: string;
    count?: number;
    cover?: YandexCover;
    trackCovers?: Array<YandexCover | string>;
  };
  history?: {
    url?: string;
    subtitleElements?: string[];
    trackCovers?: Array<YandexCover | string>;
  };
}

export interface WaveCardItem {
  stationId?: string;
  seeds?: string[];
  title?: string;
  header?: string;
  backgroundImageUrl?: string;
  colors?: {
    average?: string;
    waveText?: string;
    text?: string;
  };
}

export interface WaveCategoryGroup {
  id: string;
  title?: string;
  items?: WaveCardItem[];
}

export interface NewReleaseEntry {
  album?: YandexAlbumRef;
  artists?: YandexArtistRef[];
  cover?: YandexCover;
  color?: string;
  releaseDate?: string;
  explicit?: boolean;
  trailer?: { available?: boolean } | boolean;
}

export interface InStyleTabItem {
  album?: YandexAlbumRef;
  artists?: YandexArtistRef[];
}

export interface InStyleTab {
  id: string | number;
  title?: string;
  cover?: YandexCover;
  items?: InStyleTabItem[];
}

export interface ConcertEntry {
  id?: string | number;
  concertId?: string | number;
  uuid?: string;
  concertTitle?: string;
  city?: string;
  datetime?: string;
  contentRating?: string;
  cover?: YandexCover;
}

export interface PremiereData {
  playlist?: PlaylistReference & { cover?: YandexCover };
  cover?: YandexCover;
  tracks?: YandexTrackRef[];
}

export interface MixMusicItem {
  id?: string;
  title?: string;
  weblink?: string;
  color?: string;
  cover?: YandexCover;
  covers?: YandexCover[];
}

export interface ChartEntry {
  track?: YandexTrackRef;
  chart?: {
    position?: number;
    progress?: 'up' | 'down' | 'new' | 'same' | string;
  };
  trailer?: { available?: boolean };
}

export interface EditorialSectionConfig {
  id: string;
  title: string;
  description: string;
  viewAllActionLink: string;
  testId?: string;
  endpoint: string;
}

export interface EditorialItemWrapper {
  type?: 'liked_playlist_item' | 'album_item' | 'artist_item' | string;
  data?: {
    playlist?: PlaylistReference & {
      cover?: YandexCover;
      likesCount?: number;
      trailer?: { available?: boolean };
    };
    album?: YandexAlbumRef;
    artist?: YandexArtistRef;
    artists?: YandexArtistRef[];
    likesCount?: number;
    trailer?: { available?: boolean };
  };
}

export interface LandingFeedData {
  likesHistory: LikesAndHistoryData | null;
  mixesWaves: WaveCategoryGroup[];
  waves: WaveCategoryGroup[];
  inStyle: InStyleTab[];
  newReleases: NewReleaseEntry[];
  concerts: ConcertEntry[];
  premiere: PremiereData | null;
  albumsMonth: NewReleaseEntry[];
  mixesMusic: MixMusicItem[];
  chart: ChartEntry[];
  editorialCompilations: Record<string, EditorialItemWrapper[]>;
  timestamp: number;
}

export type VibeContextMenuState =
  | {
      kind: 'album';
      anchorRect: DOMRect;
      album: YandexAlbumRef;
      isPinned: boolean;
      isLiked: boolean;
      onPinChanged?: (nextPinned: boolean) => void;
      onLikeChanged?: (nextLiked: boolean) => void;
    }
  | {
      kind: 'playlist';
      anchorRect: DOMRect;
      playlist: PlaylistReference & { cover?: YandexCover; trailer?: { available?: boolean } };
      isPinned: boolean;
      hasTrailer: boolean;
      onPinChanged?: (nextPinned: boolean) => void;
    }
  | {
      kind: 'track';
      anchorRect: DOMRect;
      track: YandexTrackRef;
      playlist?: PlaylistReference;
      isLiked: boolean;
      onLikeChanged?: (nextLiked: boolean) => void;
    }
  | {
      kind: 'artist';
      anchorRect: DOMRect;
      artist: YandexArtistRef;
      isPinned: boolean;
      isLiked: boolean;
      hasTrailer: boolean;
      onPinChanged?: (nextPinned: boolean) => void;
      onLikeChanged?: (nextLiked: boolean) => void;
    };
