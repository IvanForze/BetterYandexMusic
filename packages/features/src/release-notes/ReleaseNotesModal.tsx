import type { PlatformKind } from '@bym/types';
import { signal } from '@preact/signals';
import { useEffect, useState } from 'preact/hooks';
import { BYM_RELEASES, BYM_VERSION, GITHUB_REPO, type UpdateInfo } from './data.ts';

export const releaseModalOpenSignal = signal<boolean>(false);
export const updateInfoSignal = signal<UpdateInfo | null>(null);
export const updateToastVisibleSignal = signal<boolean>(false);
export const currentPathnameSignal = signal<string>('/');

function isMainHomePath(pathname: string): boolean {
  const normalized = pathname.replace(/\/+$/, '');
  return normalized === '' || normalized === '/home';
}

function DownloadIcon({ size }: { size: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="2"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
      <polyline points="7 10 12 15 17 10" />
      <line x1="12" y1="15" x2="12" y2="3" />
    </svg>
  );
}

export interface ReleaseNotesUiProps {
  platformKind: PlatformKind;
  onManualCheck: () => Promise<UpdateInfo | null>;
  onDismissToast: (version: string) => void;
}

export function ReleaseNotesUi({
  platformKind,
  onManualCheck,
  onDismissToast,
}: ReleaseNotesUiProps) {
  const isModalOpen = releaseModalOpenSignal.value;
  const updateInfo = updateInfoSignal.value;
  const showToast = updateToastVisibleSignal.value && Boolean(updateInfo?.hasUpdate);
  const pathname = currentPathnameSignal.value;
  const [checkBtnLabel, setCheckBtnLabel] = useState('Проверить обновления');
  const [checking, setChecking] = useState(false);

  useEffect(() => {
    if (!isModalOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        releaseModalOpenSignal.value = false;
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [isModalOpen]);

  const handleCheck = async () => {
    setChecking(true);
    setCheckBtnLabel('Проверка...');
    const res = await onManualCheck();
    setChecking(false);
    setCheckBtnLabel(
      res?.hasUpdate ? `Доступна v${res.latestVersion}!` : 'У вас последняя версия!',
    );
    setTimeout(() => {
      setCheckBtnLabel('Проверить обновления');
    }, 3000);
  };

  const showWebPill = platformKind === 'extension' && isMainHomePath(pathname);

  return (
    <>
      {showWebPill && (
        <button
          type="button"
          class="bym-version-btn bym-version-btn-web"
          title={
            updateInfo?.hasUpdate
              ? `BetterYandexMusic: Доступно обновление до v${updateInfo.latestVersion}!`
              : `BetterYandexMusic v${BYM_VERSION} — Что нового?`
          }
          onClick={() => {
            releaseModalOpenSignal.value = true;
          }}
        >
          <span>BYM {BYM_VERSION}</span>
          {updateInfo?.hasUpdate && <span class="bym-version-update-dot" />}
        </button>
      )}

      {showToast && updateInfo && (
        <output class="bym-update-toast" aria-live="polite">
          <div class="bym-update-toast-icon">
            <DownloadIcon size={15} />
          </div>
          <div class="bym-update-toast-content">
            <div class="bym-update-toast-title">
              Доступно обновление BYM v{updateInfo.latestVersion}!
            </div>
            <div class="bym-update-toast-sub">У вас установлена версия v{BYM_VERSION}</div>
          </div>
          <button
            type="button"
            class="bym-update-toast-btn"
            onClick={() => {
              updateToastVisibleSignal.value = false;
              releaseModalOpenSignal.value = true;
            }}
          >
            Что нового
          </button>
          <button
            type="button"
            class="bym-update-toast-close"
            aria-label="Закрыть"
            onClick={() => onDismissToast(updateInfo.latestVersion)}
          >
            ✕
          </button>
        </output>
      )}

      {isModalOpen && (
        <div
          class="bym-rn-overlay"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              releaseModalOpenSignal.value = false;
            }
          }}
          onKeyDown={() => {}}
        >
          <dialog open class="bym-rn-modal" aria-labelledby="bym-rn-dialog-title">
            <div class="bym-rn-header">
              <div class="bym-rn-title-wrap">
                <h2 class="bym-rn-title" id="bym-rn-dialog-title">
                  Что нового?
                </h2>
                <span class="bym-rn-badge">BetterYandexMusic v{BYM_VERSION}</span>
              </div>
              <button
                type="button"
                class="bym-rn-close-btn"
                aria-label="Закрыть"
                onClick={() => {
                  releaseModalOpenSignal.value = false;
                }}
              >
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  aria-hidden="true"
                >
                  <line x1="18" y1="6" x2="6" y2="18" />
                  <line x1="6" y1="6" x2="18" y2="18" />
                </svg>
              </button>
            </div>

            <div class="bym-rn-body">
              {updateInfo?.hasUpdate && (
                <div class="bym-rn-update-banner">
                  <div class="bym-rn-update-banner-header">
                    <div class="bym-rn-update-badge-icon">
                      <DownloadIcon size={18} />
                    </div>
                    <div class="bym-rn-update-banner-info">
                      <div class="bym-rn-update-banner-title">
                        Доступна новая версия <strong>v{updateInfo.latestVersion}</strong>!
                      </div>
                      <div class="bym-rn-update-banner-desc">
                        У вас v{BYM_VERSION}. Ознакомьтесь с изменениями или загрузите релиз.
                      </div>
                    </div>
                  </div>
                  <a
                    href={updateInfo.htmlUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    class="bym-rn-update-banner-link"
                  >
                    <span>Скачать</span>
                    <svg
                      width="14"
                      height="14"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      stroke-width="2"
                      stroke-linecap="round"
                      stroke-linejoin="round"
                      aria-hidden="true"
                    >
                      <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
                      <polyline points="15 3 21 3 21 9" />
                      <line x1="10" y1="14" x2="21" y2="3" />
                    </svg>
                  </a>
                </div>
              )}

              {BYM_RELEASES.map((rel, idx) => (
                <div key={rel.version}>
                  <div class="bym-rn-entry">
                    <div class="bym-rn-version-row">
                      <span class="bym-rn-version">{rel.version}</span>
                      {rel.version === BYM_VERSION && <span class="bym-rn-curr-tag">Текущая</span>}
                    </div>
                    <div class="bym-rn-date">{rel.date}</div>
                    <ul class="bym-rn-list">
                      {rel.changes.map((item) => (
                        <li key={item.slice(0, 32)}>{item}</li>
                      ))}
                    </ul>
                  </div>
                  {idx < BYM_RELEASES.length - 1 && <div class="bym-rn-divider" />}
                </div>
              ))}
            </div>

            <div class="bym-rn-footer">
              <button
                type="button"
                class="bym-rn-check-btn"
                disabled={checking}
                onClick={() => void handleCheck()}
              >
                {checkBtnLabel}
              </button>
              <a
                href={`https://github.com/${GITHUB_REPO}`}
                target="_blank"
                rel="noopener noreferrer"
                class="bym-rn-github-link"
              >
                <svg
                  width="15"
                  height="15"
                  viewBox="0 0 24 24"
                  fill="currentColor"
                  aria-hidden="true"
                >
                  <path d="M12 0C5.37 0 0 5.37 0 12c0 5.31 3.435 9.795 8.205 11.385.6.105.825-.255.825-.57 0-.285-.015-1.23-.015-2.235-3.015.555-3.795-.735-4.035-1.41-.135-.345-.72-1.41-1.23-1.695-.42-.225-1.02-.78-.015-.795.945-.015 1.62.87 1.845 1.23 1.08 1.815 2.805 1.305 3.495.99.105-.78.42-1.305.765-1.605-2.67-.3-5.46-1.335-5.46-5.925 0-1.305.465-2.385 1.23-3.225-.12-.3-.54-1.53.12-3.18 0 1.005-.315 3.3 1.23.96-.27 1.98-.405 3-.405s2.04.135 3 .405c2.295-1.56 3.3-1.23 3.3-1.23.66 1.65.24 2.88.12 3.18.765.84 1.23 1.905 1.23 3.225 0 4.605-2.805 5.625-5.475 5.925.435.375.81 1.095.81 2.22 0 1.605-.015 2.895-.015 3.3 0 .315.225.69.825.57A12.02 12.02 0 0024 12c0-6.63-5.37-12-12-12z" />
                </svg>
                <span>GitHub</span>
              </a>
            </div>
          </dialog>
        </div>
      )}
    </>
  );
}
