import { isAllowedSyncServerUrl, normalizeSyncServerUrl } from '@bym/platform';
import type { SyncControlMode } from '@bym/types';
import { injectStyle, mountPreact } from '@bym/ui';
import type { BymFeature } from '../registry.ts';
import { LocalServerSettingsCard } from './LocalServerSettingsCard.tsx';
import { SyncPopover } from './SyncPopover.tsx';
import {
  DEFAULT_SYNC_SERVER_URL,
  SYNC_ROOM_STORAGE_KEY,
  SYNC_SERVER_STORAGE_KEY,
  consumeUrlSyncParams,
  localServerStatusSignal,
  syncControlModeSignal,
  syncErrorSignal,
  syncMemberCountSignal,
  syncPopoverAnchorSignal,
  syncRoleSignal,
  syncRoomIdSignal,
  syncServerUrlSignal,
  syncStatusSignal,
} from './state.ts';
import { SyncPlaybackEngine } from './sync-engine.ts';
import syncCss from './sync.css?inline';

export { SyncPlaybackEngine, resolveEntityTrackId } from './sync-engine.ts';
export {
  DEFAULT_SYNC_SERVER_URL,
  SYNC_ROOM_STORAGE_KEY,
  SYNC_SERVER_STORAGE_KEY,
  buildShareLink,
  consumeUrlSyncParams,
  generateRoomId,
  localServerStatusSignal,
  syncControlModeSignal,
  syncErrorSignal,
  syncMemberCountSignal,
  syncPopoverAnchorSignal,
  syncRoleSignal,
  syncRoomIdSignal,
  syncServerUrlSignal,
  syncStatusSignal,
} from './state.ts';

const STYLE_ID = 'bym-sync-styles';
const POPOVER_ROOT_ID = 'bym-sync-popover-root';

function SyncNavIcon() {
  const status = syncStatusSignal.value;
  const dotClass =
    status === 'connected'
      ? 'bym-sync-status-dot connected'
      : status === 'connecting'
        ? 'bym-sync-status-dot connecting'
        : status === 'error'
          ? 'bym-sync-status-dot error'
          : 'bym-sync-status-dot';

  return (
    <span class="bym-sync-nav-icon-wrap">
      <svg
        viewBox="0 0 24 24"
        width="20"
        height="20"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
      >
        <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
        <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
      </svg>
      <span class={dotClass} />
    </span>
  );
}

/**
 * Real-time Socket.IO room synchronization (Yandex Music Sonata + SoundCloud)
 * with embedded local server & Cloudflare Tunnel launcher for Electron Desktop.
 */
export const syncFeature: BymFeature = {
  id: 'sync',
  name: 'Совместная синхронизация',
  description: 'Синхронизация воспроизведения в комнатах через Socket.IO и локальный туннель',
  async init(ctx) {
    const removeCss = injectStyle(STYLE_ID, syncCss);
    const engine = new SyncPlaybackEngine(ctx.platform);

    const persistServerUrl = async (url: string) => {
      syncServerUrlSignal.value = url;
      try {
        await ctx.platform.storage.set(SYNC_SERVER_STORAGE_KEY, url);
      } catch {
        // Ignore storage errors
      }
    };

    const connectRoom = async (rawServerUrl: string, rawRoomId: string) => {
      const normalizedServer = normalizeSyncServerUrl(rawServerUrl);
      const roomId = rawRoomId.trim();
      syncErrorSignal.value = null;
      syncServerUrlSignal.value = normalizedServer;
      syncRoomIdSignal.value = roomId;

      await Promise.all([
        ctx.platform.storage.set(SYNC_SERVER_STORAGE_KEY, normalizedServer).catch(() => {}),
        ctx.platform.storage.set(SYNC_ROOM_STORAGE_KEY, roomId).catch(() => {}),
      ]);

      engine.resetOutgoingCache();
      const result = await ctx.platform.sync.connect(normalizedServer, roomId);
      syncStatusSignal.value = result.status;
      syncRoomIdSignal.value = result.roomId;
      syncErrorSignal.value = result.error ?? null;
    };

    const disconnectRoom = async () => {
      syncErrorSignal.value = null;
      await ctx.platform.sync.disconnect();
      engine.resetOutgoingCache();
      syncStatusSignal.value = 'disconnected';
      syncRoomIdSignal.value = null;
      syncRoleSignal.value = null;
      syncControlModeSignal.value = 'all';
      syncMemberCountSignal.value = 1;
      await ctx.platform.storage.remove(SYNC_ROOM_STORAGE_KEY).catch(() => {});
    };

    const setControlMode = async (mode: SyncControlMode) => {
      const roomId = syncRoomIdSignal.peek();
      if (!roomId || syncRoleSignal.peek() !== 'host') return;
      syncControlModeSignal.value = mode;
      await ctx.platform.sync.setControlMode(roomId, mode).catch(() => {});
    };

    const isSyncBusy = () => {
      const s = syncStatusSignal.peek();
      return s === 'connected' || s === 'connecting';
    };

    const startLocalServer = async () => {
      localServerStatusSignal.value = { status: 'starting' };
      const status = await ctx.platform.sync.startLocalServer();
      localServerStatusSignal.value = status;
      if (status.status === 'running' && status.url) {
        if (!isSyncBusy()) {
          void persistServerUrl(status.url);
        }
        void navigator.clipboard?.writeText(status.url).catch(() => {});
      }
    };

    const stopLocalServer = async () => {
      const status = await ctx.platform.sync.stopLocalServer();
      localServerStatusSignal.value = status;
    };

    const unsubStatus = ctx.platform.on('SYNC_STATUS_CHANGED', (payload) => {
      syncStatusSignal.value = payload.status;
      syncRoomIdSignal.value = payload.roomId;
      if (payload.serverUrl) {
        syncServerUrlSignal.value = payload.serverUrl;
      }
      if (payload.status === 'disconnected') {
        syncRoleSignal.value = null;
        syncControlModeSignal.value = 'all';
        syncMemberCountSignal.value = 1;
      }
      syncErrorSignal.value = payload.error ?? null;
    });

    const unsubRoomMeta = ctx.platform.on('SYNC_ROOM_META_CHANGED', (meta) => {
      syncRoleSignal.value = meta.role;
      syncControlModeSignal.value = meta.controlMode;
      syncMemberCountSignal.value = meta.memberCount;
    });

    const unsubState = ctx.platform.on('SYNC_STATE_RECEIVED', (state) => {
      engine.applyServerState(state);
    });

    const unsubJoin = ctx.platform.on('SYNC_JOIN_REQUESTED', (payload) => {
      void connectRoom(payload.server, payload.room).catch((err) => {
        syncErrorSignal.value = err instanceof Error ? err.message : String(err);
      });
    });

    const unsubServerStatus = ctx.platform.on('SYNC_SERVER_STATUS_CHANGED', (status) => {
      localServerStatusSignal.value = status;
      if (status.status === 'running' && status.url && !isSyncBusy()) {
        void persistServerUrl(status.url);
      }
    });

    const unmountPopover = mountPreact(
      POPOVER_ROOT_ID,
      <SyncPopover
        platformKind={ctx.platformKind}
        onConnect={connectRoom}
        onDisconnect={disconnectRoom}
        onSetControlMode={setControlMode}
        onStartLocalServer={startLocalServer}
        onStopLocalServer={stopLocalServer}
      />,
    );

    const unregisterNavbar = ctx.registerNavbarItem({
      id: 'sync',
      label: 'Синхронизация',
      title: 'Совместное прослушивание',
      order: 10,
      renderIcon: () => <SyncNavIcon />,
      onClick: (anchor) => {
        syncPopoverAnchorSignal.value = syncPopoverAnchorSignal.value === anchor ? null : anchor;
      },
    });

    const unregisterSettings =
      ctx.platformKind === 'electron'
        ? ctx.registerSettingsItem({
            id: 'sync-local-server',
            groupId: 'general',
            order: 55,
            platforms: ['electron'],
            title: 'Сервер синхронизации и туннель',
            description:
              'Встроенный Socket.IO-сервер с публичным Cloudflare Tunnel для совместного прослушивания без стороннего хостинга',
            render: () => (
              <LocalServerSettingsCard
                onStart={startLocalServer}
                onStop={stopLocalServer}
                onUseServerUrl={(url) => {
                  void persistServerUrl(url);
                }}
              />
            ),
          })
        : () => {};

    // Restore persisted server URL & room ID (plus URL `?sync_code=` auto-join)
    const [savedServerRaw, savedRoomRaw] = await Promise.all([
      ctx.platform.storage.get<string>(SYNC_SERVER_STORAGE_KEY, DEFAULT_SYNC_SERVER_URL),
      ctx.platform.storage.get<string | null>(SYNC_ROOM_STORAGE_KEY, null),
    ]);

    const resolvedStoredServer =
      typeof savedServerRaw === 'string' && isAllowedSyncServerUrl(savedServerRaw)
        ? normalizeSyncServerUrl(savedServerRaw)
        : DEFAULT_SYNC_SERVER_URL;
    syncServerUrlSignal.value = resolvedStoredServer;

    if (ctx.platformKind === 'electron') {
      const serverStatus = await ctx.platform.sync.getLocalServerStatus().catch(() => null);
      if (serverStatus) {
        localServerStatusSignal.value = serverStatus;
      }
    }

    const urlParams = consumeUrlSyncParams();
    if (urlParams) {
      const targetServer = urlParams.serverUrl ?? resolvedStoredServer;
      void connectRoom(targetServer, urlParams.roomId).catch((err) => {
        syncErrorSignal.value = err instanceof Error ? err.message : String(err);
      });
    } else if (typeof savedRoomRaw === 'string' && savedRoomRaw.trim().length > 0) {
      void connectRoom(resolvedStoredServer, savedRoomRaw).catch((err) => {
        syncErrorSignal.value = err instanceof Error ? err.message : String(err);
      });
    }

    engine.start();

    return () => {
      engine.stop();
      syncPopoverAnchorSignal.value = null;
      unregisterSettings();
      unregisterNavbar();
      unmountPopover();
      unsubStatus();
      unsubRoomMeta();
      unsubState();
      unsubJoin();
      unsubServerStatus();
      removeCss();
    };
  },
};
