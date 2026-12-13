import fs from 'node:fs';
import path from 'node:path';
import asar from '@electron/asar';
import { FuseV1Options, FuseVersion, flipFuses, getCurrentFuseWire } from '@electron/fuses';
import { findAppExecutable, findPreloadScript, findYandexMusicResourcesDir } from './finder.ts';
import { closeYandexMusicApp, codesignMacApp } from './process.ts';
import { patchIndexJsContent, patchPreloadJsContent } from './transforms.ts';

export interface InstallPatchOptions {
  /** Directory containing compiled bym-preload.cjs and bym-page.js */
  assetsDir: string;
  /** Optional explicit resources directory; auto-detected if omitted */
  resourcesDir?: string;
  log?: (message: string) => void;
}

export interface UninstallPatchOptions {
  resourcesDir?: string;
  log?: (message: string) => void;
}

export interface PatchResult {
  resourcesDir: string;
  asarPath: string;
  backupPath: string;
}

const BACKUP_FILENAME = 'app.asar.bym-backup';
const FUSE_DISABLED = '0'.charCodeAt(0);

function withNoAsar<T>(fn: () => Promise<T>): Promise<T> {
  const proc = process as NodeJS.Process & { noAsar?: boolean };
  const previous = proc.noAsar;
  proc.noAsar = true;
  return fn().finally(() => {
    proc.noAsar = previous;
  });
}

export async function installPatch(options: InstallPatchOptions): Promise<PatchResult> {
  const log = options.log ?? ((msg: string) => console.log(msg));

  const preloadAsset = path.join(options.assetsDir, 'bym-preload.cjs');
  const pageAsset = path.join(options.assetsDir, 'bym-page.js');
  if (!fs.existsSync(preloadAsset) || !fs.existsSync(pageAsset)) {
    throw new Error(
      `Не найдены собранные бандлы bym-preload.cjs / bym-page.js в ${options.assetsDir}. Сначала выполните сборку.`,
    );
  }

  return withNoAsar(async () => {
    log('Ищем установленную Яндекс Музыку...');
    const resourcesDir = options.resourcesDir ?? findYandexMusicResourcesDir();
    if (!resourcesDir) {
      throw new Error('Папка ресурсов Яндекс Музыки не найдена.');
    }

    const asarPath = path.join(resourcesDir, 'app.asar');
    const backupPath = path.join(resourcesDir, BACKUP_FILENAME);
    const unpackedDir = path.join(resourcesDir, 'app-unpacked-bym');

    if (!fs.existsSync(asarPath)) {
      throw new Error(`Файл app.asar не найден по пути: ${asarPath}`);
    }

    await closeYandexMusicApp(asarPath, log);

    if (!fs.existsSync(backupPath)) {
      log('Создаём резервную копию оригинального app.asar...');
      fs.copyFileSync(asarPath, backupPath);
    }

    try {
      if (fs.existsSync(unpackedDir)) {
        fs.rmSync(unpackedDir, { recursive: true, force: true });
      }

      log('Распаковываем app.asar...');
      asar.uncacheAll();
      asar.extractAll(asarPath, unpackedDir);

      const indexJsPath = path.join(unpackedDir, 'index.js');
      if (fs.existsSync(indexJsPath)) {
        log('Обновляем главный процесс (index.js)...');
        const originalIndex = fs.readFileSync(indexJsPath, 'utf8');
        fs.writeFileSync(indexJsPath, patchIndexJsContent(originalIndex), 'utf8');
      }

      const preloadPath = findPreloadScript(unpackedDir);
      if (!preloadPath) {
        throw new Error('preload.js не найден внутри распакованного app.asar.');
      }
      const preloadDir = path.dirname(preloadPath);

      log('Копируем раздельные бандлы bym-preload.cjs и bym-page.js...');
      // Clean up legacy single-file bundle when upgrading from an older installation
      const legacyInjected = path.join(preloadDir, 'desktop-sync-injected.js');
      if (fs.existsSync(legacyInjected)) {
        fs.unlinkSync(legacyInjected);
      }
      fs.copyFileSync(preloadAsset, path.join(preloadDir, 'bym-preload.cjs'));
      fs.copyFileSync(pageAsset, path.join(preloadDir, 'bym-page.js'));

      log('Подключаем загрузчик в preload.js...');
      const originalPreload = fs.readFileSync(preloadPath, 'utf8');
      fs.writeFileSync(preloadPath, patchPreloadJsContent(originalPreload), 'utf8');

      log('Упаковываем модифицированный app.asar...');
      await asar.createPackage(unpackedDir, asarPath);

      const exePath = findAppExecutable(resourcesDir);
      if (exePath) {
        const fuses = await getCurrentFuseWire(exePath);
        if (fuses[FuseV1Options.EnableEmbeddedAsarIntegrityValidation] !== FUSE_DISABLED) {
          log('Отключаем проверку целостности asar (Electron Fuse)...');
          await flipFuses(exePath, {
            version: FuseVersion.V1,
            [FuseV1Options.EnableEmbeddedAsarIntegrityValidation]: false,
          });
        }
      } else {
        log('[ПРЕДУПРЕЖДЕНИЕ] Исполняемый файл не найден, пропуск отключения Fuse.');
      }

      if (process.platform === 'darwin') {
        const appBundlePath = path.dirname(path.dirname(resourcesDir));
        await codesignMacApp(appBundlePath, log);
      }

      log('Готово! Патч BetterYandexMusic успешно установлен.');
      return { resourcesDir, asarPath, backupPath };
    } finally {
      if (fs.existsSync(unpackedDir)) {
        fs.rmSync(unpackedDir, { recursive: true, force: true });
      }
    }
  });
}

export async function uninstallPatch(options: UninstallPatchOptions = {}): Promise<void> {
  const log = options.log ?? ((msg: string) => console.log(msg));

  return withNoAsar(async () => {
    const resourcesDir = options.resourcesDir ?? findYandexMusicResourcesDir();
    if (!resourcesDir) {
      throw new Error('Папка ресурсов Яндекс Музыки не найдена.');
    }

    const asarPath = path.join(resourcesDir, 'app.asar');
    const backupPath = path.join(resourcesDir, BACKUP_FILENAME);
    if (!fs.existsSync(backupPath)) {
      throw new Error('Резервная копия app.asar.bym-backup не найдена.');
    }

    await closeYandexMusicApp(asarPath, log);

    log('Восстанавливаем оригинальный app.asar из резервной копии...');
    fs.copyFileSync(backupPath, asarPath);
    fs.unlinkSync(backupPath);

    if (process.platform === 'darwin') {
      const appBundlePath = path.dirname(path.dirname(resourcesDir));
      await codesignMacApp(appBundlePath, log);
    }

    log('Патч удалён, оригинальная Яндекс Музыка восстановлена.');
  });
}
