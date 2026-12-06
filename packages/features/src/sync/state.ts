import { isAllowedSyncServerUrl, isValidSyncRoomId, normalizeSyncServerUrl } from '@bym/platform';
import type {
  LocalSyncServerStatus,
  SyncConnectionStatus,
  SyncControlMode,
  SyncRoomRole,
} from '@bym/types';
import { signal } from '@preact/signals';

/** Exact legacy storage keys preserved 1-to-1 for seamless migration */
export const SYNC_ROOM_STORAGE_KEY = 'currentRoomId';
export const SYNC_SERVER_STORAGE_KEY = 'serverUrl';
export const DEFAULT_SYNC_SERVER_URL = 'http://localhost:3000';

export const syncStatusSignal = signal<SyncConnectionStatus>('disconnected');
export const syncRoomIdSignal = signal<string | null>(null);
export const syncServerUrlSignal = signal<string>(DEFAULT_SYNC_SERVER_URL);
export const syncErrorSignal = signal<string | null>(null);
export const syncRoleSignal = signal<SyncRoomRole | null>(null);
export const syncControlModeSignal = signal<SyncControlMode>('all');
export const syncMemberCountSignal = signal<number>(1);
export const syncPopoverAnchorSignal = signal<HTMLElement | null>(null);
export const localServerStatusSignal = signal<LocalSyncServerStatus>({ status: 'stopped' });

const ROOM_ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789';

/**
 * Generates a random room ID matching legacy format (`sync-xxxxxx`).
 */
export function generateRoomId(): string {
  const bytes = new Uint8Array(6);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  let suffix = '';
  for (let i = 0; i < bytes.length; i++) {
    const idx = (bytes[i] ?? 0) % ROOM_ALPHABET.length;
    suffix += ROOM_ALPHABET.charAt(idx);
  }
  return `sync-${suffix}`;
}

/**
 * Builds a shareable invite link for the active sync room.
 * - For HTTPS / tunnel servers (`https://...`), returns `<server>/join?room=<id>` so both
 *   Electron Desktop (via `127.0.0.1:19090`) and Web Extension users can join in one click.
 * - For localhost servers, returns the web link `https://music.yandex.ru/?sync_code=<id>`.
 */
export function buildShareLink(roomId: string, serverUrl: string): string {
  const trimmedRoom = roomId.trim();
  if (!isValidSyncRoomId(trimmedRoom)) {
    return 'https://music.yandex.ru/';
  }

  try {
    const normalized = normalizeSyncServerUrl(serverUrl);
    const parsed = new URL(normalized);
    if (parsed.protocol === 'https:') {
      return `${normalized}/join?room=${encodeURIComponent(trimmedRoom)}`;
    }
  } catch {
    // Fall back to web invite URL
  }

  return `https://music.yandex.ru/?sync_code=${encodeURIComponent(trimmedRoom)}`;
}

/**
 * Reads `?sync_code=...` (and optional `?sync_server=...`) from the current URL
 * and removes them via `history.replaceState` without triggering a reload.
 */
export function consumeUrlSyncParams(): { roomId: string; serverUrl?: string } | null {
  try {
    const url = new URL(window.location.href);
    const rawRoom = (url.searchParams.get('sync_code') ?? '').trim();
    if (!rawRoom || !isValidSyncRoomId(rawRoom)) return null;

    const rawServer = (url.searchParams.get('sync_server') ?? '').trim();
    let validServer: string | undefined;
    if (rawServer && isAllowedSyncServerUrl(rawServer)) {
      validServer = normalizeSyncServerUrl(rawServer);
    }

    url.searchParams.delete('sync_code');
    url.searchParams.delete('sync_server');
    window.history.replaceState({}, '', url.pathname + url.search + url.hash);

    return validServer ? { roomId: rawRoom, serverUrl: validServer } : { roomId: rawRoom };
  } catch {
    return null;
  }
}
