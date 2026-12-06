import type { PlatformKind, SyncControlMode } from '@bym/types';
import { Popover } from '@bym/ui';
import { useEffect, useState } from 'preact/hooks';
import {
  DEFAULT_SYNC_SERVER_URL,
  buildShareLink,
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

export interface SyncPopoverProps {
  platformKind: PlatformKind;
  onConnect: (serverUrl: string, roomId: string) => Promise<void>;
  onDisconnect: () => Promise<void>;
  onSetControlMode: (mode: SyncControlMode) => Promise<void>;
  onStartLocalServer: () => Promise<void>;
  onStopLocalServer: () => Promise<void>;
}

function DiceIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="16"
      height="16"
      fill="none"
      stroke="currentColor"
      stroke-width="2"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" />
      <polyline points="3.27 6.96 12 12.01 20.73 6.96" />
      <line x1="12" y1="22.08" x2="12" y2="12" />
    </svg>
  );
}

function CopyIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="14"
      height="14"
      fill="none"
      stroke="currentColor"
      stroke-width="2"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
    </svg>
  );
}

function ShareIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="14"
      height="14"
      fill="none"
      stroke="currentColor"
      stroke-width="2"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <circle cx="18" cy="5" r="3" />
      <circle cx="6" cy="12" r="3" />
      <circle cx="18" cy="19" r="3" />
      <line x1="8.59" y1="13.51" x2="15.42" y2="17.49" />
      <line x1="15.41" y1="6.51" x2="8.59" y2="10.49" />
    </svg>
  );
}

export function SyncPopover({
  platformKind,
  onConnect,
  onDisconnect,
  onSetControlMode,
  onStartLocalServer,
  onStopLocalServer,
}: SyncPopoverProps) {
  const anchor = syncPopoverAnchorSignal.value;
  const status = syncStatusSignal.value;
  const activeRoom = syncRoomIdSignal.value;
  const storedServer = syncServerUrlSignal.value;
  const externalError = syncErrorSignal.value;
  const role = syncRoleSignal.value;
  const controlMode = syncControlModeSignal.value;
  const memberCount = syncMemberCountSignal.value;
  const localServer = localServerStatusSignal.value;

  const [serverInput, setServerInput] = useState(storedServer || DEFAULT_SYNC_SERVER_URL);
  const [roomInput, setRoomInput] = useState(activeRoom ?? '');
  const [copiedNotice, setCopiedNotice] = useState<string | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    if (storedServer) {
      setServerInput(storedServer);
    }
  }, [storedServer]);

  useEffect(() => {
    if (activeRoom) {
      setRoomInput(activeRoom);
    }
  }, [activeRoom]);

  if (!anchor) return null;

  const isConnected = status === 'connected';
  const isConnecting = status === 'connecting';
  const isBusy = isConnected || isConnecting;
  const visibleError = localError ?? externalError;

  const flashCopied = (text: string) => {
    setCopiedNotice(text);
    setTimeout(() => {
      setCopiedNotice((prev) => (prev === text ? null : prev));
    }, 1800);
  };

  const copyText = (value: string, label: string) => {
    if (!navigator.clipboard) return;
    void navigator.clipboard
      .writeText(value)
      .then(() => flashCopied(label))
      .catch(() => {});
  };

  const triggerConnect = async () => {
    setLocalError(null);
    const trimmedRoom = roomInput.trim();
    const trimmedServer = serverInput.trim() || DEFAULT_SYNC_SERVER_URL;
    if (!trimmedRoom) {
      setLocalError('Введите ID комнаты или сгенерируйте случайный.');
      return;
    }
    try {
      await onConnect(trimmedServer, trimmedRoom);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Не удалось подключиться');
    }
  };

  const handleInputKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Enter' && !isBusy) {
      e.preventDefault();
      void triggerConnect();
    }
  };

  const handleClose = () => {
    syncPopoverAnchorSignal.value = null;
  };

  const isElectron = platformKind === 'electron';
  const isServerActive = localServer.status === 'running' || localServer.status === 'starting';

  return (
    <Popover anchor={anchor} onClose={handleClose} className="bym-sync-popover">
      <div class="bym-sync-header">
        <h3>Совместное прослушивание</h3>
        <button type="button" class="bym-sync-close-btn" aria-label="Закрыть" onClick={handleClose}>
          ×
        </button>
      </div>

      <div class="bym-sync-body">
        <div class="bym-sync-field">
          <label for="bym-sync-server-input">Сервер синхронизации</label>
          <input
            id="bym-sync-server-input"
            type="text"
            class="bym-sync-input"
            placeholder={DEFAULT_SYNC_SERVER_URL}
            value={serverInput}
            disabled={isBusy}
            onInput={(e) => setServerInput((e.currentTarget as HTMLInputElement).value)}
            onKeyDown={handleInputKeyDown}
          />
        </div>

        <div class="bym-sync-field">
          <label for="bym-sync-room-input">ID комнаты</label>
          <div class="bym-sync-room-row">
            <input
              id="bym-sync-room-input"
              type="text"
              class="bym-sync-input"
              placeholder="Введите или создайте ID..."
              value={roomInput}
              disabled={isBusy}
              onInput={(e) => setRoomInput((e.currentTarget as HTMLInputElement).value)}
              onKeyDown={handleInputKeyDown}
            />
            <button
              type="button"
              class="bym-sync-icon-btn"
              title="Сгенерировать случайный ID"
              aria-label="Сгенерировать случайный ID"
              disabled={isBusy}
              onClick={() => {
                setLocalError(null);
                setRoomInput(generateRoomId());
              }}
            >
              <DiceIcon />
            </button>
          </div>
        </div>

        {isBusy && activeRoom && (
          <div class="bym-sync-status-card">
            <div class="bym-sync-status-info">
              <span class={isConnecting ? 'bym-sync-pulse-dot connecting' : 'bym-sync-pulse-dot'} />
              <span>{isConnecting ? 'Подключение:' : 'Комната:'}</span>
              <strong class={isConnecting ? 'connecting' : ''}>{activeRoom}</strong>
            </div>
            <div class="bym-sync-card-actions">
              <button
                type="button"
                class="bym-sync-icon-btn compact"
                title="Скопировать ID комнаты"
                aria-label="Скопировать ID комнаты"
                onClick={() => copyText(activeRoom, 'ID комнаты скопирован')}
              >
                <CopyIcon />
              </button>
              <button
                type="button"
                class="bym-sync-icon-btn compact"
                title="Скопировать ссылку-приглашение"
                aria-label="Скопировать ссылку-приглашение"
                onClick={() =>
                  copyText(
                    buildShareLink(activeRoom, storedServer || serverInput),
                    'Ссылка-приглашение скопирована',
                  )
                }
              >
                <ShareIcon />
              </button>
            </div>
          </div>
        )}

        {isConnected && role && (
          <div class="bym-sync-room-meta">
            <div class="bym-sync-meta-row">
              <span class="bym-sync-role-badge">
                {role === 'host' ? 'Вы — ведущий' : 'Слушатель'}
              </span>
              <span class="bym-sync-members-count">Участников: {memberCount}</span>
            </div>

            {role === 'host' ? (
              <fieldset class="bym-sync-mode-switch" aria-label="Режим управления">
                <button
                  type="button"
                  class={controlMode === 'all' ? 'bym-sync-mode-btn active' : 'bym-sync-mode-btn'}
                  onClick={() => void onSetControlMode('all')}
                >
                  Управляют все
                </button>
                <button
                  type="button"
                  class={
                    controlMode === 'host-only' ? 'bym-sync-mode-btn active' : 'bym-sync-mode-btn'
                  }
                  onClick={() => void onSetControlMode('host-only')}
                >
                  Только ведущий
                </button>
              </fieldset>
            ) : (
              controlMode === 'host-only' && (
                <div class="bym-sync-mode-hint">Плеером управляет только ведущий комнаты</div>
              )
            )}
          </div>
        )}

        {visibleError && <div class="bym-sync-feedback error">{visibleError}</div>}
        {copiedNotice && <div class="bym-sync-feedback success">{copiedNotice}</div>}

        {isBusy ? (
          <button
            key="disconnect"
            type="button"
            class="bym-sync-danger-btn"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setLocalError(null);
              void onDisconnect();
            }}
          >
            Отключиться
          </button>
        ) : (
          <button
            key="connect"
            type="button"
            class="bym-sync-primary-btn"
            onClick={() => void triggerConnect()}
          >
            Подключиться
          </button>
        )}
      </div>

      {isElectron && (
        <div class="bym-sync-tunnel-box">
          <div class="bym-sync-tunnel-head">
            <span class="bym-sync-tunnel-title">Локальный сервер + туннель</span>
            <span class={`bym-sync-tunnel-badge ${localServer.status}`}>
              {localServer.status === 'running'
                ? 'Открыт'
                : localServer.status === 'starting'
                  ? 'Запуск...'
                  : localServer.status === 'error'
                    ? 'Ошибка'
                    : 'Остановлен'}
            </span>
          </div>

          {localServer.status === 'running' && localServer.url && (
            <div class="bym-sync-room-row">
              <input
                type="text"
                class="bym-sync-input"
                value={localServer.url}
                readOnly
                aria-label="Адрес туннеля"
              />
              <button
                type="button"
                class="bym-sync-icon-btn"
                title="Скопировать адрес туннеля"
                aria-label="Скопировать адрес туннеля"
                onClick={() => {
                  if (localServer.url) {
                    copyText(localServer.url, 'URL туннеля скопирован');
                  }
                }}
              >
                <CopyIcon />
              </button>
            </div>
          )}

          {localServer.status === 'error' && localServer.error && (
            <div class="bym-sync-feedback error">{localServer.error}</div>
          )}

          <button
            type="button"
            class="bym-sync-secondary-btn"
            disabled={localServer.status === 'starting'}
            onClick={() => {
              if (isServerActive) {
                void onStopLocalServer();
              } else {
                void onStartLocalServer();
              }
            }}
          >
            {localServer.status === 'starting'
              ? 'Запускается туннель...'
              : isServerActive
                ? 'Остановить сервер'
                : 'Запустить сервер и туннель'}
          </button>
        </div>
      )}
    </Popover>
  );
}
