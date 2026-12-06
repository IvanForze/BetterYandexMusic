import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { installPatch, uninstallPatch } from './patcher.ts';

function getScriptDir(): string {
  if (typeof __dirname === 'string' && __dirname.length > 0) {
    return __dirname;
  }
  return path.dirname(fileURLToPath(import.meta.url));
}

function resolveDefaultAssetsDir(): string {
  const scriptDir = getScriptDir();
  // Standalone zip layout: bym-page.js & bym-preload.cjs sit next to patch.cjs
  if (
    fs.existsSync(path.join(scriptDir, 'bym-page.js')) &&
    fs.existsSync(path.join(scriptDir, 'bym-preload.cjs'))
  ) {
    return scriptDir;
  }
  // Monorepo layout: packages/patcher/src -> apps/electron/dist
  return path.resolve(scriptDir, '../../../apps/electron/dist');
}

async function main() {
  const action = (process.argv[2] ?? 'install').toLowerCase();

  if (action === 'install' || action === 'patch') {
    await installPatch({ assetsDir: resolveDefaultAssetsDir() });
    return;
  }

  if (action === 'uninstall' || action === 'unpatch') {
    await uninstallPatch();
    return;
  }

  if (action === '--help' || action === '-h' || action === 'help') {
    console.log('BetterYandexMusic Desktop Patcher');
    console.log('Usage: node patch.cjs [install|uninstall]');
    return;
  }

  console.error(`Unknown command: ${action}. Use "install" or "uninstall".`);
  process.exitCode = 1;
}

main().catch((err: unknown) => {
  console.error('[BYM Patcher] Error:', err instanceof Error ? err.message : err);
  process.exit(1);
});
