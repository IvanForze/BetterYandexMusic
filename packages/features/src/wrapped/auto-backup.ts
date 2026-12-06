import type { PlatformBridge } from '@bym/platform';
import type { PlatformKind, WrappedBackupSaveResult } from '@bym/types';
import { signal } from '@preact/signals';
import { readDownloadDirectory } from '../track-downloader/state.ts';
import type { WrappedDatabase } from './db.ts';

export const WRAPPED_AUTO_BACKUP_ENABLED_KEY = 'ymWrappedAutoBackupEnabled';
export const WRAPPED_LAST_BACKUP_AT_KEY = 'ymWrappedLastBackupAt';
export const WRAPPED_BACKUP_INTERVAL_DAYS_KEY = 'ymWrappedBackupIntervalDays';
export const WRAPPED_BACKUP_SNOOZED_UNTIL_KEY = 'ymWrappedBackupReminderSnoozedUntil';

export const DAY_MS = 24 * 60 * 60 * 1000;
export const WRAPPED_BACKUP_INTERVAL_MS = DAY_MS;
export const WRAPPED_BACKUP_SUBFOLDER = 'WrappedBackups';
export const WRAPPED_BACKUP_MAX_FILES = 30;

export type WrappedBackupIntervalDays = 1 | 7 | 30;

export function isValidBackupIntervalDays(val: unknown): val is WrappedBackupIntervalDays {
  return val === 1 || val === 7 || val === 30;
}

export function readWrappedAutoBackupEnabled(): boolean {
  try {
    return localStorage.getItem(WRAPPED_AUTO_BACKUP_ENABLED_KEY) !== 'false';
  } catch {
    return true;
  }
}

export function saveWrappedAutoBackupEnabled(enabled: boolean): void {
  wrappedAutoBackupEnabledSignal.value = enabled;
  if (!enabled) {
    wrappedBackupReminderVisibleSignal.value = false;
  }
  try {
    localStorage.setItem(WRAPPED_AUTO_BACKUP_ENABLED_KEY, enabled ? 'true' : 'false');
  } catch {
    // Ignore storage errors
  }
}

export function readWrappedBackupIntervalDays(
  platformKind: PlatformKind = 'electron',
): WrappedBackupIntervalDays {
  try {
    const raw = localStorage.getItem(WRAPPED_BACKUP_INTERVAL_DAYS_KEY);
    if (raw) {
      const parsed = Number.parseInt(raw, 10);
      if (isValidBackupIntervalDays(parsed)) return parsed;
    }
  } catch {
    // Ignore storage errors
  }
  return platformKind === 'electron' ? 1 : 7;
}

export function saveWrappedBackupIntervalDays(days: WrappedBackupIntervalDays): void {
  wrappedBackupIntervalDaysSignal.value = days;
  try {
    localStorage.setItem(WRAPPED_BACKUP_INTERVAL_DAYS_KEY, String(days));
  } catch {
    // Ignore storage errors
  }
}

export function readWrappedLastBackupAt(): number | null {
  try {
    const raw = localStorage.getItem(WRAPPED_LAST_BACKUP_AT_KEY);
    if (!raw) return null;
    const parsed = Number.parseInt(raw, 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  } catch {
    return null;
  }
}

export function saveWrappedLastBackupAt(timestampMs: number): void {
  wrappedLastBackupAtSignal.value = timestampMs;
  wrappedBackupReminderVisibleSignal.value = false;
  try {
    localStorage.setItem(WRAPPED_LAST_BACKUP_AT_KEY, String(timestampMs));
    localStorage.removeItem(WRAPPED_BACKUP_SNOOZED_UNTIL_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function readBackupReminderSnoozedUntil(): number {
  try {
    const raw = localStorage.getItem(WRAPPED_BACKUP_SNOOZED_UNTIL_KEY);
    if (!raw) return 0;
    const parsed = Number.parseInt(raw, 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  } catch {
    return 0;
  }
}

export function snoozeBackupReminder(
  nowMs: number = Date.now(),
  durationMs: number = DAY_MS,
): void {
  wrappedBackupReminderVisibleSignal.value = false;
  try {
    localStorage.setItem(WRAPPED_BACKUP_SNOOZED_UNTIL_KEY, String(nowMs + durationMs));
  } catch {
    // Ignore storage errors
  }
}

export const wrappedAutoBackupEnabledSignal = signal<boolean>(readWrappedAutoBackupEnabled());
export const wrappedLastBackupAtSignal = signal<number | null>(readWrappedLastBackupAt());
export const wrappedBackupIntervalDaysSignal = signal<WrappedBackupIntervalDays>(1);
export const wrappedBackupReminderVisibleSignal = signal<boolean>(false);

export function isWrappedBackupDue(
  lastBackupMs: number | null,
  nowMs: number = Date.now(),
  intervalMs: number = WRAPPED_BACKUP_INTERVAL_MS,
): boolean {
  if (lastBackupMs === null) return true;
  return nowMs - lastBackupMs >= intervalMs;
}

export function formatWrappedBackupFileName(now: Date = new Date()): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `bym-wrapped-backup-${year}-${month}-${day}.json`;
}

export function formatLastBackupDate(timestampMs: number | null): string {
  if (timestampMs === null) return 'Ещё не создавался';
  try {
    return new Date(timestampMs).toLocaleString('ru-RU', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return new Date(timestampMs).toISOString();
  }
}

export interface RunWrappedBackupOptions {
  /** When true, writes even if listens are empty or interval has not elapsed (manual button) */
  force?: boolean;
  nowMs?: number;
}

export async function runWrappedBackup(
  db: WrappedDatabase,
  platform: PlatformBridge,
  options: RunWrappedBackupOptions = {},
): Promise<WrappedBackupSaveResult & { skipped?: boolean }> {
  if (platform.kind !== 'electron') {
    return { ok: false, error: 'Автобэкап доступен только в десктопной версии' };
  }

  const nowMs = options.nowMs ?? Date.now();
  const intervalMs = wrappedBackupIntervalDaysSignal.peek() * DAY_MS;
  if (!options.force) {
    if (!wrappedAutoBackupEnabledSignal.peek()) {
      return { ok: true, skipped: true };
    }
    if (!isWrappedBackupDue(wrappedLastBackupAtSignal.peek(), nowMs, intervalMs)) {
      return { ok: true, skipped: true };
    }
  }

  const jsonContent = await db.exportData('desktop');
  if (!options.force) {
    try {
      const parsed = JSON.parse(jsonContent) as { listens?: unknown[] };
      if (!Array.isArray(parsed.listens) || parsed.listens.length === 0) {
        return { ok: true, skipped: true };
      }
    } catch {
      return { ok: false, error: 'Не удалось прочитать экспортированную историю' };
    }
  }

  const customDownloadDir = readDownloadDirectory() || undefined;
  const fileName = formatWrappedBackupFileName(new Date(nowMs));
  const result = await platform.files.saveWrappedBackup({
    jsonContent,
    fileName,
    customDownloadDir,
    subFolder: WRAPPED_BACKUP_SUBFOLDER,
    maxFiles: WRAPPED_BACKUP_MAX_FILES,
  });

  if (result.ok) {
    saveWrappedLastBackupAt(nowMs);
  }

  return result;
}

/**
 * Checks whether the Web Extension should show the non-intrusive backup reminder toast.
 */
export async function shouldShowWebBackupReminder(
  db: WrappedDatabase,
  nowMs: number = Date.now(),
): Promise<boolean> {
  if (!wrappedAutoBackupEnabledSignal.peek()) return false;
  if (nowMs < readBackupReminderSnoozedUntil()) return false;

  const intervalMs = wrappedBackupIntervalDaysSignal.peek() * DAY_MS;
  if (!isWrappedBackupDue(wrappedLastBackupAtSignal.peek(), nowMs, intervalMs)) {
    return false;
  }

  try {
    const jsonContent = await db.exportData('web');
    const parsed = JSON.parse(jsonContent) as { listens?: unknown[] };
    return Array.isArray(parsed.listens) && parsed.listens.length > 0;
  } catch {
    return false;
  }
}

/**
 * Downloads a JSON backup of Local Wrapped listening history directly in the browser
 * and records the backup timestamp.
 */
export async function downloadWrappedBackupInBrowser(
  db: WrappedDatabase,
  nowMs: number = Date.now(),
): Promise<{ ok: boolean; fileName?: string; error?: string }> {
  try {
    const jsonContent = await db.exportData('web');
    const fileName = formatWrappedBackupFileName(new Date(nowMs));

    const blob = new Blob([jsonContent], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);

    saveWrappedLastBackupAt(nowMs);
    return { ok: true, fileName };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Не удалось скачать бэкап истории',
    };
  }
}
