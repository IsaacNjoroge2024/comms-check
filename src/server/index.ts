// Entry point: serves the built web pages and the game on one port.
import sirv from 'sirv';
import { startServer } from './server.ts';

const staffPin = process.env.STAFF_PIN;
if (!staffPin) throw new Error('Set STAFF_PIN (10 or more characters)');

// `single` sends index.html for /play and /staff.
const pages = sirv(process.env.PAGES_DIR ?? 'dist', { single: true });
const server = await startServer({
  port: Number(process.env.PORT ?? 3000),
  staffPin,
  pages: (req, res) => pages(req, res),
});
console.log(`Comms Check is listening on port ${server.port}`);

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => void server.close().then(() => process.exit(0)));
}
