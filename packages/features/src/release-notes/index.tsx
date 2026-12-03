import { SettingsButton, injectStyle, mountPreact } from '@bym/ui';
import { YM_SELECTORS } from '@bym/ym-bridge';
import { render } from 'preact';
import type { BymFeature } from '../registry.ts';
import {
  ReleaseNotesUi,
  currentPathnameSignal,
  releaseModalOpenSignal,
  updateInfoSignal,
  updateToastVisibleSignal,
} from './ReleaseNotesModal.tsx';
import { checkBymUpdates } from './checker.ts';
import { BYM_VERSION } from './data.ts';
import releaseNotesCss from './release-notes.css?inline';

const STYLE_ID = 'bym-release-notes-styles';
const UI_ROOT_ID = 'bym-release-notes-ui-root';
const DESKTOP_BTN_HOST_ID = 'bym-desktop-version-btn-host';
const TOAST_AUTO_HIDE_MS = 12_000;

function InfoIcon() {
  return (
    <svg
      width="13"
      height="13"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="2.5"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="10" />
      <line x1="12" y1="16" x2="12" y2="12" />
      <line x1="12" y1="8" x2="12.01" y2="8" />
    </svg>
  );
}

function DesktopVersionButton({
  nativeBtnClass,
  nativeInnerClass,
}: {
  nativeBtnClass: string;
  nativeInnerClass: string;
}) {
  const updateInfo = updateInfoSignal.value;
  const hasUpdate = Boolean(updateInfo?.hasUpdate);

  return (
    <button
      type="button"
      class={`${nativeBtnClass} bym-version-btn bym-version-btn-desktop`.trim()}
      aria-label={`Версия BetterYandexMusic: ${BYM_VERSION}`}
      title={
        hasUpdate && updateInfo
          ? `BetterYandexMusic: Доступно обновление до v${updateInfo.latestVersion}!`
          : `BetterYandexMusic v${BYM_VERSION} — Что нового?`
      }
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        releaseModalOpenSignal.value = true;
      }}
    >
      <div class={nativeInnerClass}>
        BYM {BYM_VERSION}
        {hasUpdate && <span class="bym-version-update-dot" />}
      </div>
    </button>
  );
}

/**
 * Release Notes modal, GitHub Releases update checker, update toast,
 * settings header action ("Что нового"), and desktop/web version pill.
 */
export const releaseNotesFeature: BymFeature = {
  id: 'release-notes',
  name: 'Что нового и обновления',
  description: 'История релизов и автоматическая проверка обновлений на GitHub',
  init(ctx) {
    const removeCss = injectStyle(STYLE_ID, releaseNotesCss);
    let toastAutoHideTimer: ReturnType<typeof setTimeout> | null = null;
    let desktopHost: HTMLSpanElement | null = null;
    let disposed = false;

    const triggerToastIfNeeded = (version: string) => {
      const dismissKey = `bym_update_toast_dismissed_${version}`;
      try {
        if (sessionStorage.getItem(dismissKey)) return;
      } catch {
        // Ignore sessionStorage errors
      }
      updateToastVisibleSignal.value = true;
      if (toastAutoHideTimer) clearTimeout(toastAutoHideTimer);
      toastAutoHideTimer = setTimeout(() => {
        updateToastVisibleSignal.value = false;
        toastAutoHideTimer = null;
      }, TOAST_AUTO_HIDE_MS);
    };

    const runUpdateCheck = async (force: boolean) => {
      const info = await checkBymUpdates(ctx.platform, force);
      if (disposed || !info) return info;
      updateInfoSignal.value = info;
      if (info.hasUpdate) {
        triggerToastIfNeeded(info.latestVersion);
      }
      return info;
    };

    const handleDismissToast = (version: string) => {
      updateToastVisibleSignal.value = false;
      try {
        sessionStorage.setItem(`bym_update_toast_dismissed_${version}`, '1');
      } catch {
        // Ignore sessionStorage errors
      }
    };

    const unmountUi = mountPreact(
      UI_ROOT_ID,
      <ReleaseNotesUi
        platformKind={ctx.platformKind}
        onManualCheck={() => runUpdateCheck(true)}
        onDismissToast={handleDismissToast}
      />,
    );

    const stopRouteWatch = ctx.dom.onRouteChange((pathname) => {
      currentPathnameSignal.value = pathname;
    });

    // In Electron Desktop, mount inline BYM pill directly before YM's native release notes button
    const mountDesktopButton = (nativeBtn: Element) => {
      const parent = nativeBtn.parentElement;
      if (!parent) return;
      parent.classList.add('bym-version-container-flex');

      const nativeBtnClass = Array.from(nativeBtn.classList)
        .filter((c) => !c.includes('withReleaseNotes') && !c.includes('RELEASE_NOTES'))
        .join(' ');
      const nativeInnerClass = nativeBtn.querySelector('div')?.className ?? '';

      if (!desktopHost || !document.contains(desktopHost)) {
        document.getElementById(DESKTOP_BTN_HOST_ID)?.remove();
        desktopHost = document.createElement('span');
        desktopHost.id = DESKTOP_BTN_HOST_ID;
        parent.insertBefore(desktopHost, nativeBtn);
      }

      render(
        <DesktopVersionButton
          nativeBtnClass={nativeBtnClass}
          nativeInnerClass={nativeInnerClass}
        />,
        desktopHost,
      );
    };

    const stopDesktopBtnWatch = ctx.dom.onElement(
      YM_SELECTORS.releaseNotesButton,
      mountDesktopButton,
    );

    // Register "Что нового (v1.4.1)" pill in the Settings section header
    const unregisterHeaderAction = ctx.registerSettingsHeaderAction({
      id: 'release-notes-whats-new',
      groupId: 'general',
      order: 10,
      render: () => (
        <SettingsButton
          variant="pill"
          onClick={() => {
            releaseModalOpenSignal.value = true;
          }}
        >
          <InfoIcon />
          <span>Что нового (v{BYM_VERSION})</span>
        </SettingsButton>
      ),
    });

    // Background update check on startup
    void runUpdateCheck(false);

    return () => {
      disposed = true;
      if (toastAutoHideTimer) clearTimeout(toastAutoHideTimer);
      releaseModalOpenSignal.value = false;
      updateToastVisibleSignal.value = false;
      unregisterHeaderAction();
      stopDesktopBtnWatch();
      stopRouteWatch();
      if (desktopHost) {
        render(null, desktopHost);
        desktopHost.remove();
        desktopHost = null;
      }
      unmountUi();
      removeCss();
    };
  },
};
