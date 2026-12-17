import { randomBytes } from 'node:crypto';
import { Deploy, Watch } from '../../shared/schemas.ts';
import { createMatch, deploy } from '../engine.ts';
import { findScreenRoom, isLive } from '../rooms.ts';
import type { Connection } from './connection.ts';

export function matchHandlers({ session, ctx: { rooms, now, publish }, on }: Connection) {
  on('match:deploy', Deploy, (action) => {
    const mine = session.mine;
    if (!mine?.room.match || !isLive(rooms, mine.room)) return { ok: false, reason: 'NO_MATCH' };
    const reply = deploy(mine.room.match, mine.seat.id, action, now());
    queueMicrotask(() => publish(mine.room));
    return reply;
  });

  // The screen that created the room may start it, so judges need no PIN.
  on('match:start', Watch, ({ code, screenToken }) => {
    const room = findScreenRoom(rooms, code, screenToken);
    if (!room) return { ok: false, reason: 'NOT_FOUND' };
    if (room.match?.phase === 'RUNNING') return { ok: false, reason: 'ALREADY_RUNNING' };
    const seats = room.seats.filter((s) => s.socketId);
    if (seats.length < 2) return { ok: false, reason: 'NEED_TWO_PLAYERS' };
    room.seats = seats;
    const callsigns = Object.fromEntries(seats.map((s) => [s.id, s.name]));
    room.match = createMatch(seats.map((s) => s.id), randomBytes(4).readUInt32LE(), now(), undefined, callsigns);
    queueMicrotask(() => publish(room));
    return { ok: true };
  });
}
