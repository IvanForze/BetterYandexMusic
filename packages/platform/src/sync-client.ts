import type {
  SyncConnectionStatus,
  SyncControlMode,
  SyncPlayerState,
  SyncRoomMeta,
  SyncRoomRole,
  SyncStatusPayload,
} from '@bym/types';
import { type Socket, io } from 'socket.io-client';
import { isValidSyncRoomId, normalizeSyncServerUrl } from './security.ts';

export interface SyncSocketClientCallbacks {
  onStatusChange: (status: SyncStatusPayload) => void;
  onSyncState: (state: SyncPlayerState) => void;
  onRoomMeta?: (meta: SyncRoomMeta) => void;
}

function isValidIncomingSyncState(raw: unknown): raw is SyncPlayerState {
  if (!raw || typeof raw !== 'object') return false;
  const candidate = raw as Record<string, unknown>;
  if (typeof candidate.trackId !== 'string' || candidate.trackId.length === 0) return false;
  if (candidate.trackId.length > 128) return false;
  if (typeof candidate.isPause !== 'boolean') return false;
  if (
    typeof candidate.time !== 'number' ||
    !Number.isFinite(candidate.time) ||
    candidate.time < 0
  ) {
    return false;
  }
  return true;
}

function isValidIncomingRoomMeta(raw: unknown): raw is SyncRoomMeta {
  if (!raw || typeof raw !== 'object') return false;
  const obj = raw as Record<string, unknown>;
  if (typeof obj.roomId !== 'string' || !isValidSyncRoomId(obj.roomId)) return false;
  if (obj.role !== 'host' && obj.role !== 'listener') return false;
  if (obj.controlMode !== 'all' && obj.controlMode !== 'host-only') return false;
  if (typeof obj.memberCount !== 'number' || !Number.isFinite(obj.memberCount)) return false;
  return true;
}

/**
 * Host-layer Socket.IO client used by BOTH:
 * - Extension ISOLATED content script (bypasses `music.yandex.ru` page CSP)
 * - Electron Preload (runs in Node context with zero CORS/CSP issues)
 *
 * Wire-compatible with BetterYandexMusic sync servers (`joinRoom`, `updateState`, `syncState`,
 * plus optional `setControlMode` / `roomMeta` for host-only DJ mode).
 */
export class SyncSocketClient {
  private readonly callbacks: SyncSocketClientCallbacks;
  private socket: Socket | null = null;
  private status: SyncConnectionStatus = 'disconnected';
  private roomId: string | null = null;
  private serverUrl: string | null = null;
  private role: SyncRoomRole | undefined;
  private controlMode: SyncControlMode | undefined;
  private memberCount: number | undefined;
  private lastError: string | undefined;

  constructor(callbacks: SyncSocketClientCallbacks) {
    this.callbacks = callbacks;
  }

  getStatus(): SyncStatusPayload {
    return {
      status: this.status,
      roomId: this.roomId,
      serverUrl: this.serverUrl,
      ...(this.role ? { role: this.role } : {}),
      ...(this.controlMode ? { controlMode: this.controlMode } : {}),
      ...(this.memberCount !== undefined ? { memberCount: this.memberCount } : {}),
      ...(this.lastError ? { error: this.lastError } : {}),
    };
  }

  private updateStatus(status: SyncConnectionStatus, error?: string): SyncStatusPayload {
    this.status = status;
    this.lastError = error;
    const payload = this.getStatus();
    this.callbacks.onStatusChange(payload);
    return payload;
  }

  private detachSocket(): void {
    const prev = this.socket;
    this.socket = null;
    if (prev) {
      prev.removeAllListeners();
      prev.disconnect();
    }
  }

  connect(rawServerUrl: string, rawRoomId: string, connectOverrideUrl?: string): SyncStatusPayload {
    const trimmedRoom = rawRoomId.trim();
    if (!isValidSyncRoomId(trimmedRoom)) {
      throw new Error('Некорректный ID комнаты (допустимы латиница, цифры, - и _)');
    }
    const normalizedUrl = normalizeSyncServerUrl(rawServerUrl);
    const dialUrl = connectOverrideUrl ? normalizeSyncServerUrl(connectOverrideUrl) : normalizedUrl;

    this.detachSocket();
    this.roomId = trimmedRoom;
    this.serverUrl = normalizedUrl;
    this.role = undefined;
    this.controlMode = undefined;
    this.memberCount = undefined;

    const initial = this.updateStatus('connecting');

    const socket = io(dialUrl, {
      transports: ['polling', 'websocket'],
      reconnection: true,
      reconnectionAttempts: 10,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 4000,
      timeout: 15_000,
    });
    this.socket = socket;

    socket.on('connect', () => {
      if (this.socket !== socket || !this.roomId) return;
      socket.emit('joinRoom', this.roomId);
      this.updateStatus('connected');
    });

    socket.on('syncState', (rawState: unknown) => {
      if (this.socket !== socket) return;
      if (!isValidIncomingSyncState(rawState)) return;
      this.callbacks.onSyncState(rawState);
    });

    socket.on('roomMeta', (rawMeta: unknown) => {
      if (this.socket !== socket) return;
      if (!isValidIncomingRoomMeta(rawMeta)) return;
      this.role = rawMeta.role;
      this.controlMode = rawMeta.controlMode;
      this.memberCount = rawMeta.memberCount;
      this.callbacks.onRoomMeta?.(rawMeta);
    });

    socket.on('connect_error', (err: Error) => {
      if (this.socket !== socket) return;
      const msg = err?.message ? `Ошибка подключения: ${err.message}` : 'Не удалось подключиться';
      this.updateStatus('error', msg);
    });

    socket.on('disconnect', (reason: string) => {
      if (this.socket !== socket) return;
      if (reason === 'io client disconnect') {
        this.updateStatus('disconnected');
      } else {
        this.updateStatus('connecting');
      }
    });

    return initial;
  }

  disconnect(): void {
    this.detachSocket();
    this.roomId = null;
    this.serverUrl = null;
    this.role = undefined;
    this.controlMode = undefined;
    this.memberCount = undefined;
    this.updateStatus('disconnected');
  }

  emitState(roomId: string, state: SyncPlayerState): boolean {
    if (!this.socket || !this.socket.connected) return false;
    if (!this.roomId || this.roomId !== roomId) return false;
    if (!isValidIncomingSyncState(state)) return false;

    this.socket.emit('updateState', {
      roomId: this.roomId,
      state: {
        trackId: state.trackId,
        ...(state.albumId !== undefined ? { albumId: state.albumId } : {}),
        isPause: state.isPause,
        time: state.time,
        ...(state.metadata ? { metadata: state.metadata } : {}),
      },
    });
    return true;
  }

  setControlMode(roomId: string, mode: SyncControlMode): boolean {
    if (!this.socket || !this.socket.connected) return false;
    if (!this.roomId || this.roomId !== roomId) return false;
    if (mode !== 'all' && mode !== 'host-only') return false;

    this.socket.emit('setControlMode', { roomId: this.roomId, mode });
    return true;
  }

  dispose(): void {
    this.disconnect();
  }
}
