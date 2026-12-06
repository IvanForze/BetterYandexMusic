import { type ElectronPreloadBridge, SyncSocketClient, assertAllowedProxyUrl } from '@bym/platform';
import type {
  BridgeEventMap,
  BridgeEventName,
  BridgeMethod,
  BridgeRequestMap,
  PlayerSnapshot,
} from '@bym/types';
import { DiscordRpcController } from './discord-rpc.ts';
import { type LocalJoinApiHandle, startLocalJoinApiServer } from './local-api-server.ts';
import {
  downloadTrackNatively,
  getDefaultDownloadDir,
  openSafeDownloadDirectory,
  saveWrappedBackupFile,
} from './native-downloader.ts';
import { LocalSyncServerController } from './tunnel.ts';

interface ElectronPreloadModule {
  contextBridge?: {
    exposeInMainWorld(apiKey: string, api: unknown): void;
  };
  ipcRenderer: {
    invoke(channel: string, payload?: unknown): Promise<unknown>;
  };
  shell?: {
    openPath(path: string): Promise<string>;
    showItemInFolder(fullPath: string): void;
  };
}

// Loaded dynamically inside Yandex Music's Electron preload runtime
// eslint-disable-next-line @typescript-eslint/no-require-imports
const electron = require('electron') as ElectronPreloadModule;

const APP_VERSION = '1.4.1';
const listeners = new Map<BridgeEventName, Set<(payload: unknown) => void>>();

function dispatchToPage<E extends BridgeEventName>(event: E, payload: BridgeEventMap[E]): void {
  const set = listeners.get(event);
  if (!set) return;
  for (const cb of set) {
    try {
      cb(payload);
    } catch (err) {
      console.error(`[BYM Preload] Event listener error for ${event}:`, err);
    }
  }
}

const discordRpc = new DiscordRpcController();
let initialDiscordEnabled = true;
try {
  if (typeof localStorage !== 'undefined') {
    initialDiscordEnabled = localStorage.getItem('ymDiscordRpcEnabled') !== 'false';
  }
} catch {
  initialDiscordEnabled = true;
}
discordRpc.start(initialDiscordEnabled);

const syncSocket = new SyncSocketClient({
  onStatusChange: (status) => {
    discordRpc.onSyncStatus(status);
    dispatchToPage('SYNC_STATUS_CHANGED', status);
  },
  onSyncState: (state) => dispatchToPage('SYNC_STATE_RECEIVED', state),
  onRoomMeta: (meta) => dispatchToPage('SYNC_ROOM_META_CHANGED', meta),
});

const localSyncServer = new LocalSyncServerController((status) => {
  discordRpc.setPublicTunnelUrl(status.status === 'running' ? (status.url ?? null) : null);
  dispatchToPage('SYNC_SERVER_STATUS_CHANGED', status);
});

let localJoinApi: LocalJoinApiHandle | null = null;
void startLocalJoinApiServer({
  onJoin: (payload) => {
    dispatchToPage('SYNC_JOIN_REQUESTED', payload);
  },
}).then((handle) => {
  localJoinApi = handle;
});

const cleanupPreloadResources = () => {
  discordRpc.dispose();
  syncSocket.dispose();
  void localSyncServer.stop();
  if (localJoinApi) {
    const api = localJoinApi;
    localJoinApi = null;
    void api.close();
  }
};

if (typeof window !== 'undefined') {
  window.addEventListener('beforeunload', cleanupPreloadResources);
}
if (typeof process !== 'undefined' && typeof process.on === 'function') {
  process.on('exit', cleanupPreloadResources);
}

async function handleInvoke<M extends BridgeMethod>(
  method: M,
  params: BridgeRequestMap[M]['params'],
): Promise<BridgeRequestMap[M]['result']> {
  switch (method) {
    case 'GET_APP_INFO':
      return { version: APP_VERSION, platform: 'electron' } as BridgeRequestMap[M]['result'];
    case 'NET_FETCH': {
      const req = params as BridgeRequestMap['NET_FETCH']['params'];
      assertAllowedProxyUrl(req.url);
      return (await electron.ipcRenderer.invoke(
        'bym-net-fetch',
        req,
      )) as BridgeRequestMap[M]['result'];
    }
    case 'SELECT_DIRECTORY': {
      const raw = (await electron.ipcRenderer.invoke('bym-select-directory', params)) as
        | { canceled?: boolean; filePath?: string; filePaths?: string[] }
        | undefined;
      return {
        canceled: Boolean(raw?.canceled),
        filePath: raw?.filePath ?? raw?.filePaths?.[0],
      } as BridgeRequestMap[M]['result'];
    }
    case 'SHOW_SAVE_DIALOG':
      return (await electron.ipcRenderer.invoke(
        'bym-show-save-dialog',
        params,
      )) as BridgeRequestMap[M]['result'];
    case 'GET_DEFAULT_DOWNLOAD_DIR':
      return { defaultDir: getDefaultDownloadDir() } as BridgeRequestMap[M]['result'];
    case 'OPEN_DIRECTORY': {
      const req = params as BridgeRequestMap['OPEN_DIRECTORY']['params'];
      return openSafeDownloadDirectory(req?.folderPath, (dir) =>
        electron.shell?.openPath(dir),
      ) as BridgeRequestMap[M]['result'];
    }
    case 'DOWNLOAD_TRACK_NATIVE': {
      const req = params as BridgeRequestMap['DOWNLOAD_TRACK_NATIVE']['params'];
      return (await downloadTrackNatively(req, (filePath) =>
        electron.shell?.showItemInFolder(filePath),
      )) as BridgeRequestMap[M]['result'];
    }
    case 'SAVE_WRAPPED_BACKUP': {
      const req = params as BridgeRequestMap['SAVE_WRAPPED_BACKUP']['params'];
      return saveWrappedBackupFile(req) as BridgeRequestMap[M]['result'];
    }
    case 'GET_YM_OAUTH_TOKEN':
      return { token: null } as BridgeRequestMap[M]['result'];
    case 'SYNC_CONNECT': {
      const req = params as BridgeRequestMap['SYNC_CONNECT']['params'];
      const localServer = localSyncServer.getStatus();
      const trimmedReq = req.serverUrl.trim().replace(/\/+$/, '');
      const localPublic = localServer.url?.trim().replace(/\/+$/, '');
      // Connect via loopback directly when dialing our own embedded tunnel so there is zero DNS delay
      const dialOverride =
        localServer.status === 'running' &&
        localServer.localUrl &&
        localPublic &&
        trimmedReq === localPublic
          ? localServer.localUrl
          : undefined;
      return syncSocket.connect(
        req.serverUrl,
        req.roomId,
        dialOverride,
      ) as BridgeRequestMap[M]['result'];
    }
    case 'SYNC_DISCONNECT': {
      syncSocket.disconnect();
      return { ok: true } as BridgeRequestMap[M]['result'];
    }
    case 'SYNC_EMIT_STATE': {
      const req = params as BridgeRequestMap['SYNC_EMIT_STATE']['params'];
      return { ok: syncSocket.emitState(req.roomId, req.state) } as BridgeRequestMap[M]['result'];
    }
    case 'SYNC_SET_CONTROL_MODE': {
      const req = params as BridgeRequestMap['SYNC_SET_CONTROL_MODE']['params'];
      return {
        ok: syncSocket.setControlMode(req.roomId, req.mode),
      } as BridgeRequestMap[M]['result'];
    }
    case 'SYNC_GET_STATUS':
      return syncSocket.getStatus() as BridgeRequestMap[M]['result'];
    case 'SYNC_SERVER_START':
      return (await localSyncServer.start()) as BridgeRequestMap[M]['result'];
    case 'SYNC_SERVER_STOP':
      return (await localSyncServer.stop()) as BridgeRequestMap[M]['result'];
    case 'SYNC_SERVER_STATUS':
      return localSyncServer.getStatus() as BridgeRequestMap[M]['result'];
    default:
      throw new Error(`Unsupported Electron preload method: ${method}`);
  }
}

const bridgeApi: ElectronPreloadBridge = {
  platform: 'electron',
  version: APP_VERSION,
  invoke: handleInvoke,
  emit<E extends BridgeEventName>(event: E, payload: BridgeEventMap[E]) {
    if (event === 'PLAYER_STATE_CHANGED') {
      discordRpc.onPlayerState(payload as PlayerSnapshot);
    } else if (event === 'SETTINGS_CHANGED') {
      const change = payload as BridgeEventMap['SETTINGS_CHANGED'];
      if (change.key === 'ymDiscordRpcEnabled') {
        discordRpc.setEnabled(change.value !== false && change.value !== 'false');
      }
    }

    dispatchToPage(event, payload);
  },
  on<E extends BridgeEventName>(event: E, listener: (payload: BridgeEventMap[E]) => void) {
    let set = listeners.get(event);
    if (!set) {
      set = new Set();
      listeners.set(event, set);
    }
    const wrapped = listener as (payload: unknown) => void;
    set.add(wrapped);
    return () => {
      set?.delete(wrapped);
    };
  },
};

try {
  if (electron.contextBridge && typeof electron.contextBridge.exposeInMainWorld === 'function') {
    electron.contextBridge.exposeInMainWorld('__bymBridge', bridgeApi);
  } else if (typeof window !== 'undefined') {
    window.__bymBridge = bridgeApi;
  }
} catch {
  if (typeof window !== 'undefined') {
    window.__bymBridge = bridgeApi;
  }
}
