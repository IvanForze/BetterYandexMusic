import type { PlatformBridge } from '@bym/platform';
import { decodeBase64ToBytes } from './id3.ts';
import type { SoundCloudTrack, SoundCloudTranscoding } from './types.ts';

const SOUNDCLOUD_HOME_URL = 'https://soundcloud.com/';
const SOUNDCLOUD_API_BASE = 'https://api-v2.soundcloud.com';
const CLIENT_ID_PATTERN = /client_id\s*:\s*["']([a-zA-Z0-9]{20,64})["']/;
const SCRIPT_SRC_PATTERN = /<script[^>]+src="([^"]+)"/g;
const MAX_HLS_SEGMENTS = 160;
const HLS_BATCH_SIZE = 6;

function scoreTranscoding(t: SoundCloudTranscoding): number {
  const protocol = t.format?.protocol ?? '';
  const mime = (t.format?.mime_type ?? '').toLowerCase();
  const preset = (t.preset ?? '').toLowerCase();
  const isMp3 = mime.includes('mpeg') || preset.includes('mp3');
  const isAacMp4 = mime.includes('mp4') || preset.includes('aac');
  const snippedPenalty = t.snipped ? 100 : 0;

  if (protocol === 'progressive' && isMp3) return 1 + snippedPenalty;
  if (protocol === 'progressive') return 2 + snippedPenalty;
  if (protocol === 'hls' && isMp3) return 3 + snippedPenalty;
  if (protocol === 'hls' && isAacMp4) return 4 + snippedPenalty;
  if (protocol === 'hls') return 5 + snippedPenalty;
  return 6 + snippedPenalty;
}

export function orderTranscodings(
  transcodings: SoundCloudTranscoding[] | undefined,
): SoundCloudTranscoding[] {
  if (!Array.isArray(transcodings) || transcodings.length === 0) return [];
  return [...transcodings].sort((a, b) => scoreTranscoding(a) - scoreTranscoding(b));
}

export function selectPreferredTranscoding(
  transcodings: SoundCloudTranscoding[] | undefined,
): SoundCloudTranscoding | null {
  return orderTranscodings(transcodings)[0] ?? null;
}

export function parseM3u8SegmentUrls(playlistText: string, baseUrl: string): string[] {
  const segments: string[] = [];
  for (const rawLine of playlistText.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;

    // Include fMP4 initialization segment (#EXT-X-MAP:URI="...") when present (e.g. aac_160k HLS)
    if (line.startsWith('#EXT-X-MAP:')) {
      const uriMatch = /URI="([^"]+)"/.exec(line);
      if (uriMatch?.[1]) {
        try {
          const resolved = new URL(uriMatch[1], baseUrl).href;
          if (resolved.startsWith('https://')) {
            segments.push(resolved);
          }
        } catch {
          // Ignore malformed init segment URI
        }
      }
      continue;
    }

    if (line.startsWith('#')) continue;
    try {
      const resolved = new URL(line, baseUrl).href;
      if (resolved.startsWith('https://')) {
        segments.push(resolved);
      }
    } catch {
      // Ignore malformed segment line
    }
    if (segments.length >= MAX_HLS_SEGMENTS) break;
  }
  return segments;
}

export function isHlsPlaylistUrl(url: string, contentType?: string): boolean {
  const lowerUrl = url.toLowerCase();
  const lowerCt = (contentType ?? '').toLowerCase();
  return (
    lowerUrl.includes('.m3u8') ||
    lowerUrl.includes('/playlist') ||
    lowerCt.includes('mpegurl') ||
    lowerCt.includes('vnd.apple')
  );
}

/**
 * SoundCloud API v2 client using PlatformBridge.net.fetch (CORS & CSP safe across Extension + Electron).
 */
export class SoundCloudClient {
  private readonly platform: PlatformBridge;
  private cachedClientId: string | null = null;
  private clientIdPromise: Promise<string> | null = null;

  constructor(platform: PlatformBridge) {
    this.platform = platform;
  }

  clearClientIdCache(): void {
    this.cachedClientId = null;
    this.clientIdPromise = null;
  }

  async getClientId(forceRefresh = false): Promise<string> {
    if (!forceRefresh && this.cachedClientId) {
      return this.cachedClientId;
    }
    if (!forceRefresh && this.clientIdPromise) {
      return this.clientIdPromise;
    }

    const promise = this.discoverClientId();
    this.clientIdPromise = promise;
    try {
      const clientId = await promise;
      this.cachedClientId = clientId;
      return clientId;
    } finally {
      if (this.clientIdPromise === promise) {
        this.clientIdPromise = null;
      }
    }
  }

  private async discoverClientId(): Promise<string> {
    const homeRes = await this.platform.net.fetch({
      url: SOUNDCLOUD_HOME_URL,
      responseType: 'text',
      timeoutMs: 20_000,
    });
    if (!homeRes.ok) {
      throw new Error(`SoundCloud homepage returned HTTP ${homeRes.status}`);
    }

    const scriptUrls: string[] = [];
    for (const match of homeRes.body.matchAll(SCRIPT_SRC_PATTERN)) {
      const rawSrc = match[1];
      if (!rawSrc) continue;
      try {
        const resolved = new URL(rawSrc, SOUNDCLOUD_HOME_URL).href;
        if (resolved.startsWith('https://')) {
          scriptUrls.push(resolved);
        }
      } catch {
        // Ignore invalid script URLs
      }
    }

    // Newer / app bundle scripts are usually at the bottom of the page
    for (const scriptUrl of scriptUrls.reverse()) {
      try {
        const scriptRes = await this.platform.net.fetch({
          url: scriptUrl,
          responseType: 'text',
          timeoutMs: 15_000,
        });
        if (!scriptRes.ok) continue;
        const match = CLIENT_ID_PATTERN.exec(scriptRes.body);
        if (match?.[1]) {
          return match[1];
        }
      } catch {
        // Skip scripts on disallowed hosts or transient failures
      }
    }

    throw new Error('SoundCloud client_id not found in homepage bundles');
  }

  private async fetchApiJson<T>(buildUrl: (clientId: string) => string): Promise<T> {
    let clientId = await this.getClientId(false);
    let res = await this.platform.net.fetch({
      url: buildUrl(clientId),
      responseType: 'text',
      timeoutMs: 20_000,
    });

    if (res.status === 401 || res.status === 403) {
      this.clearClientIdCache();
      clientId = await this.getClientId(true);
      res = await this.platform.net.fetch({
        url: buildUrl(clientId),
        responseType: 'text',
        timeoutMs: 20_000,
      });
    }

    if (!res.ok) {
      throw new Error(`SoundCloud API returned HTTP ${res.status}`);
    }

    return JSON.parse(res.body) as T;
  }

  async searchTracks(query: string, limit = 8): Promise<SoundCloudTrack[]> {
    const trimmed = query.trim();
    if (!trimmed) return [];
    const data = await this.fetchApiJson<{ collection?: SoundCloudTrack[] }>(
      (clientId) =>
        `${SOUNDCLOUD_API_BASE}/search/tracks?q=${encodeURIComponent(trimmed)}&client_id=${encodeURIComponent(clientId)}&limit=${limit}&app_locale=ru`,
    );
    return Array.isArray(data.collection) ? data.collection : [];
  }

  async getTrackInfo(trackId: string | number): Promise<SoundCloudTrack | null> {
    const cleanId = String(trackId)
      .replace(/^soundcloud:/, '')
      .trim();
    if (!cleanId) return null;
    return this.fetchApiJson<SoundCloudTrack>(
      (clientId) =>
        `${SOUNDCLOUD_API_BASE}/tracks/${encodeURIComponent(cleanId)}?client_id=${encodeURIComponent(clientId)}`,
    );
  }

  async getStreamUrl(track: SoundCloudTrack): Promise<string | null> {
    const candidates = orderTranscodings(track.media?.transcodings);
    if (candidates.length === 0) return null;

    let lastError: unknown = null;
    for (const transcoding of candidates) {
      if (!transcoding.url) continue;
      const sep = transcoding.url.includes('?') ? '&' : '?';
      const authSuffix = track.track_authorization
        ? `&track_authorization=${encodeURIComponent(track.track_authorization)}`
        : '';

      try {
        const data = await this.fetchApiJson<{ url?: string }>(
          (clientId) =>
            `${transcoding.url}${sep}client_id=${encodeURIComponent(clientId)}${authSuffix}`,
        );
        if (data.url) {
          return data.url;
        }
      } catch (err) {
        lastError = err;
        // Try next available transcoding (e.g. MP3 HLS returned 404 -> fall back to AAC HLS)
      }
    }

    if (lastError) {
      throw lastError;
    }
    return null;
  }

  async fetchBinaryBytes(
    url: string,
    timeoutMs = 60_000,
  ): Promise<{ bytes: Uint8Array; contentType: string }> {
    const res = await this.platform.net.fetch({
      url,
      responseType: 'base64',
      timeoutMs,
    });
    if (!res.ok) {
      throw new Error(`Binary fetch failed with HTTP ${res.status}`);
    }
    const bytes = decodeBase64ToBytes(res.body);
    return {
      bytes,
      contentType: res.contentType || 'application/octet-stream',
    };
  }

  /**
   * Downloads a SoundCloud stream (direct progressive MP3 or HLS .m3u8 segments) into raw bytes.
   */
  async fetchAudioBytes(streamUrl: string): Promise<{ bytes: Uint8Array; contentType: string }> {
    if (isHlsPlaylistUrl(streamUrl)) {
      const playlistRes = await this.platform.net.fetch({
        url: streamUrl,
        responseType: 'text',
        timeoutMs: 30_000,
      });
      if (!playlistRes.ok) {
        throw new Error(`HLS playlist fetch failed with HTTP ${playlistRes.status}`);
      }
      if (playlistRes.body.trimStart().startsWith('#EXTM3U')) {
        return this.downloadHlsSegments(playlistRes.body, streamUrl);
      }
    }

    const res = await this.fetchBinaryBytes(streamUrl, 60_000);
    // Double-check if server returned an M3U8 playlist despite neutral URL
    if (
      isHlsPlaylistUrl(streamUrl, res.contentType) ||
      (res.bytes.length > 7 &&
        res.bytes[0] === 0x23 && // '#'
        res.bytes[1] === 0x45 && // 'E'
        res.bytes[2] === 0x58 && // 'X'
        res.bytes[3] === 0x54) // 'T'
    ) {
      const text = new TextDecoder().decode(res.bytes);
      if (text.trimStart().startsWith('#EXTM3U')) {
        return this.downloadHlsSegments(text, streamUrl);
      }
    }

    return {
      bytes: res.bytes,
      contentType:
        res.contentType && res.contentType !== 'application/octet-stream'
          ? res.contentType
          : 'audio/mpeg',
    };
  }

  private async downloadHlsSegments(
    playlistText: string,
    baseUrl: string,
  ): Promise<{ bytes: Uint8Array; contentType: string }> {
    const segmentUrls = parseM3u8SegmentUrls(playlistText, baseUrl);
    if (segmentUrls.length === 0) {
      throw new Error('HLS playlist contains no playable segments');
    }

    const chunks: Uint8Array[] = new Array(segmentUrls.length);
    for (let i = 0; i < segmentUrls.length; i += HLS_BATCH_SIZE) {
      const batch = segmentUrls.slice(i, i + HLS_BATCH_SIZE);
      const results = await Promise.all(
        batch.map(async (segUrl) => {
          const seg = await this.fetchBinaryBytes(segUrl, 30_000);
          return seg.bytes;
        }),
      );
      for (let j = 0; j < results.length; j++) {
        chunks[i + j] = results[j] ?? new Uint8Array(0);
      }
    }

    let totalLen = 0;
    for (const chunk of chunks) totalLen += chunk.length;
    const merged = new Uint8Array(totalLen);
    let offset = 0;
    for (const chunk of chunks) {
      merged.set(chunk, offset);
      offset += chunk.length;
    }

    const lowerBase = baseUrl.toLowerCase();
    const isMp4 =
      lowerBase.includes('aac_') ||
      playlistText.includes('#EXT-X-MAP:') ||
      segmentUrls.some((u) => /\.m4[as](\?|$)/i.test(u) || /\.mp4(\?|$)/i.test(u));

    return { bytes: merged, contentType: isMp4 ? 'audio/mp4' : 'audio/mpeg' };
  }

  /**
   * Fetches audio or artwork through PlatformBridge and returns a same-origin Blob URL
   * that passes Yandex Music's strict `media-src` / `img-src` CSP.
   */
  async fetchAudioBlobUrl(streamUrl: string): Promise<string> {
    const { bytes, contentType } = await this.fetchAudioBytes(streamUrl);
    const blob = new Blob([bytes.buffer as ArrayBuffer], { type: contentType });
    return URL.createObjectURL(blob);
  }

  async fetchImageBlobUrl(imageUrl: string): Promise<string | null> {
    try {
      const { bytes, contentType } = await this.fetchBinaryBytes(imageUrl, 20_000);
      const blob = new Blob([bytes.buffer as ArrayBuffer], {
        type: contentType.startsWith('image/') ? contentType : 'image/jpeg',
      });
      return URL.createObjectURL(blob);
    } catch {
      return null;
    }
  }
}
