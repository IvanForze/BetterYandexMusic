import fs from 'node:fs';
import path from 'node:path';
import { findYandexMusicResourcesDir, installPatch, uninstallPatch } from '@bym/patcher';
import { BrowserWindow, app, ipcMain, shell } from 'electron';

// Prevent EPIPE/EIO crashes when launched from GUI without attached stdout
for (const stream of [process.stdout, process.stderr]) {
  stream?.on?.('error', (err: NodeJS.ErrnoException) => {
    if (err.code === 'EPIPE' || err.code === 'EIO') return;
  });
}

if (
  process.platform === 'linux' &&
  typeof process.getuid === 'function' &&
  process.getuid() === 0
) {
  app.commandLine.appendSwitch('no-sandbox');
  app.commandLine.appendSwitch('disable-gpu-sandbox');
}

function resolveAssetsDir(): string {
  if (app.isPackaged) {
    return path.join(process.resourcesPath, 'assets');
  }
  return path.resolve(__dirname, '..', 'assets');
}

function resolveIconPath(): string {
  const filename = process.platform === 'darwin' ? 'Icon-iOS-Default-1024x1024@1x.png' : 'Icon.png';
  return path.resolve(__dirname, '..', 'public', filename);
}

function createWindow(): void {
  const win = new BrowserWindow({
    width: 600,
    height: 450,
    frame: false,
    resizable: false,
    autoHideMenuBar: true,
    backgroundColor: '#111111',
    icon: resolveIconPath(),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
    },
  });

  void win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
}

ipcMain.handle('installer:status', () => {
  const resourcesDir = findYandexMusicResourcesDir();
  const hasBackup = resourcesDir
    ? fs.existsSync(path.join(resourcesDir, 'app.asar.bym-backup'))
    : false;
  return {
    version: app.getVersion(),
    resourcesDir,
    isPatched: hasBackup,
  };
});

ipcMain.handle('installer:install', async (event) => {
  const sendLog = (msg: string) => {
    if (!event.sender.isDestroyed()) {
      event.sender.send('installer:log', msg);
    }
  };
  await installPatch({
    assetsDir: resolveAssetsDir(),
    log: sendLog,
  });
  return { ok: true };
});

ipcMain.handle('installer:uninstall', async (event) => {
  const sendLog = (msg: string) => {
    if (!event.sender.isDestroyed()) {
      event.sender.send('installer:log', msg);
    }
  };
  await uninstallPatch({ log: sendLog });
  return { ok: true };
});

ipcMain.handle('installer:open-url', (_event, rawUrl: unknown) => {
  if (typeof rawUrl !== 'string') return;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol === 'https:') {
      void shell.openExternal(parsed.href);
    }
  } catch {
    // Reject malformed URLs
  }
});

ipcMain.on('installer:close', () => {
  app.quit();
});

app.whenReady().then(createWindow);

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
