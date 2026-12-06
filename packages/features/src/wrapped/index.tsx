import type { PlatformBridge } from '@bym/platform';
import type { PlatformKind } from '@bym/types';
import { SettingsButton, SettingsSelect, SettingsSwitch, injectStyle, mountPreact } from '@bym/ui';
import { useState } from 'preact/hooks';
import type { BymFeature } from '../registry.ts';
import { readDownloadDirectory } from '../track-downloader/state.ts';
import { BackupReminderToast } from './BackupReminderToast.tsx';
import { WrappedModal } from './WrappedModal.tsx';
import {
  WRAPPED_BACKUP_SUBFOLDER,
  type WrappedBackupIntervalDays,
  downloadWrappedBackupInBrowser,
  formatLastBackupDate,
  isValidBackupIntervalDays,
  readWrappedBackupIntervalDays,
  runWrappedBackup,
  saveWrappedAutoBackupEnabled,
  saveWrappedBackupIntervalDays,
  shouldShowWebBackupReminder,
  wrappedAutoBackupEnabledSignal,
  wrappedBackupIntervalDaysSignal,
  wrappedBackupReminderVisibleSignal,
  wrappedLastBackupAtSignal,
} from './auto-backup.ts';
import { WrappedDatabase } from './db.ts';
import { openWrappedModal, wrappedDataVersionSignal, wrappedOpenSignal } from './state.ts';
import { startWrappedTracker } from './tracker.ts';
import wrappedCss from './wrapped.css?inline';

const STYLE_ID = 'bym-wrapped-styles';
const MOUNT_ID = 'bym-wrapped-modal-root';
const TOAST_MOUNT_ID = 'bym-wrapped-backup-toast-root';
const AUTO_BACKUP_STARTUP_DELAY_MS = 4_000;

const INTERVAL_OPTIONS = [
  { value: '1', label: 'Раз в день' },
  { value: '7', label: 'Раз в неделю' },
  { value: '30', label: 'Раз в месяц' },
] as const;

function WrappedNavbarIcon() {
  return (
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
      <path d="M18 20V10M12 20V4M6 20v-6" />
    </svg>
  );
}

function WrappedAutoBackupToggle({ platformKind }: { platformKind: PlatformKind }) {
  return (
    <SettingsSwitch
      checked={wrappedAutoBackupEnabledSignal.value}
      ariaLabel={
        platformKind === 'electron'
          ? 'Включить автобэкап истории прослушиваний'
          : 'Включить напоминание о бэкапе истории прослушиваний'
      }
      onChange={(enabled) => saveWrappedAutoBackupEnabled(enabled)}
    />
  );
}

function WrappedAutoBackupControls({
  db,
  platform,
}: {
  db: WrappedDatabase;
  platform: PlatformBridge;
}) {
  const lastBackupAt = wrappedLastBackupAtSignal.value;
  const intervalDays = wrappedBackupIntervalDaysSignal.value;
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const isElectron = platform.kind === 'electron';

  const handleManualBackup = async () => {
    setBusy(true);
    setNotice(null);
    try {
      const res = isElectron
        ? await runWrappedBackup(db, platform, { force: true })
        : await downloadWrappedBackupInBrowser(db);
      if (res.ok) {
        setNotice({
          kind: 'ok',
          text: `Сохранено: ${res.fileName ?? 'bym-wrapped-backup.json'}`,
        });
      } else {
        setNotice({ kind: 'err', text: res.error ?? 'Ошибка сохранения бэкапа' });
      }
    } catch (err) {
      setNotice({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Ошибка сохранения бэкапа',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleOpenBackupFolder = async () => {
    const baseDir = readDownloadDirectory() || (await platform.files.getDefaultDownloadDir());
    if (!baseDir) return;
    const sep = baseDir.includes('\\') ? '\\' : '/';
    const subPath = `${baseDir.replace(/[\\/]+$/, '')}${sep}${WRAPPED_BACKUP_SUBFOLDER}`;
    const res = await platform.files.openDirectory(subPath);
    if (!res.ok) {
      await platform.files.openDirectory(baseDir);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginTop: '8px' }}>
      <div style={{ fontSize: '12px', color: 'var(--bym-text-secondary, rgba(255,255,255,0.65))' }}>
        Последний бэкап: {formatLastBackupDate(lastBackupAt)}
      </div>
      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
        <SettingsSelect
          value={String(intervalDays)}
          ariaLabel="Периодичность бэкапа истории"
          options={[...INTERVAL_OPTIONS]}
          onChange={(val) => {
            const parsed = Number.parseInt(val, 10);
            if (isValidBackupIntervalDays(parsed)) {
              saveWrappedBackupIntervalDays(parsed as WrappedBackupIntervalDays);
            }
          }}
        />
        <SettingsButton disabled={busy} onClick={() => void handleManualBackup()}>
          {busy ? 'Сохранение...' : isElectron ? 'Сделать бэкап сейчас' : 'Скачать бэкап сейчас'}
        </SettingsButton>
        {isElectron && (
          <SettingsButton onClick={() => void handleOpenBackupFolder()}>
            Открыть папку
          </SettingsButton>
        )}
      </div>
      {notice && (
        <div
          style={{
            fontSize: '12px',
            color: notice.kind === 'ok' ? '#10b981' : '#ef4444',
          }}
        >
          {notice.text}
        </div>
      )}
    </div>
  );
}

/**
 * Local Wrapped feature:
 * - Tracks real active listening sessions into IndexedDB (`BetterYandexMusic_WrappedDB` v1, 1:1 legacy schema)
 * - Registers the "Wrapped" button in Yandex Music's left sidebar
 * - Displays an interactive dashboard (7 tabs, SVG charts, 53-week heatmap, JSON export/import)
 *   and 5 animated "Итоги в Историях" slides with Sonata soundtrack playback
 * - Automatic periodic backups on Electron Desktop and reminder toast on Chrome Extension
 */
export const wrappedFeature: BymFeature = {
  id: 'wrapped',
  name: 'Local Wrapped',
  description: 'Локальная статистика прослушиваний, карта активности и Итоги в Историях',
  init(ctx) {
    const removeCss = injectStyle(STYLE_ID, wrappedCss);
    const db = new WrappedDatabase();

    wrappedBackupIntervalDaysSignal.value = readWrappedBackupIntervalDays(ctx.platformKind);

    const stopTracker = startWrappedTracker(db, () => {
      wrappedDataVersionSignal.value++;
    });

    const unregisterNavbar = ctx.registerNavbarItem({
      id: 'bym-wrapped-btn',
      label: 'Wrapped',
      title: 'Локальная статистика',
      order: 35,
      renderIcon: () => <WrappedNavbarIcon />,
      onClick: () => openWrappedModal(),
    });

    const unmountModal = mountPreact(
      MOUNT_ID,
      <WrappedModal db={db} platformKind={ctx.platformKind} />,
    );

    const unmountToast =
      ctx.platformKind === 'extension'
        ? mountPreact(TOAST_MOUNT_ID, <BackupReminderToast db={db} />)
        : () => {};

    const unregisterBackupSetting = ctx.registerSettingsItem({
      id: 'wrapped-auto-backup',
      groupId: 'general',
      order: 68,
      title:
        ctx.platformKind === 'electron'
          ? 'Автобэкап истории прослушиваний'
          : 'Напоминание о бэкапе истории',
      description:
        ctx.platformKind === 'electron'
          ? 'Автоматически сохраняет резервную копию Local Wrapped в подпапку WrappedBackups внутри папки скачивания треков'
          : 'Показывает ненавязчивое уведомление в углу экрана, чтобы сохранить резервную копию Local Wrapped в JSON',
      render: () => <WrappedAutoBackupControls db={db} platform={ctx.platform} />,
      renderRight: () => <WrappedAutoBackupToggle platformKind={ctx.platformKind} />,
    });

    let backupTimer: ReturnType<typeof setTimeout> | null = setTimeout(() => {
      backupTimer = null;
      if (ctx.platformKind === 'electron') {
        void runWrappedBackup(db, ctx.platform).catch(() => {});
      } else {
        void shouldShowWebBackupReminder(db)
          .then((shouldShow) => {
            if (shouldShow) {
              wrappedBackupReminderVisibleSignal.value = true;
            }
          })
          .catch(() => {});
      }
    }, AUTO_BACKUP_STARTUP_DELAY_MS);

    return () => {
      if (backupTimer !== null) clearTimeout(backupTimer);
      wrappedBackupReminderVisibleSignal.value = false;
      unregisterBackupSetting();
      stopTracker();
      unregisterNavbar();
      unmountToast();
      unmountModal();
      wrappedOpenSignal.value = false;
      removeCss();
    };
  },
};
