import { SyncSocketClient } from '@bym/platform';
import {
  BYM_BRIDGE_CHANNEL,
  type BridgeEventEnvelope,
  type BridgeEventMap,
  type BridgeEventName,
  type BridgeMethod,
  type BridgeRequestEnvelope,
  type BridgeRequestMap,
  type BridgeResponseEnvelope,
} from '@bym/types';

function reply(envelope: BridgeResponseEnvelope): void {
  window.postMessage(envelope, window.location.origin);
}

function emitToPage<E extends BridgeEventName>(event: E, payload: BridgeEventMap[E]): void {
  const envelope: BridgeEventEnvelope<E> = {
    channel: BYM_BRIDGE_CHANNEL,
    direction: 'host-to-page',
    kind: 'event',
    event,
    payload,
  };
  window.postMessage(envelope, window.location.origin);
}

// Runs Socket.IO in the ISOLATED content script so connections to localhost and
// `*.trycloudflare.com` are exempt from `music.yandex.ru`'s page CSP.
const syncSocket = new SyncSocketClient({
  onStatusChange: (status) => emitToPage('SYNC_STATUS_CHANGED', status),
  onSyncState: (state) => emitToPage('SYNC_STATE_RECEIVED', state),
  onRoomMeta: (meta) => emitToPage('SYNC_ROOM_META_CHANGED', meta),
});

window.addEventListener('beforeunload', () => {
  syncSocket.dispose();
});

async function handleRequest<M extends BridgeMethod>(
  method: M,
  params: BridgeRequestMap[M]['params'],
): Promise<BridgeRequestMap[M]['result']> {
  switch (method) {
    case 'STORAGE_GET': {
      const { key } = params as BridgeRequestMap['STORAGE_GET']['params'];
      const result = await chrome.storage.local.get(key);
      return { value: result[key] } as BridgeRequestMap[M]['result'];
    }
    case 'STORAGE_SET': {
      const { key, value } = params as BridgeRequestMap['STORAGE_SET']['params'];
      await chrome.storage.local.set({ [key]: value });
      return { ok: true } as BridgeRequestMap[M]['result'];
    }
    case 'STORAGE_REMOVE': {
      const { key } = params as BridgeRequestMap['STORAGE_REMOVE']['params'];
      await chrome.storage.local.remove(key);
      return { ok: true } as BridgeRequestMap[M]['result'];
    }
    case 'GET_APP_INFO': {
      const res = await chrome.runtime.sendMessage({ type: 'GET_APP_INFO' });
      if (!res?.ok) throw new Error(res?.error ?? 'Failed to get app info');
      return res.result as BridgeRequestMap[M]['result'];
    }
    case 'NET_FETCH': {
      const res = await chrome.runtime.sendMessage({ type: 'NET_FETCH', req: params });
      if (!res?.ok) throw new Error(res?.error ?? 'Proxy fetch failed');
      return res.result as BridgeRequestMap[M]['result'];
    }
    case 'GET_YM_OAUTH_TOKEN': {
      const res = await chrome.runtime.sendMessage({ type: 'GET_YM_OAUTH_TOKEN' });
      if (!res?.ok) return { token: null } as BridgeRequestMap[M]['result'];
      return res.result as BridgeRequestMap[M]['result'];
    }
    case 'SYNC_CONNECT': {
      const req = params as BridgeRequestMap['SYNC_CONNECT']['params'];
      return syncSocket.connect(req.serverUrl, req.roomId) as BridgeRequestMap[M]['result'];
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
    default:
      throw new Error(`Unsupported extension bridge method: ${method}`);
  }
}

window.addEventListener('message', (event: MessageEvent) => {
  if (event.source !== window) return;
  const data = event.data as BridgeRequestEnvelope | BridgeEventEnvelope | null;
  if (!data || typeof data !== 'object' || data.channel !== BYM_BRIDGE_CHANNEL) return;
  if (data.direction !== 'page-to-host') return;

  if (data.kind === 'event') {
    if (data.event === 'PLAYER_STATE_CHANGED') {
      chrome.runtime
        .sendMessage({ type: 'PLAYER_STATE_UPDATE', snapshot: data.payload })
        .catch(() => {});
    }
    return;
  }

  if (data.kind === 'request') {
    handleRequest(data.method, data.params)
      .then((result) =>
        reply({
          channel: BYM_BRIDGE_CHANNEL,
          direction: 'host-to-page',
          kind: 'response',
          id: data.id,
          ok: true,
          result,
        }),
      )
      .catch((err: unknown) =>
        reply({
          channel: BYM_BRIDGE_CHANNEL,
          direction: 'host-to-page',
          kind: 'response',
          id: data.id,
          ok: false,
          error: err instanceof Error ? err.message : String(err),
        }),
      );
  }
});
