import {
  type PlatformBridge,
  isAllowedSyncServerUrl,
  isValidSyncRoomId,
  normalizeSyncServerUrl,
} from '@bym/platform';
import type { SonataPlayer, SonataQueueEntity, SyncPlayerState } from '@bym/types';
import { render } from 'preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SoundCloudRuntime } from '../soundcloud/index.tsx';
import { INITIAL_CUSTOM_AUDIO_STATE, customAudioStateSignal } from '../soundcloud/state.ts';
import { SyncPopover } from './SyncPopover.tsx';
import {
  SyncPlaybackEngine,
  buildShareLink,
  generateRoomId,
  resolveEntityTrackId,
  syncControlModeSignal,
  syncPopoverAnchorSignal,
  syncRoleSignal,
  syncRoomIdSignal,
  syncStatusSignal,
} from './index.tsx';

function createMockPlatform(
  emitted: Array<{ roomId: string; state: SyncPlayerState }>,
): PlatformBridge {
  return {
    kind: 'extension',
    storage: {
      get: async (_k, fallback) => fallback,
      set: async () => {},
      remove: async () => {},
    },
    net: {
      fetch: async () => ({ ok: true, status: 200, body: '' }),
    },
    files: {
      selectDirectory: async () => ({ canceled: true }),
      showSaveDialog: async () => ({ canceled: true }),
      getDefaultDownloadDir: async () => '',
      openDirectory: async () => ({ ok: false }),
      downloadTrackNative: async () => ({ ok: false }),
      saveWrappedBackup: async () => ({ ok: false }),
    },
    auth: {
      getYmOAuthToken: async () => null,
    },
    sync: {
      connect: async (serverUrl, roomId) => ({ status: 'connected', roomId, serverUrl }),
      disconnect: async () => {},
      emitState: async (roomId, state) => {
        emitted.push({ roomId, state });
        return true;
      },
      setControlMode: async () => true,
      getStatus: async () => ({ status: 'disconnected', roomId: null, serverUrl: null }),
      startLocalServer: async () => ({ status: 'stopped' }),
      stopLocalServer: async () => ({ status: 'stopped' }),
      getLocalServerStatus: async () => ({ status: 'stopped' }),
    },
    getAppInfo: async () => ({ version: '1.4.1', platform: 'extension' }),
    emit: () => {},
    on: () => () => {},
    dispose: () => {},
  };
}

function createMockPlayer(initialTrackId: string, queueIds: string[] = [initialTrackId]) {
  const entityList: SonataQueueEntity[] = queueIds.map((id) => ({
    entity: { data: { id, title: `Track ${id}`, artists: [{ name: 'Artist' }] } },
  }));

  const state = {
    currentTrackId: initialTrackId,
    status: 'playing' as 'playing' | 'paused',
    position: 10,
    index: Math.max(0, queueIds.indexOf(initialTrackId)),
  };

  const pause = vi.fn(() => {
    state.status = 'paused';
  });
  const resume = vi.fn(async () => {
    state.status = 'playing';
  });
  const setProgress = vi.fn((sec: number) => {
    state.position = sec;
  });
  const setEntityByIndex = vi.fn((idx: number) => {
    state.index = idx;
    const target = entityList[idx]?.entity?.data?.id;
    if (target) state.currentTrackId = String(target);
  });
  const inject = vi.fn(
    (params: { entitiesData: Array<{ type: string; meta: { id: string } }>; position: number }) => {
      const injectedId = params.entitiesData[0]?.meta.id;
      if (injectedId) {
        entityList.splice(params.position, 0, {
          entity: { data: { id: injectedId, title: `Track ${injectedId}` } },
        });
      }
    },
  );

  const player = {
    id: 'MAIN',
    pause,
    resume,
    play: resume,
    setProgress,
    setEntityByIndex,
    queueController: {
      queue: {
        state: {
          currentEntity: {
            get value() {
              return {
                entity: {
                  data: {
                    id: state.currentTrackId,
                    title: `Track ${state.currentTrackId}`,
                    artists: [{ name: 'Artist' }],
                    albums: [{ id: 99 }],
                  },
                },
              };
            },
          },
        },
      },
      inject,
    },
    playbackState: {
      playerState: {
        status: {
          get value() {
            return state.status;
          },
        },
        progress: {
          get value() {
            return { position: state.position, duration: 200 };
          },
        },
      },
      queueState: {
        index: {
          get value() {
            return state.index;
          },
        },
        entityList: {
          get value() {
            return entityList;
          },
        },
      },
    },
  } as unknown as SonataPlayer;

  return { player, state, pause, resume, setProgress, setEntityByIndex, inject };
}

describe('sync validation and helpers', () => {
  it('validates room IDs and sync server URLs safely', () => {
    expect(isValidSyncRoomId('sync-abc123')).toBe(true);
    expect(isValidSyncRoomId('room_1')).toBe(true);
    expect(isValidSyncRoomId('')).toBe(false);
    expect(isValidSyncRoomId('../etc')).toBe(false);
    expect(isValidSyncRoomId('room with spaces')).toBe(false);

    expect(isAllowedSyncServerUrl('http://localhost:3000')).toBe(true);
    expect(isAllowedSyncServerUrl('http://127.0.0.1:19091')).toBe(true);
    expect(isAllowedSyncServerUrl('http://192.168.1.42:3000')).toBe(true);
    expect(isAllowedSyncServerUrl('https://cool-cat.trycloudflare.com/')).toBe(true);
    expect(normalizeSyncServerUrl('https://cool-cat.trycloudflare.com/foo')).toBe(
      'https://cool-cat.trycloudflare.com',
    );

    expect(isAllowedSyncServerUrl('http://example.com')).toBe(false);
    expect(isAllowedSyncServerUrl('javascript:alert(1)')).toBe(false);
    expect(isAllowedSyncServerUrl('https://user:pass@example.com')).toBe(false);
  });

  it('generates legacy-compatible room IDs and builds appropriate invite links', () => {
    const id = generateRoomId();
    expect(id).toMatch(/^sync-[a-z0-9]{6}$/);

    expect(buildShareLink('sync-123456', 'http://localhost:3000')).toBe(
      'https://music.yandex.ru/?sync_code=sync-123456',
    );
    expect(buildShareLink('sync-123456', 'https://demo.trycloudflare.com')).toBe(
      'https://demo.trycloudflare.com/join?room=sync-123456',
    );
  });

  it('maps UGC SoundCloud files (.mp3 and .m4a) to soundcloud:<id>', () => {
    expect(
      resolveEntityTrackId({
        id: 'ugc-1',
        trackSource: 'UGC',
        filename: 'soundcloud_778899.mp3',
      }),
    ).toBe('soundcloud:778899');
    expect(
      resolveEntityTrackId({
        id: 'ugc-2',
        meta: { id: 'ugc-2', trackSource: 'UGC', filename: 'soundcloud_112233.m4a' },
      }),
    ).toBe('soundcloud:112233');
    expect(resolveEntityTrackId({ id: '4242' })).toBe('4242');
  });
});

describe('SyncPlaybackEngine', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    syncStatusSignal.value = 'connected';
    syncRoomIdSignal.value = 'sync-room1';
    syncRoleSignal.value = 'host';
    syncControlModeSignal.value = 'all';
    customAudioStateSignal.value = { ...INITIAL_CUSTOM_AUDIO_STATE };
  });

  afterEach(() => {
    vi.useRealTimers();
    syncStatusSignal.value = 'disconnected';
    syncRoomIdSignal.value = null;
    syncRoleSignal.value = null;
    syncControlModeSignal.value = 'all';
    customAudioStateSignal.value = { ...INITIAL_CUSTOM_AUDIO_STATE };
  });

  it('emits state on track change, pause toggle, and >2s seek drift without noisy emissions', () => {
    const emitted: Array<{ roomId: string; state: SyncPlayerState }> = [];
    const platform = createMockPlatform(emitted);
    const mock = createMockPlayer('100');
    let clock = 1_000_000;

    const engine = new SyncPlaybackEngine(platform, {
      getPlayer: () => mock.player,
      getSoundCloud: () => null,
      now: () => clock,
    });

    // Initial emit
    engine.tick();
    expect(emitted).toHaveLength(1);
    expect(emitted[0]?.state).toMatchObject({ trackId: '100', isPause: false, time: 10 });

    // Normal 1s progression -> no duplicate emit
    clock += 1_000;
    mock.state.position = 11;
    engine.tick();
    expect(emitted).toHaveLength(1);

    // User seeks forward by 15s -> triggers emit
    clock += 500;
    mock.state.position = 26.5;
    engine.tick();
    expect(emitted).toHaveLength(2);
    expect(emitted[1]?.state.time).toBe(26.5);

    // Pause toggle -> triggers emit
    mock.state.status = 'paused';
    engine.tick();
    expect(emitted).toHaveLength(3);
    expect(emitted[2]?.state.isPause).toBe(true);
  });

  it('switches queue track (Strategy A) and applies pause/seek once Sonata lands on track', () => {
    const emitted: Array<{ roomId: string; state: SyncPlayerState }> = [];
    const platform = createMockPlatform(emitted);
    const mock = createMockPlayer('100', ['100', '200']);

    const engine = new SyncPlaybackEngine(platform, {
      getPlayer: () => mock.player,
      getSoundCloud: () => null,
    });

    engine.applyServerState({ trackId: '200', isPause: true, time: 45 });
    expect(mock.setEntityByIndex).toHaveBeenCalledWith(1);

    // Next monitor tick sees trackId === '200' and syncs pause + seek without echoing back
    engine.tick();
    expect(mock.pause).toHaveBeenCalled();
    expect(mock.setProgress).toHaveBeenCalledWith(45);
    expect(emitted).toHaveLength(0);
  });

  it('injects unloaded track into queue (Strategy B) when absent from current queue', () => {
    const emitted: Array<{ roomId: string; state: SyncPlayerState }> = [];
    const platform = createMockPlatform(emitted);
    const mock = createMockPlayer('100', ['100']);

    const engine = new SyncPlaybackEngine(platform, {
      getPlayer: () => mock.player,
      getSoundCloud: () => null,
    });

    engine.applyServerState({ trackId: '999', isPause: false, time: 30 });
    expect(mock.inject).toHaveBeenCalledWith({
      entitiesData: [{ type: 'unloaded', meta: { id: '999' } }],
      position: 1,
      silent: false,
    });

    vi.advanceTimersByTime(500);
    expect(mock.setEntityByIndex).toHaveBeenCalledWith(1);

    engine.tick();
    expect(mock.setProgress).toHaveBeenCalledWith(30);
    expect(emitted).toHaveLength(0);
  });

  it('delegates soundcloud:<id> tracks to SoundCloud controller and stops SC when switching to YM', async () => {
    const emitted: Array<{ roomId: string; state: SyncPlayerState }> = [];
    const platform = createMockPlatform(emitted);
    const mock = createMockPlayer('100', ['100', '200']);
    const syncPlay = vi.fn(async () => {});
    const stop = vi.fn();
    const scRuntime = {
      controller: { syncPlay, stop },
    } as unknown as SoundCloudRuntime;

    const engine = new SyncPlaybackEngine(platform, {
      getPlayer: () => mock.player,
      getSoundCloud: () => scRuntime,
    });

    engine.applyServerState({ trackId: 'soundcloud:555', isPause: false, time: 12 });
    expect(syncPlay).toHaveBeenCalledWith('soundcloud:555', { isPause: false, time: 12 });

    await Promise.resolve();
    await Promise.resolve();

    engine.applyServerState({ trackId: '200', isPause: false, time: 5 });
    expect(stop).toHaveBeenCalled();
    expect(mock.setEntityByIndex).toHaveBeenCalledWith(1);
  });

  it('suppresses stale async player echoes during settle window and drops older rev frames', () => {
    const emitted: Array<{ roomId: string; state: SyncPlayerState }> = [];
    const platform = createMockPlatform(emitted);
    const mock = createMockPlayer('100');
    // Simulate async Sonata where setProgress doesn't immediately update reported position
    mock.setProgress.mockImplementation(() => {});
    mock.pause.mockImplementation(() => {});
    mock.state.position = 0;
    mock.state.status = 'playing';

    let clock = 10_000;
    const engine = new SyncPlaybackEngine(platform, {
      getPlayer: () => mock.player,
      getSoundCloud: () => null,
      now: () => clock,
    });

    engine.applyServerState({ trackId: '100', isPause: true, time: 45, rev: 5 });
    expect(mock.pause).toHaveBeenCalledTimes(1);

    // 500ms later Sonata still reports stale playing@0s -> MUST NOT bounce echo back
    clock += 500;
    engine.tick();
    expect(emitted).toHaveLength(0);

    // Older out-of-order rev (4 <= 5) is ignored completely
    engine.applyServerState({ trackId: '100', isPause: false, time: 10, rev: 4 });
    expect(mock.resume).not.toHaveBeenCalled();

    // After settle window finishes (1600ms+), engine re-anchors to actual player state without emitting
    clock += 1_200;
    engine.tick();
    expect(emitted).toHaveLength(0);
  });

  it('prevents non-host listeners from emitting updates in host-only mode', () => {
    const emitted: Array<{ roomId: string; state: SyncPlayerState }> = [];
    const platform = createMockPlatform(emitted);
    const mock = createMockPlayer('100');
    const engine = new SyncPlaybackEngine(platform, {
      getPlayer: () => mock.player,
      getSoundCloud: () => null,
    });

    syncControlModeSignal.value = 'host-only';
    syncRoleSignal.value = 'listener';

    engine.tick();
    expect(emitted).toHaveLength(0);

    // Switching role to host allows emitting immediately
    syncRoleSignal.value = 'host';
    engine.tick();
    expect(emitted).toHaveLength(1);
  });
});

describe('SyncPopover disconnect behavior', () => {
  afterEach(() => {
    syncPopoverAnchorSignal.value = null;
    syncStatusSignal.value = 'disconnected';
    syncRoomIdSignal.value = null;
    document.body.replaceChildren();
  });

  it('does not immediately reconnect when disconnect mutates status synchronously (Electron)', () => {
    const anchor = document.createElement('button');
    const host = document.createElement('div');
    document.body.append(anchor, host);

    syncPopoverAnchorSignal.value = anchor;
    syncStatusSignal.value = 'connected';
    syncRoomIdSignal.value = 'sync-room1';

    const onConnect = vi.fn(async () => {});
    const onDisconnect = vi.fn(async () => {
      // Mirrors Electron preload synchronous SYNC_STATUS_CHANGED emission during click
      syncStatusSignal.value = 'disconnected';
      syncRoomIdSignal.value = null;
    });

    render(
      <SyncPopover
        platformKind="electron"
        onConnect={onConnect}
        onDisconnect={onDisconnect}
        onSetControlMode={async () => {}}
        onStartLocalServer={async () => {}}
        onStopLocalServer={async () => {}}
      />,
      host,
    );

    const disconnectBtn = host.querySelector<HTMLButtonElement>('.bym-sync-danger-btn');
    expect(disconnectBtn).not.toBeNull();
    disconnectBtn?.click();

    expect(onDisconnect).toHaveBeenCalledTimes(1);
    expect(onConnect).not.toHaveBeenCalled();
    expect(syncStatusSignal.value).toBe('disconnected');

    render(null, host);
  });
});
