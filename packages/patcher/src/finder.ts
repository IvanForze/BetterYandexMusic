import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export function findYandexMusicResourcesDir(
  platform: NodeJS.Platform = process.platform,
): string | null {
  const homeDir = os.homedir();
  const candidates: string[] = [];

  if (platform === 'darwin') {
    candidates.push(
      '/Applications/Yandex Music.app/Contents/Resources',
      '/Applications/Яндекс Музыка.app/Contents/Resources',
      path.join(homeDir, 'Applications', 'Yandex Music.app', 'Contents', 'Resources'),
      path.join(homeDir, 'Applications', 'Яндекс Музыка.app', 'Contents', 'Resources'),
    );
  } else if (platform === 'linux') {
    candidates.push(
      '/opt/Яндекс Музыка/resources',
      '/opt/Яндекс.Музыка/resources',
      '/opt/yandex-music/resources',
      '/opt/yandex-music-app/resources',
      '/opt/YandexMusic/resources',
      '/usr/lib/yandex-music/resources',
      '/usr/share/yandex-music/resources',
      '/var/lib/flatpak/app/ru.yandex.music/current/active/files/extra/resources',
      path.join(homeDir, '.var', 'app', 'ru.yandex.music', 'data', 'yandex-music', 'resources'),
      path.join(homeDir, '.local', 'share', 'yandex-music', 'resources'),
      path.join(homeDir, '.local', 'share', 'Яндекс Музыка', 'resources'),
    );

    const searchBases = [
      '/opt',
      '/usr/lib',
      '/usr/share',
      path.join(homeDir, 'Applications'),
      path.join(homeDir, '.local', 'share'),
    ];
    for (const base of searchBases) {
      try {
        if (!fs.existsSync(base)) continue;
        for (const entry of fs.readdirSync(base)) {
          const lower = entry.toLowerCase();
          if (
            lower.includes('yandex') ||
            lower.includes('яндекс') ||
            lower.includes('music') ||
            lower.includes('музыка')
          ) {
            candidates.push(path.join(base, entry, 'resources'), path.join(base, entry));
          }
        }
      } catch {
        // Ignore unreadable system dirs
      }
    }
  } else if (platform === 'win32') {
    const localAppData = process.env.LOCALAPPDATA;
    if (localAppData) {
      candidates.push(
        path.join(localAppData, 'Programs', 'yandex-music-app', 'resources'),
        path.join(localAppData, 'Programs', 'YandexMusic', 'resources'),
        path.join(localAppData, 'YandexMusic', 'resources'),
      );
    }
  }

  for (const dir of candidates) {
    try {
      if (fs.existsSync(path.join(dir, 'app.asar'))) {
        return dir;
      }
      if (fs.existsSync(path.join(dir, 'resources', 'app.asar'))) {
        return path.join(dir, 'resources');
      }
    } catch {
      // Continue scanning
    }
  }
  return null;
}

export function findPreloadScript(dir: string): string | null {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === '.git') continue;
      const found = findPreloadScript(fullPath);
      if (found) return found;
    } else if (
      entry.name === 'preload.js' ||
      (entry.name === 'index.js' && fullPath.toLowerCase().includes('preload'))
    ) {
      return fullPath;
    }
  }
  return null;
}

export function findAppExecutable(
  resourcesDir: string,
  platform: NodeJS.Platform = process.platform,
): string | null {
  try {
    if (platform === 'darwin') {
      const macOsDir = path.join(path.dirname(resourcesDir), 'MacOS');
      if (!fs.existsSync(macOsDir)) return null;
      const exe = fs
        .readdirSync(macOsDir)
        .find((f) => !f.startsWith('.') && fs.statSync(path.join(macOsDir, f)).isFile());
      return exe ? path.join(macOsDir, exe) : null;
    }

    const parentDir = path.dirname(resourcesDir);
    if (!fs.existsSync(parentDir)) return null;
    const files = fs.readdirSync(parentDir);

    if (platform === 'win32') {
      const exe = files.find((f) => f.endsWith('.exe') && !f.toLowerCase().includes('uninstall'));
      return exe ? path.join(parentDir, exe) : null;
    }

    const exe = files.find((f) => {
      try {
        const full = path.join(parentDir, f);
        const st = fs.statSync(full);
        return (
          st.isFile() &&
          (st.mode & 0o111) !== 0 &&
          !f.endsWith('.so') &&
          !f.endsWith('.bin') &&
          !f.endsWith('.dat')
        );
      } catch {
        return false;
      }
    });
    return exe ? path.join(parentDir, exe) : null;
  } catch {
    return null;
  }
}
