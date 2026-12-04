export type DownloadQuality = 'lossless' | 'nq';

export type TrackDownloadStatus = 'idle' | 'loading' | 'success' | 'error';

export type ToastType = 'info' | 'success' | 'error';

export interface TrackDownloadMeta {
  trackId: string;
  title: string;
  artist: string;
  album: string;
  year: string;
  coverUri: string;
}

export interface TrackStreamInfo {
  trackId: string;
  url: string;
  urls?: string[];
  key?: string;
  codec: string;
  bitrate: number;
  quality: string;
}

export interface DecryptedTrackFile {
  buffer: Uint8Array;
  fileName: string;
  ext: 'flac' | 'm4a' | 'mp3';
  mime: string;
  safeArtist: string;
  safeTitle: string;
}

export interface DownloadTrackResult {
  ok: boolean;
  fileName: string;
  filePath?: string;
}

export interface DownloadToastState {
  visible: boolean;
  text: string;
  type: ToastType;
}

export interface BatchQueueState {
  active: boolean;
  cancelled: boolean;
  finished: boolean;
  title: string;
  total: number;
  processed: number;
  completed: number;
  failed: number;
  currentLabel: string;
  minimized: boolean;
}
