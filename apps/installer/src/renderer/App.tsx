import { useCallback, useEffect, useState } from 'preact/hooks';
import type { InstallerStatus } from '../env.d.ts';

export function App() {
  const [status, setStatus] = useState<InstallerStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [logs, setLogs] = useState<string[]>(['Готов к установке BetterYandexMusic.']);

  const appendLog = useCallback((line: string) => {
    setLogs((prev) => [...prev, line]);
  }, []);

  const refreshStatus = useCallback(async () => {
    const next = await window.bymInstaller.getStatus();
    setStatus(next);
  }, []);

  useEffect(() => {
    void refreshStatus();
    return window.bymInstaller.onLog(appendLog);
  }, [appendLog, refreshStatus]);

  const runAction = async (mode: 'install' | 'uninstall') => {
    setBusy(true);
    setLogs([]);
    try {
      if (mode === 'install') {
        await window.bymInstaller.install();
      } else {
        await window.bymInstaller.uninstall();
      }
      await refreshStatus();
    } catch (err) {
      appendLog(`Ошибка: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div class="window">
      <div class="titlebar">
        <div class="brand">
          <h1 class="brand-title">BetterYandexMusic</h1>
          <span class="brand-badge">v{status?.version ?? '1.4.1'}</span>
        </div>
        <button
          type="button"
          class="close-btn"
          aria-label="Закрыть"
          onClick={() => window.bymInstaller.close()}
        >
          ×
        </button>
      </div>

      <div class="status-box">
        <div>
          Яндекс Музыка: <strong>{status?.resourcesDir ? 'Найдена' : 'Не найдена'}</strong>
          {status?.isPatched ? ' · Патч установлен' : ''}
        </div>
        {status?.resourcesDir && <div class="status-path">{status.resourcesDir}</div>}
      </div>

      <div class="actions">
        <button
          type="button"
          class="btn btn-primary"
          disabled={busy || !status?.resourcesDir}
          onClick={() => void runAction('install')}
        >
          {busy ? 'Выполняется...' : status?.isPatched ? 'Переустановить патч' : 'Установить патч'}
        </button>
        <button
          type="button"
          class="btn btn-secondary"
          disabled={busy || !status?.isPatched}
          onClick={() => void runAction('uninstall')}
        >
          Удалить патч
        </button>
      </div>

      <div class="log-box" role="log" aria-live="polite">
        {logs.map((line, idx) => (
          <div class="log-line" key={`${idx}-${line.slice(0, 16)}`}>
            {line}
          </div>
        ))}
      </div>
    </div>
  );
}
