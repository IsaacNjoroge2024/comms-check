// Entry point: serves the built web pages and the game on one port.
import { loadConfig, type Config } from './config.ts';
import { log } from './log.ts';
import { createPages } from './pages.ts';
import { startServer } from './server.ts';

let config: Config;
try {
  config = loadConfig();
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}

const server = await startServer({
  port: config.PORT,
  staffPin: config.STAFF_PIN,
  staffActions: config.STAFF_ACTIONS,
  publicUrl: config.PUBLIC_URL,
  clientIpHeader: config.CLIENT_IP_HEADER,
  limits: {
    connections: config.CONNECTIONS_PER_IP,
    rooms: config.ROOMS_PER_IP,
    failedJoins: config.FAILED_JOINS_PER_IP,
  },
  idleRoomMs: config.IDLE_ROOM_MINUTES * 60_000,
  databasePath: config.DATABASE_PATH,
  pages: createPages(config.PAGES_DIR),
});
log('info', 'listening', { port: server.port });

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => void server.close().then(() => process.exit(0)));
}
