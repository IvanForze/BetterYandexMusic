import type { PlatformBridge } from '@bym/platform';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DAY_MS,
  WRAPPED_AUTO_BACKUP_ENABLED_KEY,
  WRAPPED_BACKUP_INTERVAL_MS,
  WRAPPED_LAST_BACKUP_AT_KEY,
  formatWrappedBackupFileName,
  isWrappedBackupDue,
  runWrappedBackup,
  saveWrappedAutoBackupEnabled,
  saveWrappedBackupIntervalDays,
  shouldShowWebBackupReminder,
  snoozeBackupReminder,
  wrappedLastBackupAtSignal,
} from './auto-backup.ts';
import type { WrappedDatabase } from './db.ts';

function createMockElectronPlatform(saveSpy: ReturnType<typeof vi.fn>): PlatformBridge {
  return {
    kind: 'electron',
    storage: {
      get: async (_k, fallback) => fallback,
      set: async () => {},
      remove: async () => {},
    },
    net: { fetch: async () => ({ ok: true, status: 200, body: '' }) },
    files: {
      selectDirectory: async () => ({ canceled: true }),
      showSaveDialog: async () => ({ canceled: true }),
      getDefaultDownloadDir: async () => '/Downloads/BetterYandexMusic',
      openDirectory: async () => ({ ok: true }),
      downloadTrackNative: async () => ({ ok: false }),
      saveWrappedBackup: saveSpy,
    },
    auth: { getYmOAuthToken: async () => null },
    sync: {
      connect: async (serverUrl, roomId) => ({ status: 'connected', roomId, serverUrl }),
      disconnect: async () => {},
      emitState: async () => true,
      setControlMode: async () => true,
      getStatus: async () => ({ status: 'disconnected', roomId: null, serverUrl: null }),
      startLocalServer: async () => ({ status: 'stopped' }),
      stopLocalServer: async () => ({ status: 'stopped' }),
      getLocalServerStatus: async () => ({ status: 'stopped' }),
    },
    getAppInfo: async () => ({ version: '1.4.1', platform: 'electron' }),
    emit: () => {},
    on: () => () => {},
    dispose: () => {},
  };
}

describe('Wrapped daily auto-backup', () => {
  beforeEach(() => {
    localStorage.clear();
    saveWrappedAutoBackupEnabled(true);
    saveWrappedBackupIntervalDays(1);
    wrappedLastBackupAtSignal.value = null;
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('computes 24h due check and daily filename accurately', () => {
    const now = new Date(2026, 11, 6, 18, 0, 0).getTime();
    expect(isWrappedBackupDue(null, now)).toBe(true);
    expect(isWrappedBackupDue(now - WRAPPED_BACKUP_INTERVAL_MS + 60_000, now)).toBe(false);
    expect(isWrappedBackupDue(now - WRAPPED_BACKUP_INTERVAL_MS, now)).toBe(true);
    expect(formatWrappedBackupFileName(new Date(2026, 11, 6))).toBe(
      'bym-wrapped-backup-2026-12-06.json',
    );
  });

  it('skips when disabled, <24h since last backup, or empty history; writes when due', async () => {
    const saveSpy = vi.fn(async () => ({
      ok: true,
      fileName: 'bym-wrapped-backup-2026-12-06.json',
      filePath: '/Downloads/BetterYandexMusic/WrappedBackups/bym-wrapped-backup-2026-12-06.json',
    }));
    const platform = createMockElectronPlatform(saveSpy);

    const nonEmptyDb = {
      exportData: vi.fn(async () =>
        JSON.stringify({
          version: 1,
          source: 'desktop',
          listens: [{ trackId: '1', timestamp: 1 }],
        }),
      ),
    } as unknown as WrappedDatabase;

    const emptyDb = {
      exportData: vi.fn(async () => JSON.stringify({ version: 1, source: 'desktop', listens: [] })),
    } as unknown as WrappedDatabase;

    const day1 = new Date(2026, 11, 6, 12, 0, 0).getTime();

    // Disabled -> skips
    saveWrappedAutoBackupEnabled(false);
    expect(localStorage.getItem(WRAPPED_AUTO_BACKUP_ENABLED_KEY)).toBe('false');
    const disabledRes = await runWrappedBackup(nonEmptyDb, platform, { nowMs: day1 });
    expect(disabledRes.skipped).toBe(true);
    expect(saveSpy).not.toHaveBeenCalled();

    // Enabled + empty listens -> skips automatic backup
    saveWrappedAutoBackupEnabled(true);
    const emptyRes = await runWrappedBackup(emptyDb, platform, { nowMs: day1 });
    expect(emptyRes.skipped).toBe(true);
    expect(saveSpy).not.toHaveBeenCalled();

    // Enabled + non-empty listens -> writes and saves timestamp
    const firstRes = await runWrappedBackup(nonEmptyDb, platform, { nowMs: day1 });
    expect(firstRes.ok).toBe(true);
    expect(firstRes.skipped).toBeUndefined();
    expect(saveSpy).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem(WRAPPED_LAST_BACKUP_AT_KEY)).toBe(String(day1));

    // 12 hours later -> skipped
    const twelveHoursLater = day1 + 12 * 60 * 60 * 1000;
    const soonRes = await runWrappedBackup(nonEmptyDb, platform, { nowMs: twelveHoursLater });
    expect(soonRes.skipped).toBe(true);
    expect(saveSpy).toHaveBeenCalledTimes(1);

    // 24 hours later -> runs again!
    const nextDay = day1 + WRAPPED_BACKUP_INTERVAL_MS;
    const nextDayRes = await runWrappedBackup(nonEmptyDb, platform, { nowMs: nextDay });
    expect(nextDayRes.ok).toBe(true);
    expect(nextDayRes.skipped).toBeUndefined();
    expect(saveSpy).toHaveBeenCalledTimes(2);
  });

  it('controls Web Extension backup reminder toast with interval and 24h snooze', async () => {
    const nonEmptyDb = {
      exportData: vi.fn(async () =>
        JSON.stringify({ version: 1, source: 'web', listens: [{ trackId: '1', timestamp: 1 }] }),
      ),
    } as unknown as WrappedDatabase;

    const day1 = new Date(2026, 11, 6, 12, 0, 0).getTime();
    saveWrappedBackupIntervalDays(7);

    // Due initially (never backed up)
    expect(await shouldShowWebBackupReminder(nonEmptyDb, day1)).toBe(true);

    // Snoozing hides reminder for 24h
    snoozeBackupReminder(day1);
    expect(await shouldShowWebBackupReminder(nonEmptyDb, day1 + 12 * 60 * 60 * 1000)).toBe(false);
    expect(await shouldShowWebBackupReminder(nonEmptyDb, day1 + DAY_MS)).toBe(true);

    // Turning off toggle disables reminder
    saveWrappedAutoBackupEnabled(false);
    expect(await shouldShowWebBackupReminder(nonEmptyDb, day1 + 2 * DAY_MS)).toBe(false);
  });
});
