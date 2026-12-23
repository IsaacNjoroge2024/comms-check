import { createServer, type RequestListener, type Server as HttpServer } from 'node:http';
import { Server, type Socket } from 'socket.io';
import type { ClientToServerEvents, ServerToClientEvents } from '../shared/protocol.ts';
import { allowOrigin, requireCurrentVersion } from './security.ts';

export type GameServer = Server<ClientToServerEvents, ServerToClientEvents>;
export type GameSocket = Socket<ClientToServerEvents, ServerToClientEvents>;

// A silent phone is noticed within 8 s; loop.ts then waits another 8 s before handing its seat off.
const PING_INTERVAL_MS = 4_000;
const PING_TIMEOUT_MS = 4_000;

const notFound: RequestListener = (_req, res) => res.writeHead(404).end();

export function createTransport(pages: RequestListener = notFound) {
  const http = createServer((req, res) => {
    if (req.url !== '/healthz') return pages(req, res);
    res.writeHead(200, { 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' }).end('ok');
  });
  const io: GameServer = new Server(http, {
    serveClient: false,
    maxHttpBufferSize: 4_000,
    pingInterval: PING_INTERVAL_MS,
    pingTimeout: PING_TIMEOUT_MS,
    allowRequest: allowOrigin,
  });
  io.use(requireCurrentVersion);
  return { http, io };
}

export function listen(http: HttpServer, port: number) {
  return new Promise<number>((resolve) => {
    http.listen(port, '0.0.0.0', () => {
      const address = http.address();
      resolve(typeof address === 'object' && address ? address.port : port);
    });
  });
}
