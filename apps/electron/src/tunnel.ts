import { type ChildProcess, execFile, spawn } from 'node:child_process';
import {
  type SyncServerHandle,
  createSyncServer,
  extractTryCloudflareUrl,
  resolveTunnelCommand,
} from '@bym/sync-server';
import type { LocalSyncServerStatus } from '@bym/types';

export {
  extractTryCloudflareUrl,
  resolveTunnelCommand,
  type ResolvedTunnelCommand,
} from '@bym/sync-server';

export const DEFAULT_LOCAL_SYNC_PORT = 19091;
const TUNNEL_START_TIMEOUT_MS = 45_000;

function terminateChildProcess(proc: ChildProcess): void {
  const pid = proc.pid;
  if (!pid) return;

  if (process.platform === 'win32') {
    try {
      execFile('taskkill', ['/pid', String(pid), '/T', '/F'], () => {});
    } catch {
      try {
        proc.kill();
      } catch {
        // Ignore kill error
      }
    }
    return;
  }

  try {
    proc.kill('SIGTERM');
  } catch {
    // Ignore kill error
  }
}

/**
 * Manages the Electron desktop in-process Socket.IO sync server (`127.0.0.1:19091`)
 * together with a Cloudflare Quick Tunnel (`cloudflared`) subprocess.
 */
export class LocalSyncServerController {
  private readonly onStatusChange: (status: LocalSyncServerStatus) => void;
  private status: LocalSyncServerStatus = { status: 'stopped' };
  private syncServer: SyncServerHandle | null = null;
  private tunnelProcess: ChildProcess | null = null;
  private startTimeout: ReturnType<typeof setTimeout> | null = null;
  private runSeq = 0;

  constructor(onStatusChange: (status: LocalSyncServerStatus) => void) {
    this.onStatusChange = onStatusChange;
  }

  getStatus(): LocalSyncServerStatus {
    return { ...this.status };
  }

  private setStatus(next: LocalSyncServerStatus): LocalSyncServerStatus {
    this.status = next;
    this.onStatusChange({ ...next });
    return this.getStatus();
  }

  private clearStartTimeout(): void {
    if (this.startTimeout !== null) {
      clearTimeout(this.startTimeout);
      this.startTimeout = null;
    }
  }

  private async cleanupResources(): Promise<void> {
    this.clearStartTimeout();

    const proc = this.tunnelProcess;
    this.tunnelProcess = null;
    if (proc) {
      proc.removeAllListeners();
      terminateChildProcess(proc);
    }

    const server = this.syncServer;
    this.syncServer = null;
    if (server) {
      try {
        await server.close();
      } catch {
        // Ignore close errors
      }
    }
  }

  async start(): Promise<LocalSyncServerStatus> {
    if (this.status.status === 'starting' || this.status.status === 'running') {
      return this.getStatus();
    }

    const seq = ++this.runSeq;
    this.setStatus({ status: 'starting' });

    let server: SyncServerHandle;
    try {
      try {
        server = await createSyncServer({ host: '127.0.0.1', port: DEFAULT_LOCAL_SYNC_PORT });
      } catch {
        // If 19091 is busy (e.g. another instance), pick an ephemeral loopback port
        server = await createSyncServer({ host: '127.0.0.1', port: 0 });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return this.setStatus({
        status: 'error',
        error: `Не удалось запустить локальный сервер: ${msg}`,
      });
    }

    if (seq !== this.runSeq) {
      await server.close().catch(() => {});
      return this.getStatus();
    }
    this.syncServer = server;

    const resolved = resolveTunnelCommand(server.localUrl);
    if (!resolved) {
      await this.cleanupResources();
      const hint =
        process.platform === 'darwin'
          ? 'Установите cloudflared (brew install cloudflared) или Node.js.'
          : process.platform === 'win32'
            ? 'Установите cloudflared (winget install Cloudflare.cloudflared) или Node.js.'
            : 'Установите cloudflared или Node.js (npx) в PATH.';
      return this.setStatus({
        status: 'error',
        error: `Не найден cloudflared для открытия туннеля. ${hint}`,
      });
    }

    return new Promise<LocalSyncServerStatus>((resolve) => {
      let settled = false;
      const finish = (next: LocalSyncServerStatus) => {
        if (settled) return;
        settled = true;
        this.clearStartTimeout();
        resolve(this.setStatus(next));
      };

      let proc: ChildProcess;
      try {
        proc = spawn(resolved.command, resolved.args, {
          shell: false,
          windowsHide: true,
          stdio: ['ignore', 'pipe', 'pipe'],
          env: { ...process.env, PATH: resolved.envPath },
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        void this.cleanupResources().then(() => {
          finish({ status: 'error', error: `Ошибка запуска cloudflared: ${msg}` });
        });
        return;
      }

      this.tunnelProcess = proc;

      const handleChunk = (chunk: Buffer) => {
        if (seq !== this.runSeq || settled) return;
        const url = extractTryCloudflareUrl(chunk.toString('utf8'));
        if (url) {
          finish({ status: 'running', url, localUrl: server.localUrl });
        }
      };

      proc.stdout?.on('data', handleChunk);
      proc.stderr?.on('data', handleChunk);

      proc.on('error', (err) => {
        if (seq !== this.runSeq) return;
        void this.cleanupResources().then(() => {
          finish({
            status: 'error',
            error: `Ошибка туннеля cloudflared: ${err.message}`,
          });
        });
      });

      proc.on('close', (code) => {
        if (seq !== this.runSeq) return;
        if (!settled) {
          void this.cleanupResources().then(() => {
            finish({
              status: 'error',
              error: `Туннель cloudflared завершился до получения адреса (код ${code ?? 'unknown'})`,
            });
          });
        } else if (this.status.status === 'running') {
          void this.cleanupResources().then(() => {
            this.setStatus({ status: 'stopped' });
          });
        }
      });

      this.startTimeout = setTimeout(() => {
        if (seq !== this.runSeq || settled) return;
        void this.cleanupResources().then(() => {
          finish({
            status: 'error',
            error:
              'Таймаут ожидания URL от Cloudflare Tunnel (45 сек). Проверьте подключение к сети.',
          });
        });
      }, TUNNEL_START_TIMEOUT_MS);
    });
  }

  async stop(): Promise<LocalSyncServerStatus> {
    this.runSeq++;
    await this.cleanupResources();
    return this.setStatus({ status: 'stopped' });
  }
}
