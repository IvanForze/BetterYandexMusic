import {
  BYM_BRIDGE_CHANNEL,
  type BridgeEventEnvelope,
  type BridgeEventMap,
  type BridgeEventName,
  type BridgeMethod,
  type BridgeRequestEnvelope,
  type BridgeRequestMap,
  type BridgeResponseEnvelope,
  type CleanupFn,
} from '@bym/types';
import type { PlatformBridge } from './bridge.ts';

const REQUEST_TIMEOUT_MS = 30_000;

interface PendingRequest {
  resolve: (value: unknown) => void;
  reject: (reason: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

/**
 * PlatformBridge implementation for Chrome Extension MAIN world.
 * Communicates with the ISOLATED content script via validated window.postMessage.
 */
export function createExtensionPlatformBridge(): PlatformBridge {
  const pending = new Map<string, PendingRequest>();
  const listeners = new Map<BridgeEventName, Set<(payload: unknown) => void>>();

  const onMessage = (event: MessageEvent) => {
    if (event.source !== window) return;
    const data = event.data as BridgeResponseEnvelope | BridgeEventEnvelope | null;
    if (!data || typeof data !== 'object' || data.channel !== BYM_BRIDGE_CHANNEL) return;
    if (data.direction !== 'host-to-page') return;

    if (data.kind === 'response') {
      const entry = pending.get(data.id);
      if (!entry) return;
      pending.delete(data.id);
      clearTimeout(entry.timer);
      if (data.ok) {
        entry.resolve(data.result);
      } else {
        entry.reject(new Error(data.error ?? 'Unknown bridge error'));
      }
      return;
    }

    if (data.kind === 'event') {
      const set = listeners.get(data.event);
      if (!set) return;
      for (const cb of set) {
        try {
          cb(data.payload);
        } catch (err) {
          console.error(`[BYM] Event listener failed for ${data.event}:`, err);
        }
      }
    }
  };

  window.addEventListener('message', onMessage);

  function callHost<M extends BridgeMethod>(
    method: M,
    params: BridgeRequestMap[M]['params'],
    timeoutMs = REQUEST_TIMEOUT_MS,
  ): Promise<BridgeRequestMap[M]['result']> {
    return new Promise((resolve, reject) => {
      const id =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(36).slice(2)}`;

      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error(`Bridge request timed out: ${method}`));
      }, timeoutMs);

      pending.set(id, {
        resolve: resolve as (value: unknown) => void,
        reject,
        timer,
      });

      const envelope: BridgeRequestEnvelope<M> = {
        channel: BYM_BRIDGE_CHANNEL,
        direction: 'page-to-host',
        kind: 'request',
        id,
        method,
        params,
      };
      window.postMessage(envelope, window.location.origin);
    });
  }

  return {
    kind: 'extension',
    storage: {
      async get<T>(key: string, fallback: T): Promise<T> {
        const res = await callHost('STORAGE_GET', { key });
        return (res.value === undefined ? fallback : res.value) as T;
      },
      async set<T>(key: string, value: T): Promise<void> {
        await callHost('STORAGE_SET', { key, value });
      },
      async remove(key: string): Promise<void> {
        await callHost('STORAGE_REMOVE', { key });
      },
    },
    net: {
      fetch: (req) =>
        callHost('NET_FETCH', req, Math.max(REQUEST_TIMEOUT_MS, (req.timeoutMs ?? 0) + 5_000)),
    },
    files: {
      selectDirectory: async () => ({ canceled: true }),
      showSaveDialog: async () => ({ canceled: true }),
      getDefaultDownloadDir: async () => '',
      openDirectory: async () => ({ ok: false, error: 'Unsupported in browser extension' }),
      downloadTrackNative: async () => ({ ok: false, error: 'Unsupported in browser extension' }),
      saveWrappedBackup: async () => ({ ok: false, error: 'Unsupported in browser extension' }),
    },
    auth: {
      getYmOAuthToken: async () => {
        try {
          const res = await callHost('GET_YM_OAUTH_TOKEN', undefined);
          return res.token ?? null;
        } catch {
          return null;
        }
      },
    },
    sync: {
      connect: (serverUrl, roomId) => callHost('SYNC_CONNECT', { serverUrl, roomId }),
      disconnect: async () => {
        await callHost('SYNC_DISCONNECT', undefined);
      },
      emitState: async (roomId, state) => {
        const res = await callHost('SYNC_EMIT_STATE', { roomId, state });
        return res.ok;
      },
      setControlMode: async (roomId, mode) => {
        const res = await callHost('SYNC_SET_CONTROL_MODE', { roomId, mode });
        return res.ok;
      },
      getStatus: () => callHost('SYNC_GET_STATUS', undefined),
      startLocalServer: async () => ({
        status: 'error',
        error: 'Локальный сервер доступен только в десктопном приложении',
      }),
      stopLocalServer: async () => ({ status: 'stopped' }),
      getLocalServerStatus: async () => ({ status: 'stopped' }),
    },
    getAppInfo: () => callHost('GET_APP_INFO', undefined),
    emit<E extends BridgeEventName>(event: E, payload: BridgeEventMap[E]) {
      const envelope: BridgeEventEnvelope<E> = {
        channel: BYM_BRIDGE_CHANNEL,
        direction: 'page-to-host',
        kind: 'event',
        event,
        payload,
      };
      window.postMessage(envelope, window.location.origin);
    },
    on<E extends BridgeEventName>(
      event: E,
      listener: (payload: BridgeEventMap[E]) => void,
    ): CleanupFn {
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
    dispose() {
      window.removeEventListener('message', onMessage);
      for (const [, req] of pending) {
        clearTimeout(req.timer);
        req.reject(new Error('Platform bridge disposed'));
      }
      pending.clear();
      listeners.clear();
    },
  };
}
