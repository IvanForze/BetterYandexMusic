import { signal } from '@preact/signals';
import type { ScrobblerConfig } from './api.ts';

// TODO(security): Preserving legacy localStorage keys so existing users keep their
// Last.fm / ListenBrainz connections seamlessly on upgrade. Migrate to OS keychain /
// extension-only background storage in a future security hardening pass.
const KEYS = {
  lastfmEnabled: 'ymScrobblerLastfmEnabled',
  lastfmApiKey: 'ymScrobblerLastfmApiKey',
  lastfmSecret: 'ymScrobblerLastfmSecret',
  lastfmSessionKey: 'ymScrobblerLastfmSessionKey',
  lastfmUsername: 'ymScrobblerLastfmUsername',
  listenbrainzEnabled: 'ymScrobblerListenbrainzEnabled',
  listenbrainzToken: 'ymScrobblerListenbrainzToken',
  listenbrainzUsername: 'ymScrobblerListenbrainzUsername',
} as const;

export const DEFAULT_SCROBBLER_CONFIG: ScrobblerConfig = {
  lastfmEnabled: false,
  lastfmApiKey: '',
  lastfmSecret: '',
  lastfmSessionKey: '',
  lastfmUsername: '',
  listenbrainzEnabled: false,
  listenbrainzToken: '',
  listenbrainzUsername: '',
};

export const scrobblerConfigSignal = signal<ScrobblerConfig>({ ...DEFAULT_SCROBBLER_CONFIG });

export function readScrobblerConfig(): ScrobblerConfig {
  try {
    return {
      lastfmEnabled: localStorage.getItem(KEYS.lastfmEnabled) === 'true',
      lastfmApiKey: localStorage.getItem(KEYS.lastfmApiKey) ?? '',
      lastfmSecret: localStorage.getItem(KEYS.lastfmSecret) ?? '',
      lastfmSessionKey: localStorage.getItem(KEYS.lastfmSessionKey) ?? '',
      lastfmUsername: localStorage.getItem(KEYS.lastfmUsername) ?? '',
      listenbrainzEnabled: localStorage.getItem(KEYS.listenbrainzEnabled) === 'true',
      listenbrainzToken: localStorage.getItem(KEYS.listenbrainzToken) ?? '',
      listenbrainzUsername: localStorage.getItem(KEYS.listenbrainzUsername) ?? '',
    };
  } catch {
    return { ...DEFAULT_SCROBBLER_CONFIG };
  }
}

export function writeScrobblerConfig(patch: Partial<ScrobblerConfig>): ScrobblerConfig {
  const next: ScrobblerConfig = { ...scrobblerConfigSignal.value, ...patch };
  scrobblerConfigSignal.value = next;

  try {
    localStorage.setItem(KEYS.lastfmEnabled, String(next.lastfmEnabled));
    setOrRemove(KEYS.lastfmApiKey, next.lastfmApiKey);
    setOrRemove(KEYS.lastfmSecret, next.lastfmSecret);
    setOrRemove(KEYS.lastfmSessionKey, next.lastfmSessionKey);
    setOrRemove(KEYS.lastfmUsername, next.lastfmUsername);
    localStorage.setItem(KEYS.listenbrainzEnabled, String(next.listenbrainzEnabled));
    setOrRemove(KEYS.listenbrainzToken, next.listenbrainzToken);
    setOrRemove(KEYS.listenbrainzUsername, next.listenbrainzUsername);
  } catch {
    // Ignore storage write errors
  }

  return next;
}

function setOrRemove(key: string, value: string): void {
  if (value) {
    localStorage.setItem(key, value);
  } else {
    localStorage.removeItem(key);
  }
}
