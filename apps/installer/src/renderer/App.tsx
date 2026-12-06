import { useCallback, useEffect, useRef, useState } from 'preact/hooks';

const GITHUB_URL = 'https://github.com/IvanForze/BetterYandexMusic';

const EULA_TEXT = `PolyForm Noncommercial License 1.0.0

https://polyformproject.org/licenses/noncommercial/1.0.0

## Acceptance
In order to get any license under these terms, you must agree to them as both strict obligations and conditions to all your licenses.

## Copyright License
The licensor grants you a copyright license for the software to do everything you might do with the software that would otherwise infringe the licensor's copyright in it for any permitted purpose. However, you may only distribute the software according to Distribution License and make changes or new works based on the software according to Changes and New Works License.

## Distribution License
The licensor grants you an additional copyright license to distribute copies of the software. Your license to distribute covers distributing the software with changes and new works permitted by Changes and New Works License.

## Notices
You must ensure that anyone who gets a copy of any part of the software from you also gets a copy of these terms or the URL for them above, as well as copies of any plain-text lines beginning with \`Required Notice:\` that the licensor provided with the software.

## Changes and New Works License
The licensor grants you an additional copyright license to make changes and new works based on the software for any permitted purpose.

## Patent License
The licensor grants you a patent license for the software that covers patent claims the licensor can license, or becomes able to license, that you would infringe by using the software.

## Noncommercial Purposes
Any noncommercial purpose is a permitted purpose.

## Personal Uses
Personal use for research, experiment, and testing for the benefit of public knowledge, personal study, private entertainment, hobby projects, amateur pursuits, or religious observance, without any anticipated commercial application, is use for a permitted purpose.

## Noncommercial Organizations
Use by any charitable organization, educational institution, public research organization, public safety or health organization, environmental protection organization, or government institution is use for a permitted purpose regardless of the source of funding or obligations resulting from the funding.

## No Liability
As far as the law allows, the software comes as is, without any warranty or condition, and the licensor will not be liable to you for any damages arising out of these terms or the use or nature of the software, under any kind of legal claim.`;

type StepView = 'eula' | 'install';
type ActionResult = 'idle' | 'running' | 'success' | 'error';

export function App() {
  const [view, setView] = useState<StepView>('eula');
  const [eulaAccepted, setEulaAccepted] = useState(false);
  const [version, setVersion] = useState('1.4.1');
  const [installState, setInstallState] = useState<ActionResult>('idle');
  const [uninstallState, setUninstallState] = useState<ActionResult>('idle');
  const [logs, setLogs] = useState<string[]>(['Готов к работе. Нажмите "Установить"...']);

  const terminalContainerRef = useRef<HTMLDivElement>(null);

  const appendLog = useCallback((line: string) => {
    setLogs((prev) => [...prev, line]);
  }, []);

  useEffect(() => {
    void window.bymInstaller
      .getStatus()
      .then((status) => {
        if (status?.version) setVersion(status.version);
      })
      .catch(() => {});

    return window.bymInstaller.onLog((msg) => {
      appendLog(`> ${msg}`);
    });
  }, [appendLog]);

  useEffect(() => {
    const container = terminalContainerRef.current;
    if (container && logs.length > 0) {
      container.scrollTop = container.scrollHeight;
    }
  }, [logs.length]);

  const isRunning = installState === 'running' || uninstallState === 'running';

  const handleInstall = async () => {
    setUninstallState('idle');
    setInstallState('running');
    setLogs(['> Запуск установки...']);

    try {
      await window.bymInstaller.install();
      setInstallState('success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      appendLog(`> [КРИТИЧЕСКАЯ ОШИБКА]: ${msg}`);
      setInstallState('error');
    }
  };

  const handleUninstall = async () => {
    setInstallState('idle');
    setUninstallState('running');
    setLogs(['> Запуск удаления...']);

    try {
      await window.bymInstaller.uninstall();
      setUninstallState('success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      appendLog(`> [КРИТИЧЕСКАЯ ОШИБКА]: ${msg}`);
      setUninstallState('error');
    }
  };

  const installBtnLabel =
    installState === 'running'
      ? 'Установка...'
      : installState === 'success'
        ? '✓ Готово!'
        : installState === 'error'
          ? 'Ошибка — попробуйте снова'
          : 'Установить';

  const uninstallBtnLabel =
    uninstallState === 'running'
      ? 'Удаление...'
      : uninstallState === 'success'
        ? '✓ Удалено!'
        : uninstallState === 'error'
          ? 'Ошибка — попробуйте снова'
          : 'Удалить мод';

  const installBtnClass = [
    'btn',
    'primary',
    installState === 'success' ? 'btn-install-success' : '',
    installState === 'error' ? 'btn-install-error' : '',
  ]
    .filter(Boolean)
    .join(' ');

  const uninstallBtnClass = [
    'btn',
    'secondary',
    uninstallState === 'success' ? 'btn-uninstall-success' : '',
    uninstallState === 'error' ? 'btn-uninstall-error' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <>
      <div class="drag-bar">
        <button
          type="button"
          class="github-icon"
          title="View on GitHub"
          aria-label="Открыть проект на GitHub"
          onClick={() => void window.bymInstaller.openUrl(GITHUB_URL)}
        >
          <svg height="24" viewBox="0 0 16 16" width="24" aria-hidden="true" fill="currentColor">
            <path
              fill-rule="evenodd"
              d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z"
            />
          </svg>
        </button>

        <button
          type="button"
          class="close-icon"
          title="Закрыть"
          aria-label="Закрыть"
          onClick={() => window.bymInstaller.close()}
        >
          <svg height="24" viewBox="0 0 24 24" width="24" aria-hidden="true" fill="currentColor">
            <path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z" />
          </svg>
        </button>
      </div>

      {view === 'eula' ? (
        <div class="container view-active" key="eula">
          <div class="header header-compact">
            <h1>Лицензионное соглашение</h1>
            <p class="subtitle">End-User License Agreement</p>
          </div>

          <div class="eula-box">{EULA_TEXT}</div>

          <label class="eula-checkbox-container">
            <input
              type="checkbox"
              checked={eulaAccepted}
              onChange={(e) => setEulaAccepted(e.currentTarget.checked)}
            />
            Я принимаю условия лицензионного соглашения
          </label>

          <div class="action-box action-box-eula">
            <button
              type="button"
              class="btn primary"
              disabled={!eulaAccepted}
              onClick={() => setView('install')}
            >
              Продолжить
            </button>
          </div>
        </div>
      ) : (
        <div class="container view-active" key="install">
          <div class="header">
            <h1>BetterYandexMusic</h1>
            <p class="subtitle">Установщик мода для Яндекс Музыки</p>
          </div>

          <div class="action-box">
            <button
              type="button"
              class={installBtnClass}
              disabled={isRunning || installState === 'success'}
              onClick={() => void handleInstall()}
            >
              {installBtnLabel}
            </button>
            <button
              type="button"
              class={uninstallBtnClass}
              disabled={isRunning || uninstallState === 'success'}
              onClick={() => void handleUninstall()}
            >
              {uninstallBtnLabel}
            </button>
          </div>

          <div class="terminal-container" ref={terminalContainerRef}>
            <div class="terminal" role="log" aria-live="polite">
              {logs.map((line, idx) => (
                <div key={`${idx}-${line.slice(0, 20)}`}>{line}</div>
              ))}
            </div>
          </div>
        </div>
      )}

      <div class="app-version">v{version}</div>
    </>
  );
}
