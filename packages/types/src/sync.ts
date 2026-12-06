export type SyncConnectionStatus = 'disconnected' | 'connecting' | 'connected' | 'error';

export type LocalSyncServerStatusKind = 'stopped' | 'starting' | 'running' | 'error';

export type SyncControlMode = 'all' | 'host-only';

export type SyncRoomRole = 'host' | 'listener';

export interface SyncTrackMetadata {
  title?: string;
  artist?: string;
  cover?: string;
}

export interface SyncPlayerState {
  trackId: string;
  albumId?: string | number | null;
  isPause: boolean;
  time: number;
  metadata?: SyncTrackMetadata;
  /** Monotonic per-room revision stamped by the server to drop out-of-order/stale packets */
  rev?: number;
}

export interface SyncRoomMeta {
  roomId: string;
  role: SyncRoomRole;
  controlMode: SyncControlMode;
  memberCount: number;
}

export interface SyncStatusPayload {
  status: SyncConnectionStatus;
  roomId: string | null;
  serverUrl: string | null;
  error?: string;
  role?: SyncRoomRole;
  controlMode?: SyncControlMode;
  memberCount?: number;
}

export interface SyncJoinRequestPayload {
  room: string;
  server: string;
}

export interface LocalSyncServerStatus {
  status: LocalSyncServerStatusKind;
  url?: string;
  localUrl?: string;
  error?: string;
}
