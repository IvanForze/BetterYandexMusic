import { createSyncServer } from '@bym/sync-server';

const PORT = Number.parseInt(process.env.PORT ?? '3000', 10) || 3000;
const HOST = process.env.HOST ?? '127.0.0.1';

async function main(): Promise<void> {
  const server = await createSyncServer({ host: HOST, port: PORT });
  console.log(`[BYM Sync Server] Listening on ${server.localUrl}`);

  const shutdown = async () => {
    await server.close();
    process.exit(0);
  };

  process.on('SIGINT', () => void shutdown());
  process.on('SIGTERM', () => void shutdown());
}

main().catch((err) => {
  console.error('[BYM Sync Server] Fatal startup error:', err);
  process.exit(1);
});
