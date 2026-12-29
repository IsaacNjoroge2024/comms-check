import { Pause, Reset, Staff } from '../../shared/schemas.ts';
import { pause } from '../engine.ts';
import { resumeRoom, staffView } from '../rooms.ts';
import type { Connection } from './connection.ts';

// Every handler checks the PIN first, so nobody can learn which rooms exist without it.
export function staffHandlers({ socket, ctx: { rooms, now, publish, checkPin }, on }: Connection) {
  const client = socket.handshake.address;

  on('staff:rooms', Staff, ({ pin }) => {
    const rejected = checkPin(pin, client);
    if (rejected) return { ok: false, reason: rejected };
    const t = now();
    return { ok: true, rooms: Array.from(rooms.values(), (room) => staffView(room, t)) };
  });

  // Names the state it wants, so two staff members pressing at once do not undo each other.
  on('staff:pause', Pause, ({ pin, code, paused }) => {
    const rejected = checkPin(pin, client);
    if (rejected) return { ok: false, reason: rejected };
    const room = rooms.get(code);
    if (!room) return { ok: false, reason: 'NOT_FOUND' };
    if (room.match?.phase !== 'RUNNING') return { ok: false, reason: 'NO_MATCH' };
    if (!paused) resumeRoom(room, now());
    const running = !paused || pause(room.match, now());
    publish(room);
    return running ? { ok: true } : { ok: false, reason: 'NO_MATCH' };
  });

  // Staff can stop and clear any room.
  on('staff:reset', Reset, ({ pin, code }) => {
    const rejected = checkPin(pin, client);
    if (rejected) return { ok: false, reason: rejected };
    const room = rooms.get(code);
    if (!room) return { ok: false, reason: 'NOT_FOUND' };
    room.match = null;
    room.practice = null;
    room.seats = room.seats.filter((s) => s.socketId);
    publish(room);
    return { ok: true };
  });
}
