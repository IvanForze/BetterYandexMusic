export interface SoundCloudTranscoding {
  url: string;
  preset?: string;
  duration?: number;
  snipped?: boolean;
  format?: {
    protocol?: 'progressive' | 'hls' | string;
    mime_type?: string;
  };
}

export interface SoundCloudUser {
  id?: number;
  username?: string;
  avatar_url?: string;
  permalink_url?: string;
}

export interface SoundCloudPublisherMetadata {
  artist?: string;
  release_title?: string;
  album_title?: string;
}

export interface SoundCloudTrack {
  id: number | string;
  title: string;
  duration?: number;
  playback_count?: number;
  artwork_url?: string | null;
  permalink_url?: string;
  track_authorization?: string;
  publisher_metadata?: SoundCloudPublisherMetadata | null;
  user?: SoundCloudUser;
  media?: {
    transcodings?: SoundCloudTranscoding[];
  };
}

export interface CustomAudioState {
  active: boolean;
  track: SoundCloudTrack | null;
  isPlaying: boolean;
  isLoading: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  artworkBlobUrl: string | null;
  error: string | null;
}

export interface SpriteIconIds {
  play: string;
  pause: string;
  mute: string;
}

export type TrackImportStatus =
  | { state: 'idle' }
  | { state: 'loading' }
  | { state: 'success' }
  | { state: 'error'; message: string };

export interface SoundCloudSearchState {
  query: string;
  status: 'idle' | 'loading' | 'loaded' | 'error';
  tracks: SoundCloudTrack[];
  loadingTrackId: string | null;
}
