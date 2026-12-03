import type { PlatformBridge } from '@bym/platform';
import { md5 } from './md5.ts';

export interface ScrobblerConfig {
  lastfmEnabled: boolean;
  lastfmApiKey: string;
  lastfmSecret: string;
  lastfmSessionKey: string;
  lastfmUsername: string;
  listenbrainzEnabled: boolean;
  listenbrainzToken: string;
  listenbrainzUsername: string;
}

export interface ScrobbleTrack {
  id: string;
  title: string;
  artist: string;
  album: string;
  durationMs: number;
}

const LASTFM_ENDPOINT = 'https://ws.audioscrobbler.com/2.0/';
const LISTENBRAINZ_SUBMIT_URL = 'https://api.listenbrainz.org/1/submit-listens';
const LISTENBRAINZ_VALIDATE_URL = 'https://api.listenbrainz.org/1/validate-token';

export function generateLastFmSignature(params: Record<string, string>, secret: string): string {
  const sortedKeys = Object.keys(params).sort();
  let payload = '';
  for (const key of sortedKeys) {
    if (key !== 'format' && key !== 'callback') {
      payload += `${key}${params[key] ?? ''}`;
    }
  }
  payload += secret;
  return md5(payload);
}

async function fetchJson<T>(
  platform: PlatformBridge,
  url: string,
  options: { method?: 'GET' | 'POST'; headers?: Record<string, string>; body?: string } = {},
): Promise<T> {
  const res = await platform.net.fetch({
    url,
    method: options.method ?? 'GET',
    headers: options.headers,
    body: options.body,
    timeoutMs: 15_000,
  });

  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }

  return JSON.parse(res.body) as T;
}

export class ScrobblerApi {
  constructor(private readonly platform: PlatformBridge) {}

  async lastFmGetToken(apiKey: string, secret: string): Promise<string> {
    if (!apiKey || !secret) {
      throw new Error('Укажите API Key и Shared Secret от Last.fm');
    }
    const params: Record<string, string> = {
      api_key: apiKey,
      method: 'auth.getToken',
    };
    const apiSig = generateLastFmSignature(params, secret);
    const query = new URLSearchParams({ ...params, api_sig: apiSig, format: 'json' });
    const data = await fetchJson<{ token?: string; message?: string }>(
      this.platform,
      `${LASTFM_ENDPOINT}?${query.toString()}`,
    );
    if (!data.token) {
      throw new Error(data.message ?? 'Не удалось получить токен Last.fm');
    }
    return data.token;
  }

  async lastFmGetSession(
    token: string,
    apiKey: string,
    secret: string,
  ): Promise<{ sessionKey: string; username: string }> {
    const params: Record<string, string> = {
      api_key: apiKey,
      method: 'auth.getSession',
      token,
    };
    const apiSig = generateLastFmSignature(params, secret);
    const query = new URLSearchParams({ ...params, api_sig: apiSig, format: 'json' });
    const data = await fetchJson<{
      session?: { key: string; name: string };
      message?: string;
    }>(this.platform, `${LASTFM_ENDPOINT}?${query.toString()}`);

    if (!data.session?.key || !data.session?.name) {
      throw new Error(data.message ?? 'Не удалось получить сессию Last.fm');
    }
    return {
      sessionKey: data.session.key,
      username: data.session.name,
    };
  }

  async lastFmNowPlaying(track: ScrobbleTrack, config: ScrobblerConfig): Promise<void> {
    if (
      !config.lastfmEnabled ||
      !config.lastfmSessionKey ||
      !config.lastfmApiKey ||
      !config.lastfmSecret
    ) {
      return;
    }

    const params: Record<string, string> = {
      api_key: config.lastfmApiKey,
      artist: track.artist,
      track: track.title,
      method: 'track.updateNowPlaying',
      sk: config.lastfmSessionKey,
    };
    if (track.album) params.album = track.album;
    if (track.durationMs > 0) params.duration = String(Math.round(track.durationMs / 1000));

    params.api_sig = generateLastFmSignature(params, config.lastfmSecret);
    params.format = 'json';

    await fetchJson(this.platform, LASTFM_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(params).toString(),
    });
  }

  async lastFmScrobble(track: ScrobbleTrack, config: ScrobblerConfig): Promise<void> {
    if (
      !config.lastfmEnabled ||
      !config.lastfmSessionKey ||
      !config.lastfmApiKey ||
      !config.lastfmSecret
    ) {
      return;
    }

    const params: Record<string, string> = {
      api_key: config.lastfmApiKey,
      artist: track.artist,
      track: track.title,
      timestamp: String(Math.floor(Date.now() / 1000)),
      method: 'track.scrobble',
      sk: config.lastfmSessionKey,
    };
    if (track.album) params.album = track.album;
    if (track.durationMs > 0) params.duration = String(Math.round(track.durationMs / 1000));

    params.api_sig = generateLastFmSignature(params, config.lastfmSecret);
    params.format = 'json';

    await fetchJson(this.platform, LASTFM_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(params).toString(),
    });
  }

  async listenBrainzValidateToken(token: string): Promise<string> {
    const data = await fetchJson<{ valid?: boolean; user_name?: string }>(
      this.platform,
      LISTENBRAINZ_VALIDATE_URL,
      {
        headers: { Authorization: `Token ${token}` },
      },
    );
    if (data.valid && data.user_name) {
      return data.user_name;
    }
    throw new Error('Недействительный токен ListenBrainz');
  }

  async listenBrainzSubmit(
    track: ScrobbleTrack,
    config: ScrobblerConfig,
    kind: 'playing_now' | 'single',
  ): Promise<void> {
    if (!config.listenbrainzEnabled || !config.listenbrainzToken) return;

    const item: Record<string, unknown> = {
      track_metadata: {
        artist_name: track.artist,
        track_name: track.title,
        ...(track.album ? { release_name: track.album } : {}),
        additional_info: {
          media_player: 'BetterYandexMusic',
          ...(track.durationMs > 0 ? { duration_ms: track.durationMs } : {}),
        },
      },
    };
    if (kind === 'single') {
      item.listened_at = Math.floor(Date.now() / 1000);
    }

    await fetchJson(this.platform, LISTENBRAINZ_SUBMIT_URL, {
      method: 'POST',
      headers: {
        Authorization: `Token ${config.listenbrainzToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ listen_type: kind, payload: [item] }),
    });
  }
}
