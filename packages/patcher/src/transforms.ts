export const INDEX_PATCH_START = '// --- BYM MAIN PATCH START ---';
export const INDEX_PATCH_END = '// --- BYM MAIN PATCH END ---';
export const PRELOAD_PATCH_START = '// --- BYM PRELOAD PATCH START ---';
export const PRELOAD_PATCH_END = '// --- BYM PRELOAD PATCH END ---';

const LEGACY_INDEX_START = '// --- YM SYNC EXPORT PATCH ---';
const LEGACY_INDEX_END = '// --- END YM SYNC EXPORT PATCH ---';
const LEGACY_PRELOAD_MARKER = '// --- YANDEX MUSIC SYNC INJECTION ---';

const INDEX_IPC_BLOCK = `
${INDEX_PATCH_START}
try {
  const { ipcMain, dialog, BrowserWindow, net } = require('electron');

  const safeHandle = (channel, handler) => {
    try { ipcMain.removeHandler(channel); } catch {}
    ipcMain.handle(channel, handler);
  };

  safeHandle('bym-show-save-dialog', async (event, options) => {
    const win = event.sender ? BrowserWindow.fromWebContents(event.sender) : null;
    return win ? dialog.showSaveDialog(win, options || {}) : dialog.showSaveDialog(options || {});
  });

  safeHandle('bym-select-directory', async (event, options) => {
    const win = event.sender ? BrowserWindow.fromWebContents(event.sender) : null;
    const dialogOpts = {
      title: options?.title || 'Выберите папку',
      defaultPath: options?.defaultPath,
      properties: ['openDirectory', 'createDirectory'],
    };
    return win ? dialog.showOpenDialog(win, dialogOpts) : dialog.showOpenDialog(dialogOpts);
  });

  safeHandle('bym-net-fetch', async (_event, req) => {
    try {
      const requestBody = req.bodyBase64 ? Buffer.from(req.bodyBase64, 'base64') : req.body;
      const { timeoutMs } = req;
      const signal = Number.isSafeInteger(timeoutMs) && timeoutMs > 0 && timeoutMs <= 2147483647
        ? AbortSignal.timeout(timeoutMs)
        : undefined;
      const res = await net.fetch(req.url, {
        method: req.method || 'GET',
        headers: req.headers || {},
        body: requestBody,
        signal,
      });
      const contentType = res.headers.get('content-type') || '';
      const body =
        req.responseType === 'base64'
          ? Buffer.from(await res.arrayBuffer()).toString('base64')
          : await res.text();
      return { ok: res.ok, status: res.status, body, contentType };
    } catch (err) {
      return { ok: false, status: 0, body: String(err?.message || err) };
    }
  });
} catch (err) {
  console.error('[BYM] Failed to register main IPC handlers:', err);
}
${INDEX_PATCH_END}
`;

const PRELOAD_LOADER_BLOCK = `
${PRELOAD_PATCH_START}
(function () {
  try {
    const fs = require('fs');
    const path = require('path');
    const preloadBundlePath = path.join(__dirname, 'bym-preload.cjs');
    const pageBundlePath = path.join(__dirname, 'bym-page.js');

    if (fs.existsSync(preloadBundlePath)) {
      require(preloadBundlePath);
    }

    if (fs.existsSync(pageBundlePath) && typeof window !== 'undefined' && window.document) {
      const pageCode = fs.readFileSync(pageBundlePath, 'utf8');
      const inject = () => {
        if (window.document.getElementById('bym-page-script')) return;
        const script = window.document.createElement('script');
        script.id = 'bym-page-script';
        script.textContent = pageCode;
        (window.document.head || window.document.documentElement).appendChild(script);
      };
      if (window.document.readyState === 'loading') {
        window.document.addEventListener('DOMContentLoaded', inject, { once: true });
      } else {
        inject();
      }
    }
  } catch (err) {
    console.error('[BYM] Preload loader error:', err);
  }
})();
${PRELOAD_PATCH_END}
`;

function stripBlock(content: string, startMarker: string, endMarker: string): string {
  const escapedStart = startMarker.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const escapedEnd = endMarker.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`\\n?${escapedStart}[\\s\\S]*?${escapedEnd}\\n?`, 'g');
  return content.replace(re, '\n').trimEnd();
}

export function patchIndexJsContent(original: string): string {
  let content = stripBlock(original, INDEX_PATCH_START, INDEX_PATCH_END);
  // Seamless upgrade from pre-refactor BetterYandexMusic installations
  content = stripBlock(content, LEGACY_INDEX_START, LEGACY_INDEX_END);
  content = content.replace(/\r?\n\s*window\.webContents\.openDevTools\(\);/g, '');
  content = content.replace(/\bsandbox\s*:\s*true\b/g, 'sandbox: false');
  return `${content}\n${INDEX_IPC_BLOCK}`;
}

export function patchPreloadJsContent(original: string): string {
  let cleaned = stripBlock(original, PRELOAD_PATCH_START, PRELOAD_PATCH_END);
  // Seamless upgrade: remove legacy unbounded injection block from previous releases
  const legacyIdx = cleaned.indexOf(LEGACY_PRELOAD_MARKER);
  if (legacyIdx !== -1) {
    cleaned = cleaned.slice(0, legacyIdx).trimEnd();
  }
  return `${cleaned}\n${PRELOAD_LOADER_BLOCK}`;
}
