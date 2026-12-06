import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import type { PlayerSnapshot, SyncStatusPayload, TrackSnapshot } from '@bym/types';

export const DISCORD_CLIENT_ID = '1217562797999784007';

export interface DiscordActivity {
  details: string;
  state: string;
  type: 2;
  assets: {
    large_image: string;
    large_text: string;
    small_image?: string;
    small_text?: string;
  };
  timestamps?: {
    start: number;
    end: number;
  };
  buttons?: Array<{ label: string; url: string }>;
}

export interface DiscordPresenceContext {
  roomId?: string | null;
  serverUrl?: string | null;
  nowMs?: number;
}

function formatQualityInfo(track: TrackSnapshot): string {
  if (!track.codec) return '';
  const lower = track.codec.toLowerCase();
  const isLossless = lower === 'flac' || lower === 'flac-mp4' || track.quality === 'lossless';

  let codecStr: string;
  if (isLossless) codecStr = 'FLAC';
  else if (lower.includes('aac')) codecStr = 'AAC';
  else if (lower.includes('mp3')) codecStr = 'MP3';
  else codecStr = track.codec.toUpperCase();

  let bitrateStr = '';
  if (track.bitrate > 0) {
    bitrateStr = ` (${track.bitrate} kbps)`;
  } else if (track.quality === 'lossless') {
    bitrateStr = ' (Lossless)';
  } else if (track.quality === 'hq') {
    bitrateStr = ' (HQ)';
  }

  return `${codecStr}${bitrateStr}`;
}

export function buildDiscordActivity(
  snapshot: PlayerSnapshot,
  context: DiscordPresenceContext = {},
): DiscordActivity | null {
  const track = snapshot.track;
  if (!snapshot.ready || !track) return null;

  const now = context.nowMs ?? Date.now();
  const isPause = !snapshot.isPlaying;
  const qualityInfo = formatQualityInfo(track);

  let stateText = qualityInfo ? `от ${track.artist} • ${qualityInfo}` : `от ${track.artist}`;
  if (isPause) {
    stateText = `[Пауза] ${stateText}`;
  }

  let largeTooltip = 'Яндекс Музыка';
  if (track.album) {
    largeTooltip = `Альбом: ${track.album}`;
  } else if (qualityInfo) {
    largeTooltip = `Качество: ${qualityInfo}`;
  }

  const activity: DiscordActivity = {
    details: track.title,
    state: stateText,
    type: 2,
    assets: {
      large_image: track.coverUrl,
      large_text: largeTooltip,
    },
  };

  if (context.roomId) {
    activity.assets.small_image = 'https://img.icons8.com/fluency/48/synchronize.png';
    activity.assets.small_text = `В синхронизации: ${context.roomId}`;
  }

  if (!isPause && track.durationMs > 0) {
    const startMs = now - Math.round(snapshot.positionSec * 1000);
    activity.timestamps = {
      start: Math.floor(startMs / 1000),
      end: Math.floor((startMs + track.durationMs) / 1000),
    };
  }

  let serverUrl = (context.serverUrl || 'http://localhost:3000').trim().replace(/\/+$/, '');
  if (!/^https?:\/\//i.test(serverUrl)) {
    serverUrl = `http://${serverUrl}`;
  }
  const baseDomain = `${serverUrl}/`;

  if (context.roomId) {
    activity.buttons = [
      {
        label: 'Слушать вместе',
        url: `${baseDomain}join?room=${encodeURIComponent(context.roomId)}&server=${encodeURIComponent(serverUrl)}`,
      },
    ];
  }

  return activity;
}

function findDiscordIpcPath(platform: NodeJS.Platform = process.platform): string | null {
  if (platform === 'win32') {
    return '\\\\.\\pipe\\discord-ipc-0';
  }
  const prefixes = [
    process.env.XDG_RUNTIME_DIR,
    process.env.TMPDIR,
    process.env.TMP,
    process.env.TEMP,
    '/tmp',
  ];
  for (const prefix of prefixes) {
    if (!prefix) continue;
    for (let i = 0; i < 10; i++) {
      const candidate = path.join(prefix, `discord-ipc-${i}`);
      if (fs.existsSync(candidate)) {
        return candidate;
      }
    }
  }
  return null;
}

class DiscordIpcClient {
  private socket: net.Socket | null = null;
  private isReady = false;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private pendingActivity: DiscordActivity | null = null;
  private enabled = true;

  constructor(private readonly clientId: string) {}

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) {
      this.clearActivity();
      this.destroy();
    } else if (!this.socket) {
      this.connect();
    }
  }

  connect(): void {
    if (!this.enabled) return;
    if (this.socket) {
      try {
        this.socket.destroy();
      } catch {
        // Ignore
      }
      this.socket = null;
    }
    this.isReady = false;

    const ipcPath = findDiscordIpcPath();
    if (!ipcPath) {
      this.scheduleReconnect();
      return;
    }

    const socket = net.createConnection(ipcPath);
    this.socket = socket;

    socket.on('connect', () => {
      this.sendFrame(0, { v: 1, client_id: this.clientId });
    });

    socket.on('data', (chunk: Buffer) => {
      this.handleFrame(chunk);
    });

    socket.on('error', () => {
      // Discord may not be running; reconnect loop handles retry quietly
    });

    socket.on('close', () => {
      this.isReady = false;
      if (this.socket === socket) {
        this.socket = null;
      }
      if (this.enabled) {
        this.scheduleReconnect();
      }
    });
  }

  setActivity(activity: DiscordActivity): void {
    this.pendingActivity = activity;
    if (!this.isReady) return;

    this.sendFrame(1, {
      cmd: 'SET_ACTIVITY',
      args: { pid: process.pid, activity },
      nonce: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
    });
  }

  clearActivity(): void {
    this.pendingActivity = null;
    if (!this.isReady) return;

    this.sendFrame(1, {
      cmd: 'SET_ACTIVITY',
      args: { pid: process.pid, activity: null },
      nonce: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
    });
  }

  destroy(): void {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.socket) {
      try {
        this.socket.destroy();
      } catch {
        // Ignore
      }
      this.socket = null;
    }
    this.isReady = false;
  }

  private scheduleReconnect(): void {
    if (this.reconnectTimer || !this.enabled) return;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (this.enabled) {
        this.connect();
      }
    }, 15_000);
  }

  private sendFrame(op: number, payload: unknown): void {
    if (!this.socket || this.socket.destroyed) return;
    const body = JSON.stringify(payload);
    const header = Buffer.alloc(8);
    header.writeInt32LE(op, 0);
    header.writeInt32LE(Buffer.byteLength(body, 'utf8'), 4);
    try {
      this.socket.write(header);
      this.socket.write(body, 'utf8');
    } catch {
      // Ignore write error; close handler schedules reconnect
    }
  }

  private handleFrame(data: Buffer): void {
    try {
      if (data.length < 8) return;
      const op = data.readInt32LE(0);
      const len = data.readInt32LE(4);
      if (data.length < 8 + len) return;
      const parsed = JSON.parse(data.toString('utf8', 8, 8 + len)) as { evt?: string };

      if (op === 1 && parsed.evt === 'READY') {
        this.isReady = true;
        if (this.pendingActivity) {
          this.setActivity(this.pendingActivity);
        }
      }
    } catch {
      // Ignore malformed IPC frame
    }
  }
}

function isLoopbackServerUrl(rawUrl: string | null): boolean {
  if (!rawUrl) return true;
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.toLowerCase();
    return host === 'localhost' || host === '127.0.0.1' || host === '[::1]';
  } catch {
    return true;
  }
}

export function resolveDiscordShareServerUrl(
  syncServerUrl: string | null,
  publicTunnelUrl: string | null,
): string {
  if (publicTunnelUrl && isLoopbackServerUrl(syncServerUrl)) {
    return publicTunnelUrl;
  }
  return syncServerUrl || publicTunnelUrl || 'http://localhost:3000';
}

/**
 * Throttled Discord Rich Presence controller driven by `PLAYER_STATE_CHANGED` snapshots
 * and live Socket.IO sync room status (`onSyncStatus` / `setPublicTunnelUrl`).
 * Avoids redundant SET_ACTIVITY frames unless track, pause state, room, quality, or seek changes.
 */
export class DiscordRpcController {
  private readonly client = new DiscordIpcClient(DISCORD_CLIENT_ID);
  private enabled = true;
  private lastSnapshot: PlayerSnapshot | null = null;
  private lastTrackId: string | null = null;
  private lastIsPlaying = false;
  private lastPositionSec = 0;
  private lastTimestampMs = 0;
  private lastQuality = '';
  private lastCodec = '';
  private roomId: string | null = null;
  private syncServerUrl: string | null = null;
  private publicTunnelUrl: string | null = null;
  private lastRoomId: string | null = null;
  private lastEffectiveServerUrl: string | null = null;
  private hasActivity = false;

  start(initiallyEnabled = true): void {
    this.enabled = initiallyEnabled;
    this.client.setEnabled(initiallyEnabled);
  }

  setEnabled(enabled: boolean): void {
    if (this.enabled === enabled) return;
    this.enabled = enabled;
    this.hasActivity = false;
    this.client.setEnabled(enabled);
    if (enabled && this.lastSnapshot) {
      this.onPlayerState(this.lastSnapshot);
    }
  }

  onSyncStatus(status: SyncStatusPayload): void {
    const nextRoomId = status.status === 'connected' && status.roomId ? status.roomId : null;
    const nextServerUrl = status.serverUrl ?? this.syncServerUrl;

    if (nextRoomId === this.roomId && nextServerUrl === this.syncServerUrl) {
      return;
    }

    this.roomId = nextRoomId;
    this.syncServerUrl = nextServerUrl;

    if (this.enabled && this.lastSnapshot) {
      this.onPlayerState(this.lastSnapshot);
    }
  }

  setPublicTunnelUrl(url: string | null): void {
    if (this.publicTunnelUrl === url) return;
    this.publicTunnelUrl = url;

    if (this.enabled && this.lastSnapshot && this.roomId) {
      this.onPlayerState(this.lastSnapshot);
    }
  }

  onPlayerState(snapshot: PlayerSnapshot): void {
    this.lastSnapshot = snapshot;
    if (!this.enabled) return;

    const now = Date.now();
    const track = snapshot.track;
    const trackId = track?.id ?? null;
    const quality = track?.quality ?? '';
    const codec = track?.codec ?? '';
    const effectiveServerUrl = resolveDiscordShareServerUrl(
      this.syncServerUrl,
      this.publicTunnelUrl,
    );

    const trackChanged = trackId !== this.lastTrackId;
    const playChanged = snapshot.isPlaying !== this.lastIsPlaying;
    const qualityChanged = quality !== this.lastQuality || codec !== this.lastCodec;
    const roomChanged =
      this.roomId !== this.lastRoomId || effectiveServerUrl !== this.lastEffectiveServerUrl;

    let seeked = false;
    if (!trackChanged && snapshot.isPlaying) {
      const elapsedSec = (now - this.lastTimestampMs) / 1000;
      const expectedSec = this.lastPositionSec + elapsedSec;
      if (Math.abs(snapshot.positionSec - expectedSec) > 2.5) {
        seeked = true;
      }
    }

    if (
      !trackChanged &&
      !playChanged &&
      !qualityChanged &&
      !roomChanged &&
      !seeked &&
      this.hasActivity
    ) {
      return;
    }

    this.lastTrackId = trackId;
    this.lastIsPlaying = snapshot.isPlaying;
    this.lastPositionSec = snapshot.positionSec;
    this.lastTimestampMs = now;
    this.lastQuality = quality;
    this.lastCodec = codec;
    this.lastRoomId = this.roomId;
    this.lastEffectiveServerUrl = effectiveServerUrl;

    const activity = buildDiscordActivity(snapshot, {
      roomId: this.roomId,
      serverUrl: effectiveServerUrl,
      nowMs: now,
    });
    if (!activity) {
      this.hasActivity = false;
      this.client.clearActivity();
      return;
    }

    this.hasActivity = true;
    this.client.setActivity(activity);
  }

  dispose(): void {
    this.client.destroy();
  }
}
