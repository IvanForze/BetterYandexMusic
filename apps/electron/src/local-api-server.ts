import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { isValidSyncRoomId, normalizeSyncServerUrl } from '@bym/platform';
import type { SyncJoinRequestPayload } from '@bym/types';

export const DEFAULT_LOCAL_JOIN_API_PORT = 19090;

interface RateBucket {
  count: number;
  resetAt: number;
}

export interface LocalJoinApiOptions {
  port?: number;
  onJoin: (payload: SyncJoinRequestPayload) => void;
}

export interface LocalJoinApiHandle {
  readonly port: number;
  close(): Promise<void>;
}

function isAllowedLocalApiOrigin(origin: string | undefined): boolean {
  if (!origin) return false;
  try {
    const parsed = new URL(origin);
    const host = parsed.hostname.toLowerCase();
    if (
      (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
      (host === 'localhost' || host === '127.0.0.1' || host === '[::1]')
    ) {
      return true;
    }
    if (parsed.protocol === 'https:') {
      return (
        host === 'music.yandex.ru' ||
        host.endsWith('.music.yandex.ru') ||
        host.endsWith('.trycloudflare.com')
      );
    }
    return false;
  } catch {
    return false;
  }
}

function applyHeaders(res: http.ServerResponse, origin: string | undefined): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  if (origin && isAllowedLocalApiOrigin(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  }
}

/**
 * Loopback-only HTTP API (`127.0.0.1:19090`) that lets `/join` invite pages
 * hand off a room & sync server directly into the running Electron Desktop app.
 */
export async function startLocalJoinApiServer(
  options: LocalJoinApiOptions,
): Promise<LocalJoinApiHandle | null> {
  const port = options.port ?? DEFAULT_LOCAL_JOIN_API_PORT;
  const rateBuckets = new Map<string, RateBucket>();

  const server = http.createServer((req, res) => {
    const origin = req.headers.origin;
    applyHeaders(res, origin);

    const method = (req.method ?? 'GET').toUpperCase();
    if (method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }
    if (method !== 'GET') {
      res.writeHead(405, {
        'Content-Type': 'application/json; charset=utf-8',
        Allow: 'GET, OPTIONS',
      });
      res.end(JSON.stringify({ success: false, error: 'Method Not Allowed' }));
      return;
    }

    const remoteKey = req.socket.remoteAddress ?? 'local';
    const now = Date.now();
    const bucket = rateBuckets.get(remoteKey);
    if (!bucket || now >= bucket.resetAt) {
      rateBuckets.set(remoteKey, { count: 1, resetAt: now + 60_000 });
    } else if (bucket.count >= 30) {
      res.writeHead(429, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ success: false, error: 'Too Many Requests' }));
      return;
    } else {
      bucket.count++;
    }

    let parsedUrl: URL;
    try {
      parsedUrl = new URL(req.url ?? '/', 'http://127.0.0.1');
    } catch {
      res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ success: false, error: 'Invalid URL' }));
      return;
    }

    if (parsedUrl.pathname !== '/join') {
      res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ success: false, error: 'Not Found' }));
      return;
    }

    const room = (parsedUrl.searchParams.get('room') ?? '').trim();
    const rawServer = (parsedUrl.searchParams.get('server') ?? '').trim();

    if (!isValidSyncRoomId(room)) {
      res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ success: false, error: 'Invalid room ID' }));
      return;
    }

    let normalizedServer: string;
    try {
      normalizedServer = normalizeSyncServerUrl(rawServer);
    } catch {
      res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ success: false, error: 'Invalid sync server URL' }));
      return;
    }

    try {
      options.onJoin({ room, server: normalizedServer });
    } catch {
      // Listener error should not crash the HTTP response
    }

    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ success: true, message: 'Join command delivered' }));
  });

  return new Promise<LocalJoinApiHandle | null>((resolve) => {
    server.once('error', (err: NodeJS.ErrnoException) => {
      if (err.code !== 'EADDRINUSE') {
        console.warn('[BYM Preload] Local join API server error:', err.message);
      }
      resolve(null);
    });

    server.once('listening', () => {
      const addr = server.address() as AddressInfo | null;
      resolve({
        port: addr?.port ?? port,
        close: () =>
          new Promise<void>((done) => {
            rateBuckets.clear();
            server.close(() => done());
          }),
      });
    });

    server.listen(port, '127.0.0.1');
  });
}
