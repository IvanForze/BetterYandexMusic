import { useState } from 'preact/hooks';
import { localServerStatusSignal } from './state.ts';

export interface LocalServerSettingsCardProps {
  onStart: () => Promise<void>;
  onStop: () => Promise<void>;
  onUseServerUrl: (url: string) => void;
}

export function LocalServerSettingsCard({
  onStart,
  onStop,
  onUseServerUrl,
}: LocalServerSettingsCardProps) {
  const server = localServerStatusSignal.value;
  const [copied, setCopied] = useState(false);

  const isRunning = server.status === 'running';
  const isStarting = server.status === 'starting';

  return (
    <div class="bym-sync-settings-tunnel">
      <div class="bym-sync-settings-row">
        <span class={`bym-sync-tunnel-badge ${server.status}`}>
          {isRunning
            ? 'Туннель открыт!'
            : isStarting
              ? 'Запускается туннель...'
              : server.status === 'error'
                ? 'Ошибка запуска'
                : 'Остановлен'}
        </span>

        <button
          type="button"
          class="bym-sync-secondary-btn"
          disabled={isStarting}
          onClick={() => {
            if (isRunning || isStarting) {
              void onStop();
            } else {
              void onStart();
            }
          }}
        >
          {isRunning || isStarting ? 'Остановить' : 'Запустить сервер'}
        </button>
      </div>

      {isRunning && server.url && (
        <div class="bym-sync-settings-row">
          <input
            type="text"
            class="bym-sync-settings-url"
            value={server.url}
            readOnly
            aria-label="Публичный адрес сервера синхронизации"
          />
          <button
            type="button"
            class="bym-sync-secondary-btn"
            onClick={() => {
              if (!server.url) return;
              void navigator.clipboard
                ?.writeText(server.url)
                .then(() => {
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1800);
                })
                .catch(() => {});
            }}
          >
            {copied ? 'Скопировано' : 'Копировать'}
          </button>
          <button
            type="button"
            class="bym-sync-secondary-btn"
            onClick={() => {
              if (server.url) onUseServerUrl(server.url);
            }}
          >
            Использовать
          </button>
        </div>
      )}

      {server.status === 'error' && server.error && (
        <div class="bym-sync-feedback error">{server.error}</div>
      )}
    </div>
  );
}
