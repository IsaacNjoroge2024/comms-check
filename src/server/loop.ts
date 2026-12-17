import { handOff, tick } from './engine.ts';
import { screenChannel, type Context } from './rooms.ts';

const DROP_AFTER_MS = 8_000;
const IDLE_ROOM_MS = 10 * 60_000;
const LOBBY_SEAT_MS = 30_000;

export function startLoop({ io, rooms, now, publish }: Context) {
  const loop = setInterval(() => {
    const t = now();
    for (const room of rooms.values()) {
      try {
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
        const watched = (io.sockets.adapter.rooms.get(screenChannel(room.code))?.size ?? 0) > 0;
        if (watched || room.seats.some((s) => s.socketId)) room.touchedAt = t;
        else if (t - room.touchedAt > IDLE_ROOM_MS) rooms.delete(room.code);
      } catch (error) {
        // A room that fails once would fail on every tick, so drop it and keep the others running.
        console.error(`room ${room.code} failed and was removed`, error);
        io.socketsLeave(screenChannel(room.code));
        rooms.delete(room.code);
      }
    }
  }, 100);
  return () => clearInterval(loop);
}
