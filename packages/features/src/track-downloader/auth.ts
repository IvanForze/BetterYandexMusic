import type { PlatformBridge } from '@bym/platform';
import type { CleanupFn } from '@bym/types';
import { authPromptPendingSignal, showDownloadToast } from './state.ts';
import type { TrackStreamInfo } from './types.ts';

export const YM_OAUTH_AUTHORIZE_URL =
  'https://oauth.yandex.ru/authorize?response_type=token&client_id=23cabbbdc6cd418abb4b39c32c41195d';

const YM_TOKEN_PATTERN = /(?:y0_|AQAAAA|AgAAAA)[a-zA-Z0-9_-]{20,}/;

// TODO(security): OAuth tokens are kept strictly in memory and never persisted to
// localStorage/sessionStorage to avoid XSS token exfiltration. Electron uses Yandex Music's
// own session state and Extension retrieves the token via the background worker's HttpOnly cookies.
let capturedOAuthToken: string | null = null;

/**
 * Normalizes a raw OAuth/Bearer token string into `"OAuth <token>"` format.
 */
export function cleanTokenFormat(raw: unknown): string | null {
  if (!raw || typeof raw !== 'string') return null;
  let token = raw.trim();
  const lower = token.toLowerCase();
  if (lower.startsWith('oauth ')) {
    token = token.slice(6).trim();
  } else if (lower.startsWith('bearer ')) {
    token = token.slice(7).trim();
  }
  token = token.replace(/^["']|["']$/g, '').trim();
  if (token.length < 10) return null;
  return `OAuth ${token}`;
}

export function getCapturedOAuthToken(): string | null {
  return capturedOAuthToken;
}

export function setCapturedOAuthToken(raw: unknown): string | null {
  if (raw === null || raw === undefined) {
    capturedOAuthToken = null;
    return null;
  }
  const cleaned = cleanTokenFormat(raw);
  if (cleaned) {
    capturedOAuthToken = cleaned;
  }
  return cleaned;
}

export function resetCapturedOAuthToken(): void {
  capturedOAuthToken = null;
}

export function extractTokenFromHeaders(headers: HeadersInit | undefined): string | null {
  if (!headers) return null;
  let rawAuth: string | null = null;
  try {
    if (headers instanceof Headers) {
      rawAuth = headers.get('authorization') ?? headers.get('Authorization');
    } else if (Array.isArray(headers)) {
      for (const [key, val] of headers) {
        if (key.toLowerCase() === 'authorization') {
          rawAuth = val;
          break;
        }
      }
    } else if (typeof headers === 'object') {
      const rec = headers as Record<string, string | undefined>;
      rawAuth = rec.authorization ?? rec.Authorization ?? rec.AUTHORIZATION ?? null;
    }
  } catch {
    return null;
  }
  return rawAuth ? cleanTokenFormat(rawAuth) : null;
}

function scanStorageForYmToken(storage: Storage): string | null {
  try {
    for (let i = 0; i < storage.length; i++) {
      const key = storage.key(i);
      if (!key) continue;
      const val = storage.getItem(key);
      if (!val) continue;
      const match = val.match(YM_TOKEN_PATTERN);
      if (match?.[0]) {
        const cleaned = cleanTokenFormat(match[0]);
        if (cleaned) return cleaned;
      }
    }
  } catch {
    // Ignore storage access errors
  }
  return null;
}

/**
 * Discovers an existing Yandex Music OAuth token from in-memory capture,
 * Yandex Music's own page storage/runtime globals, or cookies.
 */
export function discoverOAuthTokenFromPage(): string | null {
  if (capturedOAuthToken) {
    return capturedOAuthToken;
  }

  // 1. Check Yandex Music's native `oauth` key (used by Electron desktop & web client)
  try {
    const rawOauth = localStorage.getItem('oauth');
    if (rawOauth) {
      try {
        const parsed = JSON.parse(rawOauth) as Record<string, unknown> | null;
        if (parsed && typeof parsed === 'object') {
          const tokenVal =
            parsed.value ?? parsed.token ?? parsed.accessToken ?? parsed.access_token;
          const cleaned = cleanTokenFormat(tokenVal);
          if (cleaned) {
            capturedOAuthToken = cleaned;
            return cleaned;
          }
        }
      } catch {
        const cleaned = cleanTokenFormat(rawOauth);
        if (cleaned) {
          capturedOAuthToken = cleaned;
          return cleaned;
        }
      }
    }
  } catch {
    // Ignore localStorage errors
  }

  // 2. Scan existing page storage for Yandex OAuth token patterns
  const fromLocal =
    typeof localStorage !== 'undefined' ? scanStorageForYmToken(localStorage) : null;
  if (fromLocal) {
    capturedOAuthToken = fromLocal;
    return fromLocal;
  }

  const fromSession =
    typeof sessionStorage !== 'undefined' ? scanStorageForYmToken(sessionStorage) : null;
  if (fromSession) {
    capturedOAuthToken = fromSession;
    return fromSession;
  }

  // 3. Check page runtime globals
  try {
    const win = window as unknown as {
      __INITIAL_STATE__?: {
        passport?: { user?: { token?: string } };
        user?: { token?: string };
      };
      passport?: { user?: { token?: string } };
      DATAPACK?: { token?: string };
    };
    const fromWindow =
      win.__INITIAL_STATE__?.passport?.user?.token ??
      win.__INITIAL_STATE__?.user?.token ??
      win.passport?.user?.token ??
      win.DATAPACK?.token;
    const cleaned = cleanTokenFormat(fromWindow);
    if (cleaned) {
      capturedOAuthToken = cleaned;
      return cleaned;
    }
  } catch {
    // Ignore runtime global errors
  }

  // 4. Check document.cookie
  try {
    const cookieMatch = document.cookie.match(/oauth_token=([^;]+)/);
    if (cookieMatch?.[1]) {
      const cleaned = cleanTokenFormat(decodeURIComponent(cookieMatch[1]));
      if (cleaned) {
        capturedOAuthToken = cleaned;
        return cleaned;
      }
    }
  } catch {
    // Ignore cookie errors
  }

  return null;
}

/**
 * Ensures an OAuth token is available, querying the privileged platform host
 * (Extension background worker via cookies) when not yet captured in page memory.
 */
export async function ensureOAuthToken(platform: PlatformBridge): Promise<string | null> {
  const local = discoverOAuthTokenFromPage();
  if (local) return local;

  try {
    const hostToken = await platform.auth.getYmOAuthToken();
    if (hostToken) {
      return setCapturedOAuthToken(hostToken);
    }
  } catch {
    // Host token lookup is best-effort
  }

  return null;
}

export interface OAuthPopupAttempt {
  blocked: boolean;
  promise: Promise<string | null>;
}

/**
 * Must be called directly inside a user gesture when triggered from a fallback modal
 * so browser popup blockers allow the Yandex ID OAuth window.
 */
export function openOAuthPopupAndPoll(): OAuthPopupAttempt {
  let popup: Window | null = null;
  try {
    popup = window.open(YM_OAUTH_AUTHORIZE_URL, 'ym_oauth', 'width=550,height=650');
  } catch {
    popup = null;
  }

  if (!popup || popup.closed || typeof popup.closed === 'undefined') {
    return { blocked: true, promise: Promise.resolve(null) };
  }

  const targetPopup = popup;
  const promise = new Promise<string | null>((resolve) => {
    const timer = window.setInterval(() => {
      try {
        if (targetPopup.closed) {
          window.clearInterval(timer);
          resolve(null);
          return;
        }
        const href = targetPopup.location.href;
        if (href?.includes('access_token=')) {
          const match = href.match(/access_token=([^&]+)/);
          if (match?.[1]) {
            const token = setCapturedOAuthToken(decodeURIComponent(match[1]));
            targetPopup.close();
            window.clearInterval(timer);
            resolve(token);
          }
        }
      } catch {
        // Cross-origin until redirected back to music.yandex.ru
      }
    }, 300);
  });

  return { blocked: false, promise };
}

/**
 * Authorizes via a Yandex ID OAuth popup, falling back to the Preact confirmation modal
 * if the browser blocks the initial popup window.
 */
export async function authorizeViaOAuthPopup(): Promise<string | null> {
  const attempt = openOAuthPopupAndPoll();
  if (!attempt.blocked) {
    showDownloadToast('Подтверждение доступа Яндекс Плюс...', 'info');
    const token = await attempt.promise;
    if (token) {
      showDownloadToast('Авторизация успешна! Полное скачивание разблокировано.', 'success');
    }
    return token;
  }

  return new Promise<string | null>((resolve) => {
    const existing = authPromptPendingSignal.value;
    if (existing) {
      existing.resolve(null);
    }
    authPromptPendingSignal.value = { resolve };
  });
}

function normalizeCapturedDownloadInfo(
  raw: Record<string, unknown>,
  sourceUrl: string,
): TrackStreamInfo | null {
  let trackId = raw.trackId ? String(raw.trackId) : '';
  if (!trackId && sourceUrl) {
    try {
      const normalizedUrl = sourceUrl.startsWith('http')
        ? sourceUrl
        : `https://api.music.yandex.net${sourceUrl.startsWith('/') ? sourceUrl : `/${sourceUrl}`}`;
      trackId = new URL(normalizedUrl).searchParams.get('trackId') ?? '';
    } catch {
      // Ignore invalid URL
    }
  }

  const urls = Array.isArray(raw.urls)
    ? raw.urls.filter((u): u is string => typeof u === 'string')
    : undefined;
  const url = typeof raw.url === 'string' ? raw.url : (urls?.[0] ?? '');
  if (!url && !trackId) return null;

  return {
    trackId,
    url,
    urls,
    key: typeof raw.key === 'string' ? raw.key : undefined,
    codec: typeof raw.codec === 'string' ? raw.codec : '',
    bitrate: typeof raw.bitrate === 'number' ? raw.bitrate : 0,
    quality: typeof raw.quality === 'string' ? raw.quality : '',
  };
}

interface PatchedXmlHttpRequest extends XMLHttpRequest {
  __bymInterceptedUrl?: string;
}

/**
 * Wraps `window.fetch` and `XMLHttpRequest` to capture `/get-file-info` stream responses
 * and Yandex Music `Authorization` headers in memory. Restores originals cleanly on cleanup.
 */
export function installNetworkInterceptor(
  onStreamCaptured: (info: TrackStreamInfo) => void,
  onTokenCaptured?: (token: string) => void,
): CleanupFn {
  const originalFetch = window.fetch;

  const inspectHeaders = (headers: HeadersInit | undefined) => {
    const cleaned = extractTokenFromHeaders(headers);
    if (cleaned && cleaned !== capturedOAuthToken) {
      capturedOAuthToken = cleaned;
      onTokenCaptured?.(cleaned);
    }
  };

  window.fetch = function patchedFetch(
    input: RequestInfo | URL,
    init?: RequestInit,
  ): Promise<Response> {
    try {
      if (init?.headers) inspectHeaders(init.headers);
      if (input instanceof Request && input.headers) inspectHeaders(input.headers);
    } catch {
      // Ignore header inspection errors
    }

    const fetchPromise = originalFetch.call(this, input, init);
    try {
      const url =
        typeof input === 'string'
          ? input
          : input instanceof URL
            ? input.href
            : input instanceof Request
              ? input.url
              : '';

      if (url.includes('get-file-info')) {
        fetchPromise
          .then(async (response) => {
            try {
              const clone = response.clone();
              const data = (await clone.json()) as {
                downloadInfo?: Record<string, unknown>;
              } | null;
              if (data?.downloadInfo) {
                const info = normalizeCapturedDownloadInfo(data.downloadInfo, url);
                if (info) onStreamCaptured(info);
              }
            } catch {
              // Ignore non-JSON responses
            }
          })
          .catch(() => {});
      }
    } catch {
      // Never interfere with host fetch
    }
    return fetchPromise;
  };

  const origOpen = XMLHttpRequest.prototype.open;
  const origSend = XMLHttpRequest.prototype.send;
  const origSetRequestHeader = XMLHttpRequest.prototype.setRequestHeader;
  let xhrPatched = false;

  try {
    XMLHttpRequest.prototype.setRequestHeader = function patchedSetHeader(
      header: string,
      value: string,
    ): void {
      if (header && header.toLowerCase() === 'authorization') {
        inspectHeaders({ authorization: value });
      }
      origSetRequestHeader.call(this, header, value);
    };

    XMLHttpRequest.prototype.open = function patchedOpen(
      this: PatchedXmlHttpRequest,
      method: string,
      url: string | URL,
      async?: boolean,
      username?: string | null,
      password?: string | null,
    ): void {
      this.__bymInterceptedUrl = typeof url === 'string' ? url : url.href;
      origOpen.call(this, method, url, async ?? true, username ?? null, password ?? null);
    };

    XMLHttpRequest.prototype.send = function patchedSend(
      this: PatchedXmlHttpRequest,
      body?: Document | XMLHttpRequestBodyInit | null,
    ): void {
      const url = this.__bymInterceptedUrl;
      if (url?.includes('get-file-info')) {
        this.addEventListener('load', () => {
          try {
            const data = JSON.parse(this.responseText) as {
              downloadInfo?: Record<string, unknown>;
            } | null;
            if (data?.downloadInfo) {
              const info = normalizeCapturedDownloadInfo(data.downloadInfo, url);
              if (info) onStreamCaptured(info);
            }
          } catch {
            // Ignore malformed JSON
          }
        });
      }
      origSend.call(this, body);
    };
    xhrPatched = true;
  } catch {
    xhrPatched = false;
  }

  return () => {
    window.fetch = originalFetch;
    if (xhrPatched) {
      XMLHttpRequest.prototype.open = origOpen;
      XMLHttpRequest.prototype.send = origSend;
      XMLHttpRequest.prototype.setRequestHeader = origSetRequestHeader;
    }
  };
}
