import { Reset } from '../../shared/schemas.ts';
import type { Connection } from './connection.ts';

export function staffHandlers({ ctx: { rooms, publish, checkPin }, on }: Connection) {
  // Staff can stop and clear any room.
  on('staff:reset', Reset, ({ pin, code }) => {
    const rejected = checkPin(pin);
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
