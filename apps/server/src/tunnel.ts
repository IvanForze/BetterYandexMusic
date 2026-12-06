import { spawn } from 'node:child_process';
import { createSyncServer, extractTryCloudflareUrl, resolveTunnelCommand } from '@bym/sync-server';

const PORT = Number.parseInt(process.env.PORT ?? '3000', 10) || 3000;
const HOST = '127.0.0.1';

async function main(): Promise<void> {
  const server = await createSyncServer({ host: HOST, port: PORT });
  console.log(`[BYM Sync Server] Listening on ${server.localUrl}`);
  console.log('[BYM Tunnel] Starting Cloudflare Quick Tunnel...');

  const localTarget = `http://127.0.0.1:${server.port}`;
  const resolved = resolveTunnelCommand(localTarget);
  if (!resolved) {
    console.error('[BYM Tunnel] Neither cloudflared nor npx was found in PATH.');
    console.error(
      '[BYM Tunnel] Install cloudflared: https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/',
    );
    await server.close();
    process.exit(1);
  }

  const tunnel = spawn(resolved.command, resolved.args, {
    stdio: ['ignore', 'pipe', 'pipe'],
    shell: false,
    env: { ...process.env, PATH: resolved.envPath },
  });

  let printedUrl = false;
  const handleOutput = (chunk: Buffer) => {
    const text = chunk.toString('utf8');
    const url = extractTryCloudflareUrl(text);
    if (url && !printedUrl) {
      printedUrl = true;
      console.log('\n=======================================================');
      console.log('BetterYandexMusic Sync Tunnel is READY:');
      console.log(url);
      console.log('=======================================================\n');
    }
  };

  tunnel.stdout?.on('data', handleOutput);
  tunnel.stderr?.on('data', handleOutput);
  tunnel.on('error', (err) => {
    console.error('[BYM Tunnel] Failed to launch cloudflared:', err.message);
  });
  tunnel.on('close', (code) => {
    if (!printedUrl) {
      console.error(
        `[BYM Tunnel] Tunnel exited before publishing URL (code ${code ?? 'unknown'}).`,
      );
    }
  });

  const shutdown = async () => {
    tunnel.kill('SIGTERM');
    await server.close();
    process.exit(0);
  };

  process.on('SIGINT', () => void shutdown());
  process.on('SIGTERM', () => void shutdown());
}

main().catch((err) => {
  console.error('[BYM Tunnel] Fatal error:', err);
  process.exit(1);
});
