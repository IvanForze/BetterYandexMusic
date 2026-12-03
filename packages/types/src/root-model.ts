import type { SonataCore } from './sonata.ts';

export interface YmRootModel {
  library: YmLibraryStore;
  collections: YmCollections;
  services: YmServices;
  user?: {
    account?: {
      data?: {
        uid: number;
        login: string;
        publicId: string;
        hasPlus: boolean;
        avatarId?: string;
      };
      loadingState?: string;
    };
  };
  experiments?: Record<string, boolean | string>;
  sonataCore?: SonataCore;
  track?: TrackPageModel;
}

export interface YmLibraryStore {
  tracks: {
    revision: number;
    items: Map<string, '1' | '0'>;
  };
  albums: {
    revision: number;
    items: Map<string, '1' | '0'>;
  };
  artists: {
    revision: number;
    items: Map<string, '1' | '0'>;
  };
  playlists: {
    revision: number;
    items: Map<string, '1' | '0'>;
  };
  isTrackLiked(trackId: string | number): boolean;
  isAlbumLiked(albumId: string | number): boolean;
  isArtistLiked(artistId: string | number): boolean;
  isPlaylistLiked(playlistId: string | number): boolean;
  toggleTrackLike(options: {
    entityId: string | number;
    userId: number;
    albumId?: string | number;
  }): Promise<'ok' | 'error'>;
  toggleAlbumLike(options: {
    entityId: string | number;
    userId: number;
  }): Promise<'ok' | 'error'>;
  toggleArtistLike(options: {
    entityId: string | number;
    userId: number;
  }): Promise<'ok' | 'error'>;
  togglePlaylistLike(options: {
    entityId: string | number;
    userId: number;
  }): Promise<'ok' | 'error'>;
  getData(substores?: string[]): Promise<unknown>;
}

export interface YmCollections {
  pins: PinsCollection;
  likes?: unknown;
  playlists?: unknown;
}

export interface YmServices {
  trailerService: TrailerService;
  notificationService?: unknown;
  libraryService?: unknown;
  feedbackService?: unknown;
}

export interface PinsCollection {
  pinnedAlbums?: Array<{ id: number | string; title: string }>;
  pinnedArtists?: Array<{ id: number | string; name: string }>;
  isPinned(pinKey: string): boolean;
  toggleArtistPin(options: { id: number | string }, pinKey?: string): Promise<unknown>;
  toggleAlbumPin(options: { id: number | string }, pinKey?: string): Promise<unknown>;
  togglePlaylistPin(
    options: {
      id?: number | string;
      uid?: number | string;
      kind?: number | string;
      uuid?: string;
    },
    pinKey?: string,
  ): Promise<unknown>;
  deletePin(pinKey: string): void;
  addPin(item: unknown): void;
}

export interface TrailerService {
  isPlaying: boolean;
  currentTrailer: {
    albumId: number | string;
    trackId?: number | string;
    duration?: number;
    progress?: number;
  } | null;
  playTrailer(options: { albumId: number | string; startTrackIndex?: number }): Promise<void>;
  stop(): void;
  pause(): void;
  resume(): void;
}

export interface TrackPageModel {
  trackId: number | null;
  albumId: number | null;
  isOpened: boolean;
  isTrackPage: boolean;
  loadingState: 'IDLE' | 'LOADING' | 'RESOLVED' | 'REJECTED';
  similarTracks?: unknown[];
  lastTrackInfoTrack?: unknown;
  open(options: { trackId: number; albumId?: number | null }): void;
  close(): void;
}

export interface AiWaveSetItem {
  id: string;
  title: string;
  category: 'activity' | 'mood' | 'genre' | 'character' | 'language';
  stationId: string;
  seeds: string[];
  color?: string;
  iconUrl?: string;
  backgroundImageUri?: string;
}

export interface ConcertItem {
  id: string;
  concertTitle: string;
  city: string;
  place: string;
  datetime: string;
  dataSessionId?: string;
  contentRating?: '0+' | '6+' | '12+' | '16+' | '18+';
  cover: {
    uri: string;
    color?: string;
    derivedColors?: {
      average?: string;
      waveText?: string;
      miniPlayer?: string;
      accent?: string;
    };
  };
  eventInfo?: {
    type: 'concert' | string;
  };
  ticketsUrl?: string;
}
