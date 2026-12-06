// @vitest-environment node
import { SyncSocketClient } from '@bym/platform';
import type { SyncPlayerState, SyncRoomMeta } from '@bym/types';
import { afterEach, describe, expect, it } from 'vitest';
import {
  type SyncServerHandle,
  createSyncServer,
  isAllowedCorsOrigin,
  isValidRoomId,
  sanitizeSyncState,
} from './index.ts';

describe('@bym/sync-server', () => {
  let server: SyncServerHandle | null = null;
  const clients: SyncSocketClient[] = [];

  afterEach(async () => {
    for (const client of clients) {
      client.dispose();
    }
    clients.length = 0;
    if (server) {
      await server.close();
      server = null;
    }
  });

  it('validates room IDs, states, and CORS origins strictly', () => {
    expect(isValidRoomId('sync-abc123')).toBe(true);
    expect(isValidRoomId('bad room!')).toBe(false);

    expect(sanitizeSyncState({ trackId: '123', isPause: false, time: 42 })).toEqual({
      trackId: '123',
      isPause: false,
      time: 42,
    });
    expect(sanitizeSyncState({ trackId: '', isPause: false, time: 10 })).toBeNull();
    expect(sanitizeSyncState({ trackId: '123', isPause: false, time: -5 })).toBeNull();

    expect(isAllowedCorsOrigin('https://music.yandex.ru')).toBe(true);
    expect(isAllowedCorsOrigin('https://abc-123.trycloudflare.com')).toBe(true);
    expect(isAllowedCorsOrigin('http://localhost:3000')).toBe(true);
    expect(isAllowedCorsOrigin('chrome-extension://abcdefghijklmnop')).toBe(true);
    expect(isAllowedCorsOrigin('music-application://desktop')).toBe(true);
    expect(isAllowedCorsOrigin(undefined)).toBe(true);
    expect(isAllowedCorsOrigin('https://evil.example.com')).toBe(false);
  });

  it('serves /join with strict CSP nonce, /health JSON, and rejects disallowed HTTP methods', async () => {
    server = await createSyncServer({ host: '127.0.0.1', port: 0 });

    const joinRes = await fetch(`${server.localUrl}/join?room=sync-abc123`);
    expect(joinRes.status).toBe(200);
    expect(joinRes.headers.get('x-content-type-options')).toBe('nosniff');
    expect(joinRes.headers.get('x-frame-options')).toBe('DENY');
    const csp = joinRes.headers.get('content-security-policy') ?? '';
    expect(csp).toContain("script-src 'nonce-");
    expect(csp).not.toContain('unsafe-inline');
    const html = await joinRes.text();
    expect(html).toContain('BetterYandexMusic');

    const healthRes = await fetch(`${server.localUrl}/health`);
    expect(healthRes.status).toBe(200);
    expect(await healthRes.json()).toEqual({ ok: true, rooms: 0 });

    const postRes = await fetch(`${server.localUrl}/`, { method: 'POST' });
    expect(postRes.status).toBe(405);
  });

  it('broadcasts room playback state and syncs late-joining clients', async () => {
    const activeServer = await createSyncServer({ host: '127.0.0.1', port: 0 });
    server = activeServer;
    const roomId = 'sync-testroom';

    const hostConnected = new Promise<void>((resolve) => {
      const client = new SyncSocketClient({
        onStatusChange: (s) => {
          if (s.status === 'connected') resolve();
        },
        onSyncState: () => {},
      });
      clients.push(client);
      client.connect(activeServer.localUrl, roomId);
    });
    await hostConnected;

    const guestReceived: SyncPlayerState[] = [];
    const guestReady = new Promise<void>((resolve) => {
      const guest = new SyncSocketClient({
        onStatusChange: (s) => {
          if (s.status === 'connected') resolve();
        },
        onSyncState: (state) => {
          guestReceived.push(state);
        },
      });
      clients.push(guest);
      guest.connect(activeServer.localUrl, roomId);
    });
    await guestReady;

    const hostClient = clients[0];
    if (!hostClient) throw new Error('Expected host client');

    const receivedPromise = new Promise<SyncPlayerState>((resolve) => {
      const check = setInterval(() => {
        const first = guestReceived[0];
        if (first) {
          clearInterval(check);
          resolve(first);
        }
      }, 20);
    });

    const emitted = hostClient.emitState(roomId, {
      trackId: 'soundcloud:987654',
      isPause: true,
      time: 33.5,
      metadata: { title: 'Test Track', artist: 'Test Artist' },
    });
    expect(emitted).toBe(true);

    const state = await receivedPromise;
    expect(state.trackId).toBe('soundcloud:987654');
    expect(state.isPause).toBe(true);
    expect(state.time).toBe(33.5);
    expect(activeServer.getRoomCount()).toBe(1);

    // Late joiner immediately receives existing room state
    const lateState = await new Promise<SyncPlayerState>((resolve) => {
      const late = new SyncSocketClient({
        onStatusChange: () => {},
        onSyncState: (s) => resolve(s),
      });
      clients.push(late);
      late.connect(activeServer.localUrl, roomId);
    });
    expect(lateState.trackId).toBe('soundcloud:987654');
    expect(lateState.time).toBe(33.5);
    expect(lateState.rev).toBe(1);
  });

  it('deduplicates echo updates, enforces host-only DJ mode, and promotes new host on disconnect', async () => {
    const activeServer = await createSyncServer({ host: '127.0.0.1', port: 0 });
    server = activeServer;
    const roomId = 'sync-djroom';

    const hostMetas: SyncRoomMeta[] = [];
    const guestMetas: SyncRoomMeta[] = [];
    const hostStates: SyncPlayerState[] = [];
    const guestStates: SyncPlayerState[] = [];

    const hostClient = new SyncSocketClient({
      onStatusChange: () => {},
      onSyncState: (s) => hostStates.push(s),
      onRoomMeta: (m) => hostMetas.push(m),
    });
    clients.push(hostClient);
    await new Promise<void>((resolve) => {
      const check = setInterval(() => {
        if (hostMetas.length > 0) {
          clearInterval(check);
          resolve();
        }
      }, 15);
      hostClient.connect(activeServer.localUrl, roomId);
    });
    expect(hostMetas[0]).toEqual({
      roomId,
      role: 'host',
      controlMode: 'all',
      memberCount: 1,
    });

    const guestClient = new SyncSocketClient({
      onStatusChange: () => {},
      onSyncState: (s) => guestStates.push(s),
      onRoomMeta: (m) => guestMetas.push(m),
    });
    clients.push(guestClient);
    await new Promise<void>((resolve) => {
      const check = setInterval(() => {
        if (guestMetas.length > 0) {
          clearInterval(check);
          resolve();
        }
      }, 15);
      guestClient.connect(activeServer.localUrl, roomId);
    });
    expect(guestMetas[0]).toEqual({
      roomId,
      role: 'listener',
      controlMode: 'all',
      memberCount: 2,
    });

    // Host emits state -> guest receives rev 1
    hostClient.emitState(roomId, { trackId: '777', isPause: true, time: 20 });
    await new Promise<void>((resolve) => {
      const check = setInterval(() => {
        if (guestStates.length >= 1) {
          clearInterval(check);
          resolve();
        }
      }, 15);
    });
    expect(guestStates[0]?.rev).toBe(1);

    // Guest echoes nearly identical state (20.8s within ±2.5s) -> server drops duplicate echo!
    guestClient.emitState(roomId, { trackId: '777', isPause: true, time: 20.8 });
    await new Promise((r) => setTimeout(r, 80));
    expect(hostStates).toHaveLength(0);

    // Host enables host-only mode -> both clients receive updated roomMeta
    hostClient.setControlMode(roomId, 'host-only');
    await new Promise<void>((resolve) => {
      const check = setInterval(() => {
        if (guestMetas.some((m) => m.controlMode === 'host-only')) {
          clearInterval(check);
          resolve();
        }
      }, 15);
    });

    // Listener tries to change track in host-only mode -> ignored by server
    guestClient.emitState(roomId, { trackId: '999', isPause: false, time: 5 });
    await new Promise((r) => setTimeout(r, 80));
    expect(hostStates).toHaveLength(0);

    // Host disconnects -> guest is automatically promoted to host
    hostClient.disconnect();
    await new Promise<void>((resolve) => {
      const check = setInterval(() => {
        if (guestMetas.some((m) => m.role === 'host' && m.memberCount === 1)) {
          clearInterval(check);
          resolve();
        }
      }, 15);
    });
    expect(guestMetas.at(-1)).toEqual({
      roomId,
      role: 'host',
      controlMode: 'host-only',
      memberCount: 1,
    });
  });
});
