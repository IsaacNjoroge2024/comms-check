import { Create, Join, Watch } from '../../shared/schemas.ts';
import { rejoin } from '../engine.ts';
import { logLimit } from '../log.ts';
import { createRoom, createSeat, findScreenRoom, isLive, refuseRoom, screenChannel } from '../rooms.ts';
import { same } from '../security.ts';
import type { Connection } from './connection.ts';

export function roomHandlers({ socket, session, ctx, on }: Connection) {
  const { io, rooms, now, publicUrl, leaderboard, joinTries, arm, publish } = ctx;
  const { client } = socket.data;

  // A screen shows one room, so watching another ends the first.
  const watch = (code: string) => {
    const channel = screenChannel(code);
    for (const other of socket.rooms) if (other !== socket.id && other !== channel) socket.leave(other);
    socket.join(channel);
  };

  on('room:create', Create, () => {
    if (session.created && isLive(rooms, session.created)) return { ok: false, reason: 'ALREADY_CREATED' };
    const refused = refuseRoom(ctx, client);
    if (refused) return { ok: false, reason: refused };
    const room = createRoom(rooms, now(), client);
    session.created = room;
    watch(room.code);
    arm(room);
    return { ok: true, code: room.code, screenToken: room.screenToken, publicUrl, best: leaderboard.best() };
  });

  on('room:watch', Watch, ({ code, screenToken }) => {
    const room = findScreenRoom(rooms, code, screenToken);
    if (!room) return { ok: false, reason: 'NOT_FOUND' };
    watch(code);
    publish(room);
    return { ok: true, publicUrl };
  });

  // A join without a token creates a seat. A join with one takes that seat back and never creates another.
  on('room:join', Join, ({ code, token }) => {
    const room = rooms.get(code);
    let seat = token ? room?.seats.find((s) => same(s.token, token)) : undefined;
    // Only a phone with a seat may skip the wait, or guessing would go on with an invented token.
    if (!seat && joinTries.blocked(client)) {
      logLimit('failed_joins');
      return { ok: false, reason: 'TRY_LATER' };
    }
    if (!room || (room.bots && !seat)) {
      joinTries.fail(client); // a solo room is private, so it counts as not found
      return { ok: false, reason: 'NOT_FOUND' };
    }
    if (session.mine && isLive(rooms, session.mine.room)) return { ok: false, reason: 'ALREADY_JOINED' };
    if (!seat) {
      if (room.match?.phase === 'RUNNING') return { ok: false, reason: 'MATCH_IN_PROGRESS' };
      if (room.match) return { ok: false, reason: 'WAIT_FOR_NEXT_TEAM' };
      if (token) return { ok: false, reason: 'SEAT_GONE' };
      if (room.seats.length >= 5) return { ok: false, reason: 'ROOM_FULL' };
      seat = createSeat(room);
    } else if (seat.socketId) {
      const older = io.sockets.sockets.get(seat.socketId);
      older?.emit('replaced');
      older?.disconnect(true); // newest tab wins
    }
    seat.socketId = socket.id;
    seat.goneAt = null;
    if (room.match) rejoin(room.match, seat.id, now());
    session.mine = { room, seat };
    publish(room);
    return { ok: true, token: seat.token };
  });

  // After the debrief, the screen clears the room for the next team.
  on('room:next', Watch, ({ code, screenToken }) => {
    const room = findScreenRoom(rooms, code, screenToken);
    if (!room) return { ok: false, reason: 'NOT_FOUND' };
    if (room.match?.phase === 'RUNNING') return { ok: false, reason: 'ALREADY_RUNNING' };
    for (const seat of room.seats) {
      if (!seat.socketId) continue;
      io.to(seat.socketId).emit('released');
      io.sockets.sockets.get(seat.socketId)?.disconnect(true);
    }
    room.seats = [];
    room.match = null;
    room.practice = null;
    publish(room);
    return { ok: true };
  });
}
