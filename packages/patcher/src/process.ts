import { execFile } from 'node:child_process';
import fs from 'node:fs';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

async function safeExecFile(command: string, args: string[]): Promise<string> {
  try {
    const { stdout } = await execFileAsync(command, args, { timeout: 10_000 });
    return stdout;
  } catch {
    return '';
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function closeYandexMusicApp(
  asarPath: string,
  log: (msg: string) => void,
  platform: NodeJS.Platform = process.platform,
): Promise<void> {
  log('Закрываем приложение Яндекс Музыки (если запущено)...');

  if (platform === 'darwin') {
    await safeExecFile('osascript', ['-e', 'quit app "Yandex Music"']);
    await safeExecFile('osascript', ['-e', 'quit app "Яндекс Музыка"']);
    await safeExecFile('pkill', ['-f', 'Yandex Music']);
    await safeExecFile('pkill', ['-f', 'Яндекс Музыка']);

    for (let i = 0; i < 20; i++) {
      const out = await safeExecFile('pgrep', ['-f', 'Yandex Music|Яндекс Музыка']);
      if (!out.trim()) return;
      await sleep(200);
    }
    throw new Error('Яндекс Музыка всё ещё запущена. Закройте приложение вручную (Cmd+Q).');
  }

  if (platform === 'win32') {
    for (const img of [
      'YandexMusic.exe',
      'yandex-music-app.exe',
      'Яндекс Музыка.exe',
      'Yandex Music.exe',
    ]) {
      await safeExecFile('taskkill', ['/F', '/IM', img, '/T']);
    }

    for (let i = 0; i < 25; i++) {
      try {
        const fd = fs.openSync(asarPath, 'r+');
        fs.closeSync(fd);
        return;
      } catch {
        await sleep(200);
      }
    }
    throw new Error('Файл app.asar заблокирован. Закройте Яндекс Музыку вручную.');
  }

  if (platform === 'linux') {
    for (const pattern of [
      'yandex-music',
      'Яндекс Музыка',
      'Яндекс.Музыка',
      'YandexMusic',
      'yandex_music',
    ]) {
      await safeExecFile('pkill', ['-f', pattern]);
    }
    try {
      fs.accessSync(asarPath, fs.constants.W_OK);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'EACCES') {
        throw new Error(
          `Нет прав на запись в ${asarPath}. Запустите патчер с правами администратора (sudo).`,
        );
      }
      throw err;
    }
  }
}

export async function codesignMacApp(
  appBundlePath: string,
  log: (msg: string) => void,
): Promise<void> {
  if (!appBundlePath.endsWith('.app')) {
    log(`Пропуск codesign: путь не является .app bundle (${appBundlePath})`);
    return;
  }
  log(`Переподписываем приложение (ad-hoc): ${appBundlePath}`);
  try {
    await execFileAsync('codesign', ['--force', '--deep', '--sign', '-', appBundlePath], {
      timeout: 60_000,
    });
    log('Приложение успешно переподписано.');
  } catch {
    log(
      `[ПРЕДУПРЕЖДЕНИЕ] Не удалось переподписать автоматически. При необходимости выполните:\nsudo codesign --force --deep --sign - "${appBundlePath}"`,
    );
  }
}
