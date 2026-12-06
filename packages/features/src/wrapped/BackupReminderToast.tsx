import { useState } from 'preact/hooks';
import {
  downloadWrappedBackupInBrowser,
  formatLastBackupDate,
  snoozeBackupReminder,
  wrappedBackupReminderVisibleSignal,
  wrappedLastBackupAtSignal,
} from './auto-backup.ts';
import type { WrappedDatabase } from './db.ts';

function DownloadIcon() {
  return (
    <svg
      width="15"
      height="15"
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

export function BackupReminderToast({ db }: { db: WrappedDatabase }) {
  const visible = wrappedBackupReminderVisibleSignal.value;
  const lastBackupAt = wrappedLastBackupAtSignal.value;
  const [saving, setSaving] = useState(false);

  if (!visible) return null;

  const handleDownload = async () => {
    if (saving) return;
    setSaving(true);
    try {
      await downloadWrappedBackupInBrowser(db);
    } finally {
      setSaving(false);
    }
  };

  return (
    <output class="bym-wrapped-backup-toast" aria-live="polite">
      <div class="bym-wrapped-backup-toast-icon">
        <DownloadIcon />
      </div>
      <div class="bym-wrapped-backup-toast-content">
        <div class="bym-wrapped-backup-toast-title">Сохраните историю Local Wrapped</div>
        <div class="bym-wrapped-backup-toast-sub">
          {lastBackupAt
            ? `Последний бэкап: ${formatLastBackupDate(lastBackupAt)}`
            : 'Резервная копия ещё не сохранялась'}
        </div>
      </div>
      <button
        type="button"
        class="bym-wrapped-backup-toast-btn"
        disabled={saving}
        onClick={() => void handleDownload()}
      >
        {saving ? '…' : 'Скачать'}
      </button>
      <button
        type="button"
        class="bym-wrapped-backup-toast-close"
        title="Напомнить позже"
        aria-label="Напомнить позже"
        onClick={() => snoozeBackupReminder()}
      >
        ✕
      </button>
    </output>
  );
}
