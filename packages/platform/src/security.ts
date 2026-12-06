/**
 * Strict URL validation for privileged CORS-free network proxies
 * (Extension Background Service Worker & Electron Preload).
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
] as const;

export function isAllowedProxyUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol === 'https:') {
      const host = parsed.hostname.toLowerCase();
      return ALLOWED_HTTPS_HOST_SUFFIXES.some(
        (allowed) => host === allowed || host.endsWith(`.${allowed}`),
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
