import { createServer, type RequestListener, type Server as HttpServer } from 'node:http';
import { Server, type Socket } from 'socket.io';
import type { ClientToServerEvents, ServerToClientEvents } from '../shared/protocol.ts';
import { allowOrigin, requireCurrentVersion } from './security.ts';

export type GameServer = Server<ClientToServerEvents, ServerToClientEvents>;
export type GameSocket = Socket<ClientToServerEvents, ServerToClientEvents>;

export function createTransport(pages?: RequestListener) {
  const http = createServer(pages ?? ((_req, res) => res.writeHead(404).end()));
  const io: GameServer = new Server(http, { maxHttpBufferSize: 4_000, allowRequest: allowOrigin });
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
