import { createServer, type RequestListener, type Server as HttpServer } from 'node:http';
import { type DefaultEventsMap, Server, type Socket } from 'socket.io';
import type { ClientToServerEvents, Reason, ServerToClientEvents } from '../shared/protocol.ts';
import { createClientOf } from './limits.ts';
import { logLimit } from './log.ts';
import { allowOrigin, requireCurrentVersion, securityHeaders } from './security.ts';

export type GameServer = Server<ClientToServerEvents, ServerToClientEvents, DefaultEventsMap, { client: string }>;
export type GameSocket = Socket<ClientToServerEvents, ServerToClientEvents, DefaultEventsMap, { client: string }>;

// A silent phone is noticed within 8 s; loop.ts then waits another 8 s before handing its seat off.
const PING_INTERVAL_MS = 4_000;
const PING_TIMEOUT_MS = 4_000;
// A connection that never enters the game is closed after this.
const ENTER_WAIT_MS = 10_000;
const MAX_CONNECTIONS = 400;
// Above its limit a client may still connect a few times, only to be told why it cannot play.
const REFUSALS_PER_CLIENT = 5;

const notFound: RequestListener = (_req, res) => res.writeHead(404).end();

export interface TransportOptions {
  pages?: RequestListener;
  https?: boolean;
  clientIpHeader?: string | null;
  connectionsPerClient?: number;
}

export function createTransport({
  pages = notFound,
  https = false,
  clientIpHeader = null,
  connectionsPerClient = Infinity,
}: TransportOptions = {}) {
  const clientOf = createClientOf(clientIpHeader);
  const open = new Map<string, number>();
  const refused = new WeakSet<object>();
  const isFull = (client: string, others: number) =>
    others >= MAX_CONNECTIONS || (open.get(client) ?? 0) >= connectionsPerClient + REFUSALS_PER_CLIENT;

  const http = createServer((req, res) => {
    if (req.url !== '/healthz') return pages(req, res);
    res.writeHead(200, { 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' }).end('ok');
  });
  const io: GameServer = new Server(http, {
    serveClient: false,
    maxHttpBufferSize: 4_000,
    pingInterval: PING_INTERVAL_MS,
    pingTimeout: PING_TIMEOUT_MS,
    connectTimeout: ENTER_WAIT_MS,
    allowRequest(req, decide) {
      if (!isFull(clientOf(req), io.engine.clientsCount)) return allowOrigin(req, decide);
      logLimit('connections');
      decide(null, false);
    },
  });
  // Socket.IO answers its own path before the listener above, so the headers are set ahead of both.
  const headers = Object.entries(securityHeaders(https));
  http.prependListener('request', (_req, res) => {
    for (const [name, value] of headers) res.setHeader(name, value);
  });
  io.engine.on('connection', (connection) => {
    const client = clientOf(connection.request);
    // Many that arrive at once can all pass the check above before the first of them is counted.
    if (isFull(client, io.engine.clientsCount - 1)) return connection.close(true);
    const count = (open.get(client) ?? 0) + 1;
    open.set(client, count);
    if (count > connectionsPerClient) refused.add(connection);
    connection.once('close', () => {
      const left = (open.get(client) ?? 1) - 1;
      if (left > 0) open.set(client, left);
      else open.delete(client);
    });
  });
  io.use((socket, next) => {
    socket.data.client = clientOf(socket.request);
    if (!refused.has(socket.conn)) return next();
    logLimit('connections');
    next(new Error('LIMIT_REACHED' satisfies Reason));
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
