import type { PlayerSnapshot } from './sonata.ts';
import type {
  LocalSyncServerStatus,
  SyncControlMode,
  SyncJoinRequestPayload,
  SyncPlayerState,
  SyncRoomMeta,
  SyncStatusPayload,
} from './sync.ts';

export type PlatformKind = 'extension' | 'electron';

export const BYM_BRIDGE_CHANNEL = 'bym-bridge' as const;

export interface NetFetchRequest {
  url: string;
  method?: 'GET' | 'POST';
  headers?: Record<string, string>;
  body?: string;
  bodyBase64?: string;
  responseType?: 'text' | 'json' | 'base64';
  timeoutMs?: number;
}

export interface NetFetchResponse {
  ok: boolean;
  status: number;
  body: string;
  contentType?: string;
}

export interface AppInfo {
  version: string;
  platform: PlatformKind;
}

export interface FileDialogResult {
  canceled: boolean;
  filePath?: string;
}

export interface NativeTrackDownloadInfo {
  url: string;
  key?: string;
  codec?: string;
  bitrate?: number;
  quality?: string;
  trackId?: string;
}

export interface NativeTrackDownloadMetadata {
  trackId: string;
  title: string;
  artist: string;
  album?: string;
  year?: string;
  coverUri?: string;
  customDownloadDir?: string;
  subFolder?: string;
  isBatch?: boolean;
  trackIndex?: number;
  totalTracks?: number;
  autoOpenFolder?: boolean;
}

export interface NativeTrackDownloadRequest {
  downloadInfo: NativeTrackDownloadInfo;
  metadata: NativeTrackDownloadMetadata;
}

export interface NativeTrackDownloadResult {
  ok: boolean;
  filePath?: string;
  fileName?: string;
  error?: string;
}

export interface WrappedBackupSaveRequest {
  jsonContent: string;
  fileName: string;
  customDownloadDir?: string;
  subFolder?: string;
  maxFiles?: number;
}

export interface WrappedBackupSaveResult {
  ok: boolean;
  filePath?: string;
  fileName?: string;
  error?: string;
}

/**
 * Strongly-typed RPC contract between the YM Page (MAIN world)
 * and the privileged host (Extension Background/Isolated or Electron Preload).
 */
export interface BridgeRequestMap {
  GET_APP_INFO: {
    params: undefined;
    result: AppInfo;
  };
  STORAGE_GET: {
    params: { key: string };
    result: { value: unknown };
  };
  STORAGE_SET: {
    params: { key: string; value: unknown };
    result: { ok: true };
  };
  STORAGE_REMOVE: {
    params: { key: string };
    result: { ok: true };
  };
  NET_FETCH: {
    params: NetFetchRequest;
    result: NetFetchResponse;
  };
  SELECT_DIRECTORY: {
    params: { title?: string; defaultPath?: string };
    result: FileDialogResult;
  };
  SHOW_SAVE_DIALOG: {
    params: { title?: string; defaultPath?: string };
    result: FileDialogResult;
  };
  GET_DEFAULT_DOWNLOAD_DIR: {
    params: undefined;
    result: { defaultDir: string };
  };
  OPEN_DIRECTORY: {
    params: { folderPath?: string };
    result: { ok: boolean; error?: string };
  };
  DOWNLOAD_TRACK_NATIVE: {
    params: NativeTrackDownloadRequest;
    result: NativeTrackDownloadResult;
  };
  SAVE_WRAPPED_BACKUP: {
    params: WrappedBackupSaveRequest;
    result: WrappedBackupSaveResult;
  };
  GET_YM_OAUTH_TOKEN: {
    params: undefined;
    result: { token: string | null };
  };
  SYNC_CONNECT: {
    params: { serverUrl: string; roomId: string };
    result: SyncStatusPayload;
  };
  SYNC_DISCONNECT: {
    params: undefined;
    result: { ok: true };
  };
  SYNC_EMIT_STATE: {
    params: { roomId: string; state: SyncPlayerState };
    result: { ok: boolean };
  };
  SYNC_SET_CONTROL_MODE: {
    params: { roomId: string; mode: SyncControlMode };
    result: { ok: boolean };
  };
  SYNC_GET_STATUS: {
    params: undefined;
    result: SyncStatusPayload;
  };
  SYNC_SERVER_START: {
    params: undefined;
    result: LocalSyncServerStatus;
  };
  SYNC_SERVER_STOP: {
    params: undefined;
    result: LocalSyncServerStatus;
  };
  SYNC_SERVER_STATUS: {
    params: undefined;
    result: LocalSyncServerStatus;
  };
}

export type BridgeMethod = keyof BridgeRequestMap;

export interface BridgeEventMap {
  PLAYER_STATE_CHANGED: PlayerSnapshot;
  SETTINGS_CHANGED: { key: string; value: unknown };
  SYNC_STATUS_CHANGED: SyncStatusPayload;
  SYNC_STATE_RECEIVED: SyncPlayerState;
  SYNC_ROOM_META_CHANGED: SyncRoomMeta;
  SYNC_JOIN_REQUESTED: SyncJoinRequestPayload;
  SYNC_SERVER_STATUS_CHANGED: LocalSyncServerStatus;
}

export type BridgeEventName = keyof BridgeEventMap;

export interface BridgeRequestEnvelope<M extends BridgeMethod = BridgeMethod> {
  channel: typeof BYM_BRIDGE_CHANNEL;
  direction: 'page-to-host';
  kind: 'request';
  id: string;
  method: M;
  params: BridgeRequestMap[M]['params'];
}

export interface BridgeResponseEnvelope<M extends BridgeMethod = BridgeMethod> {
  channel: typeof BYM_BRIDGE_CHANNEL;
  direction: 'host-to-page';
  kind: 'response';
  id: string;
  ok: boolean;
  result?: BridgeRequestMap[M]['result'];
  error?: string;
}

export interface BridgeEventEnvelope<E extends BridgeEventName = BridgeEventName> {
  channel: typeof BYM_BRIDGE_CHANNEL;
  direction: 'page-to-host' | 'host-to-page';
  kind: 'event';
  event: E;
  payload: BridgeEventMap[E];
}
