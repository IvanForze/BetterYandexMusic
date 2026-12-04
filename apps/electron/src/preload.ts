import { type ElectronPreloadBridge, assertAllowedProxyUrl } from '@bym/platform';
import type {
  BridgeEventMap,
  BridgeEventName,
  BridgeMethod,
  BridgeRequestMap,
  PlayerSnapshot,
} from '@bym/types';
import { DiscordRpcController } from './discord-rpc.ts';
import {
  downloadTrackNatively,
  getDefaultDownloadDir,
  openSafeDownloadDirectory,
} from './native-downloader.ts';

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
    case 'GET_YM_OAUTH_TOKEN':
      return { token: null } as BridgeRequestMap[M]['result'];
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

    const set = listeners.get(event);
    if (!set) return;
    for (const cb of set) {
      try {
        cb(payload);
      } catch (err) {
        console.error(`[BYM Preload] Event listener error for ${event}:`, err);
      }
    }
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
