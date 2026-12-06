import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const TRYCLOUDFLARE_URL_RE = /https:\/\/[a-zA-Z0-9-]+\.trycloudflare\.com/;

export interface ResolvedTunnelCommand {
  command: string;
  args: string[];
  envPath: string;
}

export function extractTryCloudflareUrl(output: string): string | null {
  const match = output.match(TRYCLOUDFLARE_URL_RE);
  return match ? match[0] : null;
}

function isExistingFile(filePath: string): boolean {
  try {
    return fs.existsSync(filePath) && fs.statSync(filePath).isFile();
  } catch {
    return false;
  }
}

function buildSearchPath(): string {
  const execDir = process.execPath ? path.dirname(process.execPath) : '';
  const extraDirs =
    process.platform === 'darwin'
      ? ['/opt/homebrew/bin', '/usr/local/bin', '/usr/bin']
      : process.platform === 'linux'
        ? ['/usr/local/bin', '/usr/bin']
        : [];
  const rawParts = [execDir, ...extraDirs, ...(process.env.PATH ?? '').split(path.delimiter)];
  const seen = new Set<string>();
  const unique: string[] = [];
  for (const dir of rawParts) {
    if (!dir || seen.has(dir)) continue;
    seen.add(dir);
    unique.push(dir);
  }
  return unique.join(path.delimiter);
}

function findExecutableInDirs(dirs: readonly string[], names: readonly string[]): string | null {
  for (const dir of dirs) {
    for (const name of names) {
      const candidate = path.join(dir, name);
      if (isExistingFile(candidate)) {
        return candidate;
      }
    }
  }
  return null;
}

/**
 * Resolves the `cloudflared` command using strictly hardcoded paths and arguments
 * so `spawn(..., { shell: false })` never invokes a shell interpreter.
 *
 * Resolution order:
 * 1. Global / system `cloudflared` binary (Homebrew, `/usr/local/bin`, WinGet, Program Files, `PATH`)
 * 2. Fallback to `npx --yes cloudflared tunnel --url <localUrl>` (supports nvm/fnm/volta & Electron)
 */
export function resolveTunnelCommand(localUrl: string): ResolvedTunnelCommand | null {
  const isWin = process.platform === 'win32';
  const home = os.homedir();
  const envPath = buildSearchPath();
  const searchDirs = envPath.split(path.delimiter).filter(Boolean);

  const directCandidates = isWin
    ? [
        path.join(
          process.env.ProgramFiles ?? 'C:\\Program Files',
          'cloudflared',
          'cloudflared.exe',
        ),
        path.join(
          process.env['ProgramFiles(x86)'] ?? 'C:\\Program Files (x86)',
          'cloudflared',
          'cloudflared.exe',
        ),
        path.join(
          process.env.LOCALAPPDATA ?? path.join(home, 'AppData', 'Local'),
          'Microsoft',
          'WinGet',
          'Links',
          'cloudflared.exe',
        ),
      ]
    : [
        '/opt/homebrew/bin/cloudflared',
        '/usr/local/bin/cloudflared',
        '/usr/bin/cloudflared',
        path.join(home, '.local', 'bin', 'cloudflared'),
      ];

  for (const candidate of directCandidates) {
    if (isExistingFile(candidate)) {
      return { command: candidate, args: ['tunnel', '--url', localUrl], envPath };
    }
  }

  const cloudflaredInPath = findExecutableInDirs(
    searchDirs,
    isWin ? ['cloudflared.exe'] : ['cloudflared'],
  );
  if (cloudflaredInPath) {
    return { command: cloudflaredInPath, args: ['tunnel', '--url', localUrl], envPath };
  }

  // Fallback to npx without invoking a shell
  if (!isWin) {
    const npxPath = findExecutableInDirs(searchDirs, ['npx']);
    if (npxPath) {
      return {
        command: npxPath,
        args: ['--yes', 'cloudflared', 'tunnel', '--url', localUrl],
        envPath,
      };
    }
  } else {
    const nodeExe = findExecutableInDirs(searchDirs, ['node.exe']);
    if (nodeExe) {
      const npxCli = path.join(path.dirname(nodeExe), 'node_modules', 'npm', 'bin', 'npx-cli.js');
      if (isExistingFile(npxCli)) {
        return {
          command: nodeExe,
          args: [npxCli, '--yes', 'cloudflared', 'tunnel', '--url', localUrl],
          envPath,
        };
      }
    }
  }

  return null;
}
