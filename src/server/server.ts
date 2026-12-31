// Room server. One process, state in memory. Phones only ever receive playerView().
import type { RequestListener } from 'node:http';
import { STAFF_PIN_LENGTH } from '../shared/schemas.ts';
import { registerHandlers } from './handlers/index.ts';
import { createTransport, listen } from './http.ts';
import { openLeaderboard } from './leaderboard.ts';
import { createTries, type Limits, NO_LIMITS } from './limits.ts';
import { realScheduler, startLoop, type Scheduler } from './loop.ts';
import { createPublisher, type Context, type Room } from './rooms.ts';
import { createPinCheck } from './security.ts';

// A phone that is asleep never answers the close, so stop waiting for it.
const CLOSE_WAIT_MS = 2_000;
const JOIN_WAIT_MS = 60_000;

export async function startServer(options: {
  port: number;
  staffPin: string;
  staffActions?: boolean;
  publicUrl?: string | null;
  clientIpHeader?: string | null;
  limits?: Limits;
  idleRoomMs?: number;
  databasePath?: string;
  now?: () => number;
  scheduler?: Scheduler;
  pages?: RequestListener;
}) {
  const { min, max } = STAFF_PIN_LENGTH;
  if (options.staffPin.length < min || options.staffPin.length > max) {
    throw new Error(`STAFF_PIN must be ${min} to ${max} characters`);
  }
  const now = options.now ?? Date.now;
  const limits = options.limits ?? NO_LIMITS;
  const { http, io } = createTransport({
    pages: options.pages,
    https: options.publicUrl?.startsWith('https:'),
    clientIpHeader: options.clientIpHeader,
    connectionsPerClient: limits.connections,
  });
  const rooms = new Map<string, Room>();
  const leaderboard = openLeaderboard(options.databasePath ?? ':memory:', now);
  const ctx: Context = {
    io,
    rooms,
    now,
    publicUrl: options.publicUrl ?? null,
    leaderboard,
    roomsPerClient: limits.rooms,
    idleRoomMs: options.idleRoomMs ?? Infinity,
    joinTries: createTries(now, limits.failedJoins, JOIN_WAIT_MS),
    arm: (room) => loop.arm(room),
    publish: createPublisher(io, now, rooms, leaderboard, (room) => loop.arm(room)),
    checkPin: options.staffActions === false ? () => 'STAFF_OFF' : createPinCheck(options.staffPin, now),
  };
  const loop = startLoop(ctx, options.scheduler ?? realScheduler);
  io.on('connection', (socket) => registerHandlers(socket, ctx));

  const port = await listen(http, options.port);
  const close = () =>
    new Promise<void>((done) => {
      loop.stop();
      io.emit('restarting');
      const deadline = setTimeout(done, CLOSE_WAIT_MS);
      io.close(() => {
        clearTimeout(deadline);
        done();
      });
    }).then(leaderboard.close);
  return { port, rooms, close };
}
