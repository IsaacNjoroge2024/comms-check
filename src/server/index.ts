// Entry point: serves the built web pages and the game on one port.
import sirv from 'sirv';
import { loadConfig, type Config } from './config.ts';
import { startServer } from './server.ts';

let config: Config;
try {
  config = loadConfig();
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}

// `single` sends index.html for /play and /staff.
const pages = sirv(config.PAGES_DIR, { single: true });
const server = await startServer({
  port: config.PORT,
  staffPin: config.STAFF_PIN,
  pages: (req, res) => pages(req, res),
});
console.log(`Comms Check is listening on port ${server.port}`);

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => void server.close().then(() => process.exit(0)));
}
