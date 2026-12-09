// Room server. One process, state in memory. Phones only ever receive playerView().
import { createServer, type RequestListener } from 'node:http';
import { randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { Server, type Socket } from 'socket.io';
import { z } from 'zod';
import { COUNTERS, ZONES, createMatch, deploy, handOff, playerView, publicView, tick, type Match } from './engine.ts';

const MAX_ROOMS = 50;
const DROP_AFTER_MS = 8_000;
const IDLE_ROOM_MS = 10 * 60_000;
const LOBBY_SEAT_MS = 30_000;
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no 0/O or 1/I/L
const CALLSIGNS = ['Falcon', 'Comet', 'Raven', 'Tiger', 'Nova', 'Orca', 'Lynx', 'Bolt'];

interface Seat { id: string; token: string; name: string; socketId: string | null; goneAt: number | null }
interface Room { code: string; screenToken: string; seats: Seat[]; match: Match | null; touchedAt: number }

const Join = z.object({ code: z.string().length(4), token: z.string().max(64).optional() });
const Watch = z.object({ code: z.string().length(4), screenToken: z.string().max(64) });
const Deploy = z.object({
  waveId: z.number().int().positive(),
  counter: z.enum(COUNTERS),
  zone: z.enum(ZONES),
});
const Reset = z.object({ pin: z.string().max(64), code: z.string().length(4) });

const same = (a: string, b: string) => {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

export function startServer(options: {
  port: number;
  staffPin: string;
  now?: () => number;
  pages?: RequestListener;
}) {
  if (options.staffPin.length < 10) throw new Error('STAFF_PIN must be at least 10 characters');
  let pinBlockedUntil = 0;
  const now = options.now ?? Date.now;
  const http = createServer(options.pages ?? ((_req, res) => res.writeHead(404).end()));
  // CORS settings do not protect WebSocket connections, so check Origin ourselves.
  // Browsers always send it. Tools without it (tests, curl) are not browsers.
  const io = new Server(http, {
    maxHttpBufferSize: 4_000,
    allowRequest: (req, decide) => {
      const origin = req.headers.origin;
      if (!origin) return decide(null, true);
      let host = '';
      try { host = new URL(origin).host; } catch { /* malformed: refused below */ }
      decide(null, host === req.headers.host);
    },
  });
  const rooms = new Map<string, Room>();

  const publish = (room: Room) => {
    const t = now();
    room.touchedAt = t;
    const lobby = room.seats.map((s) => ({ id: s.id, name: s.name, online: s.socketId !== null }));
    io.to(`screen:${room.code}`).emit('screen', { lobby, match: room.match && publicView(room.match, t) });
    for (const seat of room.seats) {
      if (!seat.socketId) continue;
      io.to(seat.socketId).emit('player', {
        lobby,
        seat: { id: seat.id, name: seat.name },
        match: room.match && playerView(room.match, seat.id, t),
      });
    }
  };

  const loop = setInterval(() => {
    const t = now();
    for (const room of rooms.values()) {
      let changed = room.match ? tick(room.match, t) : false;
      if (room.match?.phase === 'RUNNING') {
        for (const seat of room.seats) {
          if (seat.goneAt !== null && t - seat.goneAt >= DROP_AFTER_MS) {
            changed = handOff(room.match, seat.id, t) || changed;
          }
        }
      }
      // Outside a match, free the seat of anyone who walked away.
      if (room.match?.phase !== 'RUNNING') {
        const kept = room.seats.filter((s) => s.goneAt === null || t - s.goneAt < LOBBY_SEAT_MS);
        if (kept.length !== room.seats.length) {
          room.seats = kept;
          changed = true;
        }
      }
      if (changed) publish(room);
      // A watching screen keeps its room alive, however long the booth is quiet.
      const watched = (io.sockets.adapter.rooms.get(`screen:${room.code}`)?.size ?? 0) > 0;
      if (watched || room.seats.some((s) => s.socketId)) room.touchedAt = t;
      else if (t - room.touchedAt > IDLE_ROOM_MS) rooms.delete(room.code);
    }
  }, 100);

  io.on('connection', (socket: Socket) => {
    let budget = 20; // simple per-socket rate limit: 20 messages a second
    const refill = setInterval(() => (budget = 20), 1000);
    let mine: { room: Room; seat: Seat } | null = null;

    // Every handler validates its input and always answers through `ack`.
    const on = <T>(event: string, schema: z.ZodType<T>, handle: (data: T) => object) => {
      socket.on(event, (raw: unknown, ack: unknown) => {
        if (typeof ack !== 'function') return;
        if (budget-- <= 0) return ack({ ok: false, reason: 'SLOW_DOWN' });
        const parsed = schema.safeParse(raw);
        if (!parsed.success) return ack({ ok: false, reason: 'BAD_MESSAGE' });
        try {
          ack(handle(parsed.data));
        } catch (error) {
          console.error(`handler failed: ${event}`, error);
          ack({ ok: false, reason: 'SERVER_ERROR' });
        }
      });
    };

    let created = false;
    on('room:create', z.object({}), () => {
      if (created) return { ok: false, reason: 'ALREADY_CREATED' };
      if (rooms.size >= MAX_ROOMS) return { ok: false, reason: 'SERVER_FULL' };
      let code = '';
      do code = Array.from({ length: 4 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join('');
      while (rooms.has(code));
      const room: Room = { code, screenToken: randomBytes(16).toString('hex'), seats: [], match: null, touchedAt: now() };
      rooms.set(code, room);
      created = true;
      socket.join(`screen:${code}`);
      return { ok: true, code, screenToken: room.screenToken };
    });

    on('room:watch', Watch, ({ code, screenToken }) => {
      const room = rooms.get(code);
      if (!room || !same(room.screenToken, screenToken)) return { ok: false, reason: 'NOT_FOUND' };
      socket.join(`screen:${code}`);
      queueMicrotask(() => publish(room));
      return { ok: true };
    });

    // First join creates a seat. Joining again with the token takes the same seat back.
    on('room:join', Join, ({ code, token }) => {
      const room = rooms.get(code.toUpperCase());
      if (!room) return { ok: false, reason: 'NOT_FOUND' };
      if (mine) return { ok: false, reason: 'ALREADY_JOINED' };
      let seat = token ? room.seats.find((s) => same(s.token, token)) : undefined;
      if (!seat) {
        if (room.match?.phase === 'RUNNING') return { ok: false, reason: 'MATCH_IN_PROGRESS' };
        if (room.match) return { ok: false, reason: 'WAIT_FOR_NEXT_TEAM' };
        if (room.seats.length >= 5) return { ok: false, reason: 'ROOM_FULL' };
        const free = CALLSIGNS.filter((n) => !room.seats.some((s) => s.name === n));
        seat = {
          id: randomBytes(6).toString('hex'),
          token: randomBytes(16).toString('hex'),
          name: free[randomInt(free.length)]!,
          socketId: null,
          goneAt: null,
        };
        room.seats.push(seat);
      } else if (seat.socketId) {
        io.sockets.sockets.get(seat.socketId)?.disconnect(true); // newest tab wins
      }
      seat.socketId = socket.id;
      seat.goneAt = null;
      mine = { room, seat };
      queueMicrotask(() => publish(room));
      return { ok: true, token: seat.token };
    });

    on('match:deploy', Deploy, (action) => {
      if (!mine?.room.match || !rooms.has(mine.room.code)) return { ok: false, reason: 'NO_MATCH' };
      const reply = deploy(mine.room.match, mine.seat.id, action, now());
      queueMicrotask(() => publish(mine!.room));
      return reply;
    });

    // The screen that created the room may start it, so judges need no PIN.
    on('match:start', Watch, ({ code, screenToken }) => {
      const room = rooms.get(code);
      if (!room || !same(room.screenToken, screenToken)) return { ok: false, reason: 'NOT_FOUND' };
      if (room.match?.phase === 'RUNNING') return { ok: false, reason: 'ALREADY_RUNNING' };
      const seats = room.seats.filter((s) => s.socketId);
      if (seats.length < 2) return { ok: false, reason: 'NEED_TWO_PLAYERS' };
      room.seats = seats;
      room.match = createMatch(seats.map((s) => s.id), randomBytes(4).readUInt32LE(), now());
      queueMicrotask(() => publish(room));
      return { ok: true };
    });

    // After the debrief, the screen clears the room for the next team.
    on('room:next', Watch, ({ code, screenToken }) => {
      const room = rooms.get(code);
      if (!room || !same(room.screenToken, screenToken)) return { ok: false, reason: 'NOT_FOUND' };
      if (room.match?.phase === 'RUNNING') return { ok: false, reason: 'ALREADY_RUNNING' };
      for (const seat of room.seats) {
        if (!seat.socketId) continue;
        io.to(seat.socketId).emit('released');
        io.sockets.sockets.get(seat.socketId)?.disconnect(true);
      }
      room.seats = [];
      room.match = null;
      queueMicrotask(() => publish(room));
      return { ok: true };
    });

    // Staff can stop and clear any room. A wrong PIN pauses PIN checks for a second.
    on('staff:reset', Reset, ({ pin, code }) => {
      if (now() < pinBlockedUntil) return { ok: false, reason: 'TRY_LATER' };
      if (!same(pin, options.staffPin)) {
        pinBlockedUntil = now() + 1_000;
        return { ok: false, reason: 'BAD_PIN' };
      }
      const room = rooms.get(code);
      if (!room) return { ok: false, reason: 'NOT_FOUND' };
      room.match = null;
      room.seats = room.seats.filter((s) => s.socketId);
      queueMicrotask(() => publish(room));
      return { ok: true };
    });

    socket.on('disconnect', () => {
      clearInterval(refill);
      if (mine && mine.seat.socketId === socket.id) {
        mine.seat.socketId = null; // keep the seat so the phone can come back
        mine.seat.goneAt = now();
        publish(mine.room);
      }
    });
  });

  return new Promise<{ port: number; rooms: Map<string, Room>; close: () => Promise<void> }>((resolve) => {
    http.listen(options.port, '0.0.0.0', () => {
      const address = http.address();
      resolve({
        port: typeof address === 'object' && address ? address.port : options.port,
        rooms,
        close: () => new Promise<void>((done) => { clearInterval(loop); io.close(() => done()); }),
      });
    });
  });
}
