/**
 * Strict URL validation for privileged CORS-free network proxies
 * (Extension Background Service Worker & Electron Preload) and Sync Server connections.
 */
const ALLOWED_HTTPS_HOST_SUFFIXES = [
  'music.yandex.ru',
  'music.yandex.net',
  'avatars.yandex.net',
  'storage.yandex.net',
  'dst.yandex.net',
  'mds.yandex.net',
  'strm.yandex.net',
  'yandex.ru',
  'lrclib.net',
  'soundcloud.com',
  'soundcloud.cloud',
  'sndcdn.com',
  'translate.googleapis.com',
  'ws.audioscrobbler.com',
  'api.listenbrainz.org',
  'risazatvorchestvo.com',
  'genius.com',
  'rapgenius.com',
  'imgur.com',
  'wikimedia.org',
  'giphy.com',
  'ytimg.com',
  'api.github.com',
  'trycloudflare.com',
] as const;

export const SYNC_ROOM_ID_RE = /^[a-zA-Z0-9_-]{1,64}$/;

export function isValidSyncRoomId(roomId: string): boolean {
  return typeof roomId === 'string' && SYNC_ROOM_ID_RE.test(roomId);
}

function isPrivateLanIpv4(hostname: string): boolean {
  const parts = hostname.split('.');
  if (parts.length !== 4) return false;
  const nums = parts.map((p) => (/^\d{1,3}$/.test(p) ? Number(p) : -1));
  if (nums.some((n) => n < 0 || n > 255)) return false;
  const a = nums[0] ?? -1;
  const b = nums[1] ?? -1;
  if (a === 10) return true;
  if (a === 192 && b === 168) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  return false;
}

/**
 * Validates a Socket.IO sync server URL:
 * - Rejects credentials in URL (`user:pass@host`)
 * - Allows any valid `https://` host (e.g. Cloudflare tunnels or self-hosted HTTPS servers)
 * - Allows `http://` only for loopback (`localhost`, `127.0.0.1`, `[::1]`) or private LAN IPv4
 */
export function isAllowedSyncServerUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.username || parsed.password) return false;
    if (!parsed.hostname) return false;

    if (parsed.protocol === 'https:') {
      return true;
    }

    if (parsed.protocol === 'http:') {
      const host = parsed.hostname.toLowerCase();
      return (
        host === 'localhost' || host === '127.0.0.1' || host === '[::1]' || isPrivateLanIpv4(host)
      );
    }

    return false;
  } catch {
    return false;
  }
}

export function normalizeSyncServerUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!isAllowedSyncServerUrl(trimmed)) {
    throw new Error('Недопустимый URL сервера синхронизации (используйте https:// или localhost)');
  }
  const parsed = new URL(trimmed);
  return `${parsed.protocol}//${parsed.host}`;
}

export function isAllowedProxyUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol === 'https:') {
      const host = parsed.hostname.toLowerCase();
      return (
        (host === 'api.betterlyrics.org' &&
          (parsed.pathname === '/getLyrics' || parsed.pathname === '/qq/getLyrics')) ||
        ALLOWED_HTTPS_HOST_SUFFIXES.some(
          (allowed) => host === allowed || host.endsWith(`.${allowed}`),
        )
      );
    }
    if (
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export function assertAllowedProxyUrl(rawUrl: string): URL {
  if (!isAllowedProxyUrl(rawUrl)) {
    throw new Error(`Blocked proxy request to disallowed URL: ${rawUrl}`);
  }
  return new URL(rawUrl);
}
