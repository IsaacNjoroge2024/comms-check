import { nextPostAt, planPosts, postDue } from './bots.ts';
import { handOff, passOn, tick } from './engine.ts';
import { isLive, screenChannel, type Context, type Room } from './rooms.ts';

const DROP_AFTER_MS = 8_000;
const IDLE_ROOM_MS = 10 * 60_000;
const LOBBY_SEAT_MS = 30_000;

/** Runs `run` after `ms` and returns a function that cancels it. Tests pass a fake one. */
export type Scheduler = (run: () => void, ms: number) => () => void;

export const realScheduler: Scheduler = (run, ms) => {
  const timer = setTimeout(run, ms);
  return () => clearTimeout(timer);
};

export function startLoop({ io, rooms, now, publish }: Context, schedule: Scheduler) {
  const timers = new Map<Room, () => void>();
  let stopped = false;

  const watched = (room: Room) => (io.sockets.adapter.rooms.get(screenChannel(room.code))?.size ?? 0) > 0;
  const inUse = (room: Room) => watched(room) || room.seats.some((s) => s.socketId);

  function nextEvent(room: Room): number | null {
    const due: number[] = [];
    const match = room.match;
    // In a paused match nothing is due but the idle check, which removes a room that everyone left.
    if (match?.phase === 'RUNNING' && match.pausedAt === null) {
      due.push(Math.min(match.wave.deadline, match.endsAt));
      const postAt = room.bots && nextPostAt(room.bots);
      if (postAt !== null) due.push(postAt);
      for (const seat of room.seats) {
        const playing = match.players.includes(seat.id) || match.rejoining.includes(seat.id);
        if (seat.goneAt !== null && playing) due.push(seat.goneAt + DROP_AFTER_MS);
      }
    } else if (match?.phase !== 'RUNNING') {
      for (const seat of room.seats) {
        if (seat.goneAt === null) continue;
        due.push(seat.goneAt + (room.practice?.players.includes(seat.id) ? DROP_AFTER_MS : LOBBY_SEAT_MS));
      }
    }
    if (!inUse(room)) due.push(room.touchedAt + IDLE_ROOM_MS);
    return due.length ? Math.min(...due) : null;
  }

  function cancel(room: Room) {
    timers.get(room)?.();
    timers.delete(room);
  }

  function remove(room: Room) {
    cancel(room);
    if (isLive(rooms, room)) rooms.delete(room.code);
  }

  function fail(room: Room, error: unknown) {
    // A room that fails once would fail on every timer, so drop it and keep the others running.
    console.error(`room ${room.code} failed and was removed`, error);
    remove(room);
    io.socketsLeave(screenChannel(room.code));
  }

  function arm(room: Room) {
    cancel(room);
    if (stopped || !isLive(rooms, room)) return;
    try {
      if (room.bots) planPosts(room.bots, room.match);
      const at = nextEvent(room);
      if (at !== null) {
        timers.set(
          room,
          schedule(() => step(room), Math.max(0, at - now())),
        );
      }
    } catch (error) {
      fail(room, error);
    }
  }

  function step(room: Room) {
    timers.delete(room);
    if (stopped || !isLive(rooms, room)) return;
    try {
      const t = now();
      let changed = room.match ? tick(room.match, t) : false;
      const paused = room.match !== null && room.match.pausedAt !== null;
      if (room.bots && !paused) changed = postDue(room.bots, t) || changed;
      if (room.match?.phase === 'RUNNING' && !paused) {
        for (const seat of room.seats) {
          if (seat.goneAt !== null && t - seat.goneAt >= DROP_AFTER_MS) {
            changed = handOff(room.match, seat.id, t) || changed;
          }
        }
      }
      for (const seat of room.seats) {
        const away = seat.goneAt !== null && t - seat.goneAt >= DROP_AFTER_MS;
        if (!away || !room.practice?.players.includes(seat.id)) continue;
        if (!passOn(room.practice, seat.id)) room.practice = null;
        changed = true;
      }
      // Outside a match, free the seat of anyone who walked away.
      if (room.match?.phase !== 'RUNNING') {
        const kept = room.seats.filter((s) => s.goneAt === null || t - s.goneAt < LOBBY_SEAT_MS);
        if (kept.length !== room.seats.length) {
          room.seats = kept;
          changed = true;
        }
        if (room.bots && !kept.length) return remove(room); // nobody else can join a solo room
      }
      if (changed) publish(room);
      // A watching screen keeps its room alive, however long the booth is quiet.
      if (inUse(room)) room.touchedAt = t;
      else if (t - room.touchedAt >= IDLE_ROOM_MS) return remove(room);
      arm(room);
    } catch (error) {
      fail(room, error);
    }
  }

  // The idle clock restarts when a screen leaves, so the room is not judged by when it was last busy.
  const onLeave = (channel: string) => {
    const code = channel.slice(screenChannel('').length);
    const room = channel === screenChannel(code) ? rooms.get(code) : undefined;
    if (!room) return;
    room.touchedAt = now();
    arm(room);
  };
  io.sockets.adapter.on('leave-room', onLeave);

  return {
    arm,
    stop() {
      stopped = true;
      io.sockets.adapter.off('leave-room', onLeave);
      for (const cancel of timers.values()) cancel();
      timers.clear();
    },
  };
}
