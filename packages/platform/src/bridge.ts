import type {
  AppInfo,
  BridgeEventMap,
  BridgeEventName,
  BridgeMethod,
  BridgeRequestMap,
  CleanupFn,
  FileDialogResult,
  LocalSyncServerStatus,
  NativeTrackDownloadRequest,
  NativeTrackDownloadResult,
  NetFetchRequest,
  NetFetchResponse,
  PlatformKind,
  SyncControlMode,
  SyncPlayerState,
  SyncStatusPayload,
  WrappedBackupSaveRequest,
  WrappedBackupSaveResult,
} from '@bym/types';

export interface StorageAdapter {
  get<T>(key: string, fallback: T): Promise<T>;
  set<T>(key: string, value: T): Promise<void>;
  remove(key: string): Promise<void>;
}

export interface NetAdapter {
  fetch(req: NetFetchRequest): Promise<NetFetchResponse>;
}

export interface FileDialogAdapter {
  selectDirectory(options?: { title?: string; defaultPath?: string }): Promise<FileDialogResult>;
  showSaveDialog(options?: { title?: string; defaultPath?: string }): Promise<FileDialogResult>;
  getDefaultDownloadDir(): Promise<string>;
  openDirectory(folderPath?: string): Promise<{ ok: boolean; error?: string }>;
  downloadTrackNative(req: NativeTrackDownloadRequest): Promise<NativeTrackDownloadResult>;
  saveWrappedBackup(req: WrappedBackupSaveRequest): Promise<WrappedBackupSaveResult>;
}

export interface AuthAdapter {
  getYmOAuthToken(): Promise<string | null>;
}

export interface SyncAdapter {
  connect(serverUrl: string, roomId: string): Promise<SyncStatusPayload>;
  disconnect(): Promise<void>;
  emitState(roomId: string, state: SyncPlayerState): Promise<boolean>;
  setControlMode(roomId: string, mode: SyncControlMode): Promise<boolean>;
  getStatus(): Promise<SyncStatusPayload>;
  startLocalServer(): Promise<LocalSyncServerStatus>;
  stopLocalServer(): Promise<LocalSyncServerStatus>;
  getLocalServerStatus(): Promise<LocalSyncServerStatus>;
}

export interface PlatformBridge {
  readonly kind: PlatformKind;
  readonly storage: StorageAdapter;
  readonly net: NetAdapter;
  readonly files: FileDialogAdapter;
  readonly auth: AuthAdapter;
  readonly sync: SyncAdapter;
  getAppInfo(): Promise<AppInfo>;
  emit<E extends BridgeEventName>(event: E, payload: BridgeEventMap[E]): void;
  on<E extends BridgeEventName>(
    event: E,
    listener: (payload: BridgeEventMap[E]) => void,
  ): CleanupFn;
  dispose(): void;
}

/** Shape exposed to Electron's page world by bym-preload.cjs */
export interface ElectronPreloadBridge {
  readonly platform: 'electron';
  readonly version: string;
  invoke<M extends BridgeMethod>(
    method: M,
    params: BridgeRequestMap[M]['params'],
  ): Promise<BridgeRequestMap[M]['result']>;
  emit<E extends BridgeEventName>(event: E, payload: BridgeEventMap[E]): void;
  on<E extends BridgeEventName>(
    event: E,
    listener: (payload: BridgeEventMap[E]) => void,
  ): CleanupFn;
}

declare global {
  interface Window {
    __bymBridge?: ElectronPreloadBridge;
  }
}
