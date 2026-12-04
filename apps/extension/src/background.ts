import { assertAllowedProxyUrl } from '@bym/platform';
import type { NetFetchRequest, NetFetchResponse, PlayerSnapshot } from '@bym/types';

type BackgroundMessage =
  | { type: 'NET_FETCH'; req: NetFetchRequest }
  | { type: 'GET_APP_INFO' }
  | { type: 'GET_YM_OAUTH_TOKEN' }
  | { type: 'PLAYER_STATE_UPDATE'; snapshot: PlayerSnapshot }
  | { type: 'POPUP_GET_STATE' };

const YM_OAUTH_AUTHORIZE_URL =
  'https://oauth.yandex.ru/authorize?response_type=token&client_id=23cabbbdc6cd418abb4b39c32c41195d';

async function handleGetYmOAuthToken(): Promise<{ token: string | null }> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15_000);
  try {
    const res = await fetch(YM_OAUTH_AUTHORIZE_URL, {
      credentials: 'include',
      redirect: 'follow',
      signal: controller.signal,
    });
    const finalUrl = res.url ?? '';
    const match = finalUrl.match(/access_token=([^&]+)/);
    return { token: match?.[1] ? decodeURIComponent(match[1]) : null };
  } finally {
    clearTimeout(timeout);
  }
}

let latestSnapshot: PlayerSnapshot | null = null;

async function handleNetFetch(req: NetFetchRequest): Promise<NetFetchResponse> {
  const safeUrl = assertAllowedProxyUrl(req.url);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), req.timeoutMs ?? 20_000);

  try {
    const res = await fetch(safeUrl.href, {
      method: req.method ?? 'GET',
      headers: req.headers,
      body: req.body,
      credentials: 'omit',
      signal: controller.signal,
    });

    const contentType = res.headers.get('content-type') ?? '';
    let body: string;
    if (req.responseType === 'base64') {
      const buf = new Uint8Array(await res.arrayBuffer());
      let binary = '';
      for (const byte of buf) binary += String.fromCharCode(byte);
      body = btoa(binary);
    } else {
      body = await res.text();
    }

    return { ok: res.ok, status: res.status, body, contentType };
  } finally {
    clearTimeout(timeout);
  }
}

chrome.runtime.onMessage.addListener((msg: BackgroundMessage, _sender, sendResponse) => {
  if (!msg || typeof msg !== 'object') return false;

  if (msg.type === 'GET_APP_INFO') {
    const manifest = chrome.runtime.getManifest();
    sendResponse({ ok: true, result: { version: manifest.version, platform: 'extension' } });
    return false;
  }

  if (msg.type === 'PLAYER_STATE_UPDATE') {
    latestSnapshot = msg.snapshot;
    sendResponse({ ok: true });
    return false;
  }

  if (msg.type === 'POPUP_GET_STATE') {
    const manifest = chrome.runtime.getManifest();
    sendResponse({ ok: true, version: manifest.version, snapshot: latestSnapshot });
    return false;
  }

  if (msg.type === 'NET_FETCH') {
    handleNetFetch(msg.req)
      .then((result) => sendResponse({ ok: true, result }))
      .catch((err: unknown) =>
        sendResponse({ ok: false, error: err instanceof Error ? err.message : String(err) }),
      );
    return true;
  }

  if (msg.type === 'GET_YM_OAUTH_TOKEN') {
    handleGetYmOAuthToken()
      .then((result) => sendResponse({ ok: true, result }))
      .catch((err: unknown) =>
        sendResponse({ ok: false, error: err instanceof Error ? err.message : String(err) }),
      );
    return true;
  }

  return false;
});
