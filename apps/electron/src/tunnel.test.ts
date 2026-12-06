// @vitest-environment node
import type { SyncJoinRequestPayload } from '@bym/types';
import { afterEach, describe, expect, it } from 'vitest';
import { type LocalJoinApiHandle, startLocalJoinApiServer } from './local-api-server.ts';
import { extractTryCloudflareUrl } from './tunnel.ts';

describe('Electron tunnel & local join API', () => {
  let apiHandle: LocalJoinApiHandle | null = null;

  afterEach(async () => {
    if (apiHandle) {
      await apiHandle.close();
      apiHandle = null;
    }
  });

  it('extracts public trycloudflare.com URL from cloudflared stderr logs', () => {
    const sampleLog = `
2026-12-06T16:00:00Z INF +--------------------------------------------------------------------------------------------+
2026-12-06T16:00:00Z INF |  Your quick Tunnel has been created! Visit it at (it may take some time to be reachable):  |
2026-12-06T16:00:00Z INF |  https://warm-forest-42.trycloudflare.com                                                |
2026-12-06T16:00:00Z INF +--------------------------------------------------------------------------------------------+
    `;
    expect(extractTryCloudflareUrl(sampleLog)).toBe('https://warm-forest-42.trycloudflare.com');
    expect(extractTryCloudflareUrl('No tunnel URL yet')).toBeNull();
  });

  it('validates deep-link /join requests on 127.0.0.1 and enforces strict CORS/methods', async () => {
    const received: SyncJoinRequestPayload[] = [];
    apiHandle = await startLocalJoinApiServer({
      port: 0,
      onJoin: (payload) => received.push(payload),
    });
    expect(apiHandle).not.toBeNull();
    if (!apiHandle) throw new Error('Expected local join API handle');
    const baseUrl = `http://127.0.0.1:${apiHandle.port}`;

    // Valid join request from allowed tunnel origin
    const okRes = await fetch(
      `${baseUrl}/join?room=sync-abc123&server=${encodeURIComponent('https://warm-forest-42.trycloudflare.com')}`,
      { headers: { Origin: 'https://warm-forest-42.trycloudflare.com' } },
    );
    expect(okRes.status).toBe(200);
    expect(okRes.headers.get('access-control-allow-origin')).toBe(
      'https://warm-forest-42.trycloudflare.com',
    );
    expect(await okRes.json()).toMatchObject({ success: true });
    expect(received).toEqual([
      { room: 'sync-abc123', server: 'https://warm-forest-42.trycloudflare.com' },
    ]);

    // Disallowed origin gets no Access-Control-Allow-Origin header
    const badOriginRes = await fetch(
      `${baseUrl}/join?room=sync-abc123&server=${encodeURIComponent('http://localhost:3000')}`,
      { headers: { Origin: 'https://evil.example.com' } },
    );
    expect(badOriginRes.headers.get('access-control-allow-origin')).toBeNull();

    // Invalid room ID rejected with 400
    const badRoomRes = await fetch(`${baseUrl}/join?room=bad%20room!&server=http://localhost:3000`);
    expect(badRoomRes.status).toBe(400);

    // Invalid server URL rejected with 400
    const badServerRes = await fetch(`${baseUrl}/join?room=sync-abc123&server=javascript:alert(1)`);
    expect(badServerRes.status).toBe(400);

    // Non-GET method rejected with 405
    const postRes = await fetch(`${baseUrl}/join?room=sync-abc123&server=http://localhost:3000`, {
      method: 'POST',
    });
    expect(postRes.status).toBe(405);
  });
});
