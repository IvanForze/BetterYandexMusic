import { describe, expect, it } from 'vitest';
import {
  INDEX_PATCH_START,
  PRELOAD_PATCH_START,
  patchIndexJsContent,
  patchPreloadJsContent,
} from './transforms.ts';

describe('patcher transforms', () => {
  it('disables sandbox and appends IPC block idempotently', () => {
    const src = 'const opts = { webPreferences: { sandbox: true } };';
    const once = patchIndexJsContent(src);
    expect(once).toContain('sandbox: false');
    expect(once).toContain(INDEX_PATCH_START);

    const twice = patchIndexJsContent(once);
    const occurrences = twice.split(INDEX_PATCH_START).length - 1;
    expect(occurrences).toBe(1);
  });

  it('cleanly upgrades legacy index.js and preload.js patches', () => {
    const legacyIndex = [
      'const app = createApp();',
      '// --- YM SYNC EXPORT PATCH ---',
      'ipcMain.handle("ym-sync-net-fetch", () => {});',
      '// --- END YM SYNC EXPORT PATCH ---',
    ].join('\n');

    const upgradedIndex = patchIndexJsContent(legacyIndex);
    expect(upgradedIndex).not.toContain('ym-sync-net-fetch');
    expect(upgradedIndex).toContain('bym-net-fetch');

    const legacyPreload = [
      'console.log("orig preload");',
      '// --- YANDEX MUSIC SYNC INJECTION ---',
      'require("./desktop-sync-injected.js");',
    ].join('\n');

    const upgradedPreload = patchPreloadJsContent(legacyPreload);
    expect(upgradedPreload).not.toContain('desktop-sync-injected.js');
    expect(upgradedPreload).toContain('bym-preload.cjs');
    expect(upgradedPreload).toContain('bym-page.js');

    const twice = patchPreloadJsContent(upgradedPreload);
    const occurrences = twice.split(PRELOAD_PATCH_START).length - 1;
    expect(occurrences).toBe(1);
  });
});
