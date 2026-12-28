import { randomBytes } from 'node:crypto';
import { Deploy, Skip, Try, Watch } from '../../shared/schemas.ts';
import { createMatch, createPractice, deploy, tryPractice } from '../engine.ts';
import { findScreenRoom, isLive, type Seat } from '../rooms.ts';
import type { Connection } from './connection.ts';

const newSeed = () => randomBytes(4).readUInt32LE();
const callsignsOf = (seats: Seat[]) => Object.fromEntries(seats.map((s) => [s.id, s.name]));

export function matchHandlers({ session, ctx: { rooms, now, publish }, on }: Connection) {
  on('match:deploy', Deploy, (action) => {
    const mine = session.mine;
    if (!mine?.room.match || !isLive(rooms, mine.room)) return { ok: false, reason: 'NO_MATCH' };
    const { reply, changed } = deploy(mine.room.match, mine.seat.id, action, now());
    if (changed) publish(mine.room);
    return reply;
  });

  on('match:practice', Watch, ({ code, screenToken }) => {
    const room = findScreenRoom(rooms, code, screenToken);
    if (!room) return { ok: false, reason: 'NOT_FOUND' };
    if (room.match || room.practice) return { ok: false, reason: 'ALREADY_RUNNING' };
    const seats = room.seats.filter((s) => s.socketId);
    if (seats.length < 2) return { ok: false, reason: 'NEED_TWO_PLAYERS' };
    const id = randomBytes(6).toString('hex');
    room.practice = createPractice(id, seats.map((s) => s.id), newSeed(), callsignsOf(seats));
    publish(room);
    return { ok: true };
  });

  // Not match:deploy: a practice tap that arrives late must never count in the match that follows.
  on('practice:deploy', Try, ({ practiceId, ...pick }) => {
    const mine = session.mine;
    if (!mine?.room.practice || !isLive(rooms, mine.room)) return { ok: false, reason: 'NO_MATCH' };
    if (mine.room.practice.id !== practiceId) return { ok: false, reason: 'STALE_WAVE' };
    const reply = tryPractice(mine.room.practice, mine.seat.id, pick);
    if (reply.ok) publish(mine.room);
    return reply;
  });

  // Any player may skip for the team. Skipping one that is already over is fine: two players may tap together.
  on('practice:skip', Skip, ({ practiceId }) => {
    const mine = session.mine;
    if (!mine || !isLive(rooms, mine.room)) return { ok: false, reason: 'NO_MATCH' };
    if (mine.room.practice?.id === practiceId) {
      mine.room.practice = null;
      publish(mine.room);
    }
    return { ok: true };
  });

  // The screen that created the room may start it, so judges need no PIN.
  on('match:start', Watch, ({ code, screenToken }) => {
    const room = findScreenRoom(rooms, code, screenToken);
    if (!room) return { ok: false, reason: 'NOT_FOUND' };
    if (room.match?.phase === 'RUNNING') return { ok: false, reason: 'ALREADY_RUNNING' };
    const seats = room.seats.filter((s) => s.socketId);
    if (seats.length < 2) return { ok: false, reason: 'NEED_TWO_PLAYERS' };
    room.seats = seats;
    room.practice = null;
    room.match = createMatch(seats.map((s) => s.id), newSeed(), now(), undefined, callsignsOf(seats));
    publish(room);
    return { ok: true };
  });
}
