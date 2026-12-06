import crypto from 'node:crypto';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import type { SyncControlMode, SyncPlayerState, SyncRoomMeta, SyncTrackMetadata } from '@bym/types';
import { Server as SocketIOServer } from 'socket.io';
import { renderJoinPageHtml } from './join-page.ts';

export { renderJoinPageHtml } from './join-page.ts';
export {
  TRYCLOUDFLARE_URL_RE,
  extractTryCloudflareUrl,
  resolveTunnelCommand,
  type ResolvedTunnelCommand,
} from './tunnel-utils.ts';

export const ROOM_ID_RE = /^[a-zA-Z0-9_-]{1,64}$/;
const MAX_ROOMS = 5000;
const ROOM_IDLE_TTL_MS = 30 * 60 * 1000;
const CLEANUP_INTERVAL_MS = 5 * 60 * 1000;
const ECHO_DEDUP_TOLERANCE_SEC = 2.5;

interface RoomRecord {
  state: SyncPlayerState | null;
  updatedAt: number;
  rev: number;
  controlMode: SyncControlMode;
  hostSocketId: string | null;
  members: string[];
}

interface RateBucket {
  count: number;
  resetAt: number;
}

export interface SyncServerOptions {
  host?: string;
  port?: number;
  maxRooms?: number;
  allowedOrigins?: string[];
}

export interface SyncServerHandle {
  readonly host: string;
  readonly port: number;
  readonly localUrl: string;
  readonly httpServer: http.Server;
  readonly io: SocketIOServer;
  getRoomCount(): number;
  close(): Promise<void>;
}

export function isValidRoomId(roomId: unknown): roomId is string {
  return typeof roomId === 'string' && ROOM_ID_RE.test(roomId);
}

function sanitizeMetadata(raw: unknown): SyncTrackMetadata | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const obj = raw as Record<string, unknown>;
  const metadata: SyncTrackMetadata = {};
  if (typeof obj.title === 'string') metadata.title = obj.title.slice(0, 256);
  if (typeof obj.artist === 'string') metadata.artist = obj.artist.slice(0, 256);
  if (typeof obj.cover === 'string' && /^https?:\/\//i.test(obj.cover)) {
    metadata.cover = obj.cover.slice(0, 512);
  }
  return Object.keys(metadata).length > 0 ? metadata : undefined;
}

export function sanitizeSyncState(raw: unknown): SyncPlayerState | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;

  if (typeof obj.trackId !== 'string') return null;
  const trackId = obj.trackId.trim();
  if (trackId.length === 0 || trackId.length > 128) return null;

  if (typeof obj.isPause !== 'boolean') return null;

  const time = Number(obj.time);
  if (!Number.isFinite(time) || time < 0 || time > 86_400) return null;

  let albumId: string | number | null | undefined;
  if (typeof obj.albumId === 'string' && obj.albumId.length <= 64) {
    albumId = obj.albumId;
  } else if (typeof obj.albumId === 'number' && Number.isFinite(obj.albumId)) {
    albumId = obj.albumId;
  } else if (obj.albumId === null) {
    albumId = null;
  }

  const metadata = sanitizeMetadata(obj.metadata);

  return {
    trackId,
    ...(albumId !== undefined ? { albumId } : {}),
    isPause: obj.isPause,
    time,
    ...(metadata ? { metadata } : {}),
  };
}

/**
 * Strict CORS origin validator for Socket.IO connections.
 * Allows Yandex Music web origins, Chrome extensions, localhost, Cloudflare quick tunnels,
 * and Electron/Node clients (which send no `Origin` header or `null`).
 */
export function isAllowedCorsOrigin(
  origin: string | undefined,
  extraAllowedOrigins?: readonly string[],
): boolean {
  if (!origin || origin === 'null') return true;
  if (extraAllowedOrigins?.includes(origin)) return true;

  if (
    origin.startsWith('chrome-extension://') ||
    origin.startsWith('moz-extension://') ||
    origin.startsWith('music-application://')
  ) {
    return true;
  }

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
      if (host === 'music.yandex.ru' || host.endsWith('.music.yandex.ru')) return true;
      if (host === 'music.yandex.net' || host.endsWith('.music.yandex.net')) return true;
      if (host.endsWith('.trycloudflare.com')) return true;
    }

    return false;
  } catch {
    return false;
  }
}

function checkRateLimit(
  buckets: Map<string, RateBucket>,
  key: string,
  limit: number,
  windowMs: number,
): boolean {
  const now = Date.now();
  const bucket = buckets.get(key);
  if (!bucket || now >= bucket.resetAt) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (bucket.count >= limit) {
    return false;
  }
  bucket.count++;
  return true;
}

function applySecurityHeaders(res: http.ServerResponse, csp?: string): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Referrer-Policy', 'no-referrer');
  if (csp) {
    res.setHeader('Content-Security-Policy', csp);
  }
}

function isEchoDuplicate(record: RoomRecord, incoming: SyncPlayerState, now: number): boolean {
  const current = record.state;
  if (!current) return false;
  if (incoming.trackId !== current.trackId) return false;
  if (incoming.isPause !== current.isPause) return false;

  const elapsedSec = current.isPause ? 0 : Math.max(0, (now - record.updatedAt) / 1000);
  const expectedTime = current.time + elapsedSec;
  return Math.abs(incoming.time - expectedTime) <= ECHO_DEDUP_TOLERANCE_SEC;
}

/**
 * Starts an HTTP + Socket.IO BetterYandexMusic Sync Server.
 * Wire-compatible with legacy `server.js` (`joinRoom`, `updateState`, `syncState`, `/join`),
 * enhanced with monotonic `rev` echo deduplication and optional `host-only` DJ control mode.
 */
export async function createSyncServer(options: SyncServerOptions = {}): Promise<SyncServerHandle> {
  const host = options.host ?? '127.0.0.1';
  const requestedPort = options.port ?? 19091;
  const maxRooms = options.maxRooms ?? MAX_ROOMS;

  const rooms = new Map<string, RoomRecord>();
  const httpRateBuckets = new Map<string, RateBucket>();

  const httpServer = http.createServer((req, res) => {
    const rawUrl = req.url ?? '/';

    // Socket.IO attaches its own request handler for `/socket.io/`
    if (rawUrl.startsWith('/socket.io/')) {
      return;
    }

    const method = (req.method ?? 'GET').toUpperCase();
    if (method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS') {
      applySecurityHeaders(res);
      res.writeHead(405, {
        'Content-Type': 'text/plain; charset=utf-8',
        Allow: 'GET, HEAD, OPTIONS',
      });
      res.end('Method Not Allowed');
      return;
    }

    const remoteKey = req.socket.remoteAddress ?? 'local';
    if (!checkRateLimit(httpRateBuckets, remoteKey, 120, 60_000)) {
      applySecurityHeaders(res);
      res.writeHead(429, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Too Many Requests');
      return;
    }

    if (method === 'OPTIONS') {
      applySecurityHeaders(res);
      res.writeHead(204);
      res.end();
      return;
    }

    const pathname = rawUrl.split('?')[0] ?? '/';

    if (pathname === '/join') {
      const nonce = crypto.randomBytes(16).toString('base64');
      const csp = [
        "default-src 'none'",
        `style-src 'nonce-${nonce}'`,
        `script-src 'nonce-${nonce}'`,
        'connect-src http://127.0.0.1:19090',
        "frame-ancestors 'none'",
        "base-uri 'none'",
        "form-action 'none'",
      ].join('; ');
      applySecurityHeaders(res, csp);
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(method === 'HEAD' ? undefined : renderJoinPageHtml(nonce));
      return;
    }

    if (pathname === '/health') {
      applySecurityHeaders(res);
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(method === 'HEAD' ? undefined : JSON.stringify({ ok: true, rooms: rooms.size }));
      return;
    }

    if (pathname === '/') {
      applySecurityHeaders(res);
      res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end(method === 'HEAD' ? undefined : 'BetterYandexMusic Sync Server is running');
      return;
    }

    applySecurityHeaders(res);
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not Found');
  });

  const io = new SocketIOServer(httpServer, {
    cors: {
      origin(origin, callback) {
        if (isAllowedCorsOrigin(origin, options.allowedOrigins)) {
          callback(null, true);
        } else {
          callback(new Error('Origin not allowed'));
        }
      },
      methods: ['GET', 'POST'],
    },
    maxHttpBufferSize: 16 * 1024,
  });

  const getOrCreateRoom = (roomId: string): RoomRecord => {
    let record = rooms.get(roomId);
    if (!record) {
      if (rooms.size >= maxRooms) {
        const oldestKey = rooms.keys().next().value;
        if (oldestKey !== undefined) {
          rooms.delete(oldestKey);
        }
      }
      record = {
        state: null,
        updatedAt: Date.now(),
        rev: 0,
        controlMode: 'all',
        hostSocketId: null,
        members: [],
      };
      rooms.set(roomId, record);
    }
    return record;
  };

  const broadcastRoomMeta = (roomId: string): void => {
    const record = rooms.get(roomId);
    if (!record) return;
    const memberCount = record.members.length;
    for (const memberId of record.members) {
      const memberSocket = io.sockets.sockets.get(memberId);
      if (!memberSocket) continue;
      const meta: SyncRoomMeta = {
        roomId,
        role: memberId === record.hostSocketId ? 'host' : 'listener',
        controlMode: record.controlMode,
        memberCount,
      };
      memberSocket.emit('roomMeta', meta);
    }
  };

  const removeMemberFromRoom = (roomId: string, socketId: string): void => {
    const record = rooms.get(roomId);
    if (!record) return;
    const idx = record.members.indexOf(socketId);
    if (idx !== -1) {
      record.members.splice(idx, 1);
    }
    if (record.hostSocketId === socketId) {
      record.hostSocketId = record.members[0] ?? null;
    }
    if (record.members.length > 0) {
      broadcastRoomMeta(roomId);
    } else {
      record.updatedAt = Date.now();
    }
  };

  io.on('connection', (socket) => {
    const socketBuckets = new Map<string, RateBucket>();
    let activeRoom: string | null = null;

    socket.on('joinRoom', (rawRoomId: unknown) => {
      if (!checkRateLimit(socketBuckets, 'join', 30, 60_000)) return;
      if (!isValidRoomId(rawRoomId)) return;

      if (activeRoom && activeRoom !== rawRoomId) {
        void socket.leave(activeRoom);
        removeMemberFromRoom(activeRoom, socket.id);
      }

      activeRoom = rawRoomId;
      void socket.join(rawRoomId);

      const record = getOrCreateRoom(rawRoomId);
      if (!record.members.includes(socket.id)) {
        record.members.push(socket.id);
      }
      if (!record.hostSocketId || !record.members.includes(record.hostSocketId)) {
        record.hostSocketId = record.members[0] ?? socket.id;
      }

      broadcastRoomMeta(rawRoomId);

      if (record.state) {
        const elapsedSec = record.state.isPause
          ? 0
          : Math.max(0, (Date.now() - record.updatedAt) / 1000);
        const adjustedState: SyncPlayerState = {
          ...record.state,
          time: record.state.time + elapsedSec,
          rev: record.rev,
        };
        socket.emit('syncState', adjustedState);
      }
    });

    socket.on('setControlMode', (payload: unknown) => {
      if (!checkRateLimit(socketBuckets, 'mode', 20, 60_000)) return;
      if (!payload || typeof payload !== 'object') return;
      const { roomId, mode } = payload as { roomId?: unknown; mode?: unknown };
      if (!isValidRoomId(roomId)) return;
      if (mode !== 'all' && mode !== 'host-only') return;

      const record = rooms.get(roomId);
      if (!record || record.hostSocketId !== socket.id) return;

      if (record.controlMode !== mode) {
        record.controlMode = mode;
        broadcastRoomMeta(roomId);
      }
    });

    socket.on('updateState', (payload: unknown) => {
      if (!checkRateLimit(socketBuckets, 'update', 40, 1_000)) return;
      if (!payload || typeof payload !== 'object') return;
      const { roomId, state } = payload as { roomId?: unknown; state?: unknown };

      if (!isValidRoomId(roomId)) return;
      // Ensure client can only broadcast to the room it joined
      if (activeRoom !== roomId && !socket.rooms.has(roomId)) return;

      const sanitized = sanitizeSyncState(state);
      if (!sanitized) return;

      const record = getOrCreateRoom(roomId);

      // In host-only mode, ignore playback changes from non-host listeners
      if (record.controlMode === 'host-only' && record.hostSocketId !== socket.id) {
        return;
      }

      const now = Date.now();
      // Drop redundant echo updates that already match the room's expected state
      if (isEchoDuplicate(record, sanitized, now)) {
        return;
      }

      record.rev += 1;
      const stampedState: SyncPlayerState = {
        ...sanitized,
        rev: record.rev,
      };
      record.state = stampedState;
      record.updatedAt = now;
      socket.to(roomId).emit('syncState', stampedState);
    });

    socket.on('disconnect', () => {
      if (activeRoom) {
        removeMemberFromRoom(activeRoom, socket.id);
        activeRoom = null;
      }
      socketBuckets.clear();
    });
  });

  const cleanupTimer = setInterval(() => {
    const now = Date.now();
    for (const [roomId, record] of rooms) {
      const isEmpty = record.members.length === 0;
      if (isEmpty && now - record.updatedAt > ROOM_IDLE_TTL_MS) {
        rooms.delete(roomId);
      }
    }
    for (const [key, bucket] of httpRateBuckets) {
      if (now >= bucket.resetAt) {
        httpRateBuckets.delete(key);
      }
    }
  }, CLEANUP_INTERVAL_MS);
  cleanupTimer.unref?.();

  await new Promise<void>((resolve, reject) => {
    const onError = (err: Error) => {
      httpServer.off('listening', onListening);
      reject(err);
    };
    const onListening = () => {
      httpServer.off('error', onError);
      resolve();
    };
    httpServer.once('error', onError);
    httpServer.once('listening', onListening);
    httpServer.listen(requestedPort, host);
  });

  const addr = httpServer.address() as AddressInfo | null;
  const boundPort = addr?.port ?? requestedPort;

  return {
    host,
    port: boundPort,
    localUrl: `http://${host}:${boundPort}`,
    httpServer,
    io,
    getRoomCount: () => rooms.size,
    async close() {
      clearInterval(cleanupTimer);
      rooms.clear();
      httpRateBuckets.clear();
      await new Promise<void>((resolve) => {
        io.close(() => {
          resolve();
        });
      });
    },
  };
}
