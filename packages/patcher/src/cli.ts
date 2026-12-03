import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { installPatch, uninstallPatch } from './patcher.ts';

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const defaultAssetsDir = path.resolve(currentDir, '../../../apps/electron/dist');

async function main() {
  const action = process.argv[2] ?? 'install';

  if (action === 'install') {
    await installPatch({ assetsDir: defaultAssetsDir });
    return;
  }

  if (action === 'uninstall') {
    await uninstallPatch();
    return;
  }

  console.error(`Unknown command: ${action}. Use "install" or "uninstall".`);
  process.exitCode = 1;
}

main().catch((err: unknown) => {
  console.error('[BYM Patcher] Error:', err instanceof Error ? err.message : err);
  process.exit(1);
});
