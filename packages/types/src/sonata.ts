export interface ObservableBox<T> {
  value: T;
}

export interface SonataCore {
  factory: SonataFactory;
  playbackController: PlaybackController;
  userProvider?: unknown;
  mediaProvider?: unknown;
}

export interface PlaybackController {
  getPlayback(id?: string): SonataPlayer;
  callIfUnblocked<T>(action: () => Promise<T> | T): Promise<T>;
  checkPlaybackBlockingStatus(): boolean;
  beforePlayHandler(player: SonataPlayer): void;
  afterPlayHandler(player: SonataPlayer): void;
  hooks: {
    afterError: {
      promise(error: unknown): Promise<void>;
    };
  };
  activePlayback: ObservableBox<SonataPlayer | null> | SonataPlayer | null;
}

export type ContextType =
  | 'vibe'
  | 'album'
  | 'playlist'
  | 'artist'
  | 'various'
  | 'generative'
  | 'radio'
  | 'legacyRadio';

export interface VibeContextData {
  type: 'vibe';
  meta: {
    id: string;
    session?: {
      acceptedSeeds?: Array<{ tag: string; type: string; value: string }>;
      batchId?: string;
      radioSessionId?: string;
      wave?: {
        name: string;
        stationId: string;
        seeds: string[];
      };
      [key: string]: unknown;
    };
    [key: string]: unknown;
  };
  seeds: string[];
  from?: string;
  includeTracksInResponse?: boolean;
  interactive?: boolean;
}

export interface AlbumContextData {
  type: 'album';
  meta: {
    id: string | number;
  };
  from?: string;
}

export interface PlaylistContextData {
  type: 'playlist';
  meta: {
    uid: string | number;
    kind: string | number;
    uuid?: string;
  };
  from?: string;
}

export interface ArtistContextData {
  type: 'artist';
  meta: {
    id: string | number;
  };
  from?: string;
}

export interface GenericContextData {
  type: string;
  meta: Record<string, unknown>;
  [key: string]: unknown;
}

export interface ContextCreationOptions {
  data:
    | VibeContextData
    | AlbumContextData
    | PlaylistContextData
    | ArtistContextData
    | GenericContextData;
}

export interface SonataContextFactory {
  albumsResource?: unknown;
  usersResource?: unknown;
  playlistResource?: unknown;
  artistsResource?: unknown;
  rotorResource?: unknown;
  tracksResource?: unknown;
  radioStationsResource?: unknown;
  radioStreamResource?: unknown;
  logger?: unknown;
  variables?: Record<string, unknown>;
  deferredFeedbacksStore?: unknown;
  create(options: ContextCreationOptions): SonataContext;
}

export interface SonataFactory {
  contextFactory: SonataContextFactory;
  createContext(options: ContextCreationOptions): SonataContext;
  createEntity(data: unknown): unknown;
  createContextEntityPair(options: unknown): unknown;
}

export interface SonataContext {
  isCurrent: boolean;
  actions: Record<string, unknown>;
  from: string;
  utmLink?: string;
  logger: unknown;
  contextData: VibeContextData | GenericContextData;
  data: VibeContextData | GenericContextData;
  isVibeStarted?: boolean;
  variables?: unknown;
  sessionTracksPromise?: Promise<unknown>;
  feedbacksController?: unknown;
  sessionStore?: unknown;
  deferredFeedbacksQueue?: unknown;
  sessionController?: unknown;
  afterErrorHook?: unknown;
  handleAfterEntityRemoveHook?: unknown;
}

export type RepeatMode = 'none' | 'all' | 'one';

export interface SonataPlayer {
  id: 'MAIN' | string;
  isBlocking: boolean;
  contextController: SonataContextController;
  queueController: SonataQueueController;
  playbackState: SonataPlaybackState;
  playContext(options: {
    context: SonataContext;
    entitiesData?: unknown;
    loadContextMeta?: boolean;
    queueParams?: unknown;
  }): Promise<void>;
  setContext(options: {
    context: SonataContext;
    entitiesData?: unknown;
    loadContextMeta?: boolean;
    queueParams?: unknown;
  }): Promise<void>;
  play(): Promise<void>;
  resume(): Promise<void>;
  pause(): void;
  togglePause(): Promise<void>;
  setSpeed(speed: number): Promise<void>;
  setRepeatMode(mode: RepeatMode): void;
  setShuffle(shuffle: boolean): void;
  setProgress(seconds: number): void;
  preloadSrc(params: { entity: unknown; bufferGoal: number; positionSec: number }): void;
  setEntityByIndex(index: number): void;
  getId(): string;
}

export interface SonataContextController {
  currentContext: SonataContext | null;
  loadContextMeta(): Promise<void>;
  getContextEntities(): unknown[];
  createEntities(entities: unknown[]): unknown[];
}

export interface SonataQueueController {
  queue: {
    state: {
      index?: ObservableBox<number>;
      currentEntity?: ObservableBox<SonataQueueEntity | undefined>;
      entityList?: ObservableBox<SonataQueueEntity[] | undefined>;
    };
  };
  autoMoveForward(): void;
  setupQueue(params: { entitiesData?: unknown; queueParams?: unknown }): void;
  inject(params: {
    entitiesData: Array<{ type: string; meta: { id: string } }>;
    position: number;
    silent: boolean;
  }): void;
  setRepeat(mode: RepeatMode): void;
  setShuffle(shuffle: boolean): void;
}

export interface SonataMediaDownloadInfo {
  url?: string;
  urls?: string[];
  src?: string;
  key?: string;
  secretKey?: string;
  quality?: string;
  codec?: string;
  bitrate?: number;
  trackId?: string | number;
  downloadInfo?: SonataMediaDownloadInfo;
}

export interface SonataMediaSourceData {
  data?: SonataMediaDownloadInfo;
  url?: string;
  urls?: string[];
  src?: string;
  key?: string;
  secretKey?: string;
  quality?: string;
  codec?: string;
  bitrate?: number;
  trackId?: string | number;
  downloadInfo?: SonataMediaDownloadInfo;
}

export interface SonataQueueEntity {
  entity?: {
    id?: string;
    data?: SonataTrackData;
    entityData?: SonataTrackData;
    mediaSourceData?: SonataMediaSourceData;
  };
  context?: SonataContext;
}

export interface SonataLyricsInfo {
  hasAvailableText?: boolean;
  hasAvailableTextSync?: boolean;
  hasAvailableTextLyrics?: boolean;
  hasAvailableSyncLyrics?: boolean;
}

export interface SonataTrackData {
  id?: string | number;
  realId?: string | number;
  title?: string;
  version?: string;
  durationMs?: number;
  artists?: Array<{ id?: number; name?: string } | string>;
  artist?: string;
  ugcArtistName?: string;
  trackSource?: string;
  filename?: string;
  albums?: Array<{ id?: number; title?: string; genre?: string; year?: number }>;
  album?: { id?: number; title?: string };
  coverUri?: string;
  ogImage?: string;
  contentWarning?: 'explicit' | string;
  hasLyrics?: boolean;
  lyricsInfo?: SonataLyricsInfo;
  lyrics?: unknown;
  meta?: SonataTrackData & Record<string, unknown>;
}

export type SonataPlaybackStatus = 'playing' | 'paused' | 'idle' | string;

export interface SonataPlaybackState {
  playerState: {
    track?: ObservableBox<SonataTrackData | undefined> | SonataTrackData;
    isPause?: ObservableBox<boolean> | boolean;
    status?: ObservableBox<SonataPlaybackStatus> | SonataPlaybackStatus;
    progress?: ObservableBox<{ position: number; duration: number } | undefined>;
    volume?: ObservableBox<number> | number;
    speed?: ObservableBox<number> | number;
  };
  queueState?: {
    index?: ObservableBox<number> | number;
    entityList?: ObservableBox<SonataQueueEntity[] | undefined>;
  };
}

/** Normalized snapshot of the active track consumed by all v2 features */
export interface TrackSnapshot {
  id: string;
  title: string;
  artist: string;
  album: string;
  durationMs: number;
  coverUrl: string;
  quality: string;
  codec: string;
  bitrate: number;
  hasLyrics: boolean;
}

export interface PlayerSnapshot {
  ready: boolean;
  isPlaying: boolean;
  positionSec: number;
  durationSec: number;
  track: TrackSnapshot | null;
}
