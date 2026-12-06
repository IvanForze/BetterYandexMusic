import type { BridgeEventMap, BridgeEventName, CleanupFn } from '@bym/types';
import type { PlatformBridge } from './bridge.ts';

/**
 * PlatformBridge implementation for Electron Desktop (Page context).
 * Delegates privileged operations to window.__bymBridge exposed by bym-preload.cjs.
 * Reads/writes exact localStorage keys directly for full compatibility with existing user settings.
 */
export function createElectronPlatformBridge(): PlatformBridge {
  const getNative = () => {
    const bridge = window.__bymBridge;
    if (!bridge) {
      throw new Error('[BYM] Electron preload bridge (__bymBridge) is not available');
    }
    return bridge;
  };

  return {
    kind: 'electron',
    storage: {
      async get<T>(key: string, fallback: T): Promise<T> {
        try {
          const raw = localStorage.getItem(key);
          if (raw === null) return fallback;
          try {
            return JSON.parse(raw) as T;
          } catch {
            return raw as unknown as T;
          }
        } catch {
          return fallback;
        }
      },
      async set<T>(key: string, value: T): Promise<void> {
        // NOTE: Only non-sensitive UI preferences are stored in localStorage.
        // Plain strings are stored verbatim so existing keys remain 100% compatible.
        const serialized = typeof value === 'string' ? value : JSON.stringify(value);
        localStorage.setItem(key, serialized);
      },
      async remove(key: string): Promise<void> {
        localStorage.removeItem(key);
      },
    },
    net: {
      fetch: (req) => getNative().invoke('NET_FETCH', req),
    },
    files: {
      selectDirectory: (options = {}) => getNative().invoke('SELECT_DIRECTORY', options),
      showSaveDialog: (options = {}) => getNative().invoke('SHOW_SAVE_DIALOG', options),
      getDefaultDownloadDir: async () => {
        const res = await getNative().invoke('GET_DEFAULT_DOWNLOAD_DIR', undefined);
        return res.defaultDir;
      },
      openDirectory: (folderPath) => getNative().invoke('OPEN_DIRECTORY', { folderPath }),
      downloadTrackNative: (req) => getNative().invoke('DOWNLOAD_TRACK_NATIVE', req),
      saveWrappedBackup: (req) => getNative().invoke('SAVE_WRAPPED_BACKUP', req),
    },
    auth: {
      getYmOAuthToken: async () => {
        try {
          const res = await getNative().invoke('GET_YM_OAUTH_TOKEN', undefined);
          return res.token ?? null;
        } catch {
          return null;
        }
      },
    },
    sync: {
      connect: (serverUrl, roomId) => getNative().invoke('SYNC_CONNECT', { serverUrl, roomId }),
      disconnect: async () => {
        await getNative().invoke('SYNC_DISCONNECT', undefined);
      },
      emitState: async (roomId, state) => {
        const res = await getNative().invoke('SYNC_EMIT_STATE', { roomId, state });
        return res.ok;
      },
      setControlMode: async (roomId, mode) => {
        const res = await getNative().invoke('SYNC_SET_CONTROL_MODE', { roomId, mode });
        return res.ok;
      },
      getStatus: () => getNative().invoke('SYNC_GET_STATUS', undefined),
      startLocalServer: () => getNative().invoke('SYNC_SERVER_START', undefined),
      stopLocalServer: () => getNative().invoke('SYNC_SERVER_STOP', undefined),
      getLocalServerStatus: () => getNative().invoke('SYNC_SERVER_STATUS', undefined),
    },
    getAppInfo: () => getNative().invoke('GET_APP_INFO', undefined),
    emit<E extends BridgeEventName>(event: E, payload: BridgeEventMap[E]) {
      window.__bymBridge?.emit(event, payload);
    },
    on<E extends BridgeEventName>(
      event: E,
      listener: (payload: BridgeEventMap[E]) => void,
    ): CleanupFn {
      if (!window.__bymBridge) {
        return () => {};
      }
      return window.__bymBridge.on(event, listener);
    },
    dispose() {
      // Listeners are cleaned up individually via returned CleanupFn
    },
  };
}
