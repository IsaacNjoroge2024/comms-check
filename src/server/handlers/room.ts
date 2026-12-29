import { Create, Join, Watch } from '../../shared/schemas.ts';
import { rejoin } from '../engine.ts';
import { MAX_ROOMS, createRoom, createSeat, findScreenRoom, isLive, screenChannel } from '../rooms.ts';
import { same } from '../security.ts';
import type { Connection } from './connection.ts';

export function roomHandlers({ socket, session, ctx, on }: Connection) {
  const { io, rooms, now, publicUrl, leaderboard, publish } = ctx;

  on('room:create', Create, () => {
    if (session.created && isLive(rooms, session.created)) return { ok: false, reason: 'ALREADY_CREATED' };
    if (rooms.size >= MAX_ROOMS) return { ok: false, reason: 'SERVER_FULL' };
    const room = createRoom(rooms, now());
    session.created = room;
    socket.join(screenChannel(room.code));
    return { ok: true, code: room.code, screenToken: room.screenToken, publicUrl, best: leaderboard.best() };
  });

  on('room:watch', Watch, ({ code, screenToken }) => {
    const room = findScreenRoom(rooms, code, screenToken);
    if (!room) return { ok: false, reason: 'NOT_FOUND' };
    socket.join(screenChannel(code));
    publish(room);
    return { ok: true, publicUrl };
  });

  // A join without a token creates a seat. A join with one takes that seat back and never creates another.
  on('room:join', Join, ({ code, token }) => {
    const room = rooms.get(code);
    if (!room) return { ok: false, reason: 'NOT_FOUND' };
    if (session.mine && isLive(rooms, session.mine.room)) return { ok: false, reason: 'ALREADY_JOINED' };
    let seat = token ? room.seats.find((s) => same(s.token, token)) : undefined;
    if (!seat) {
      if (room.bots) return { ok: false, reason: 'NOT_FOUND' }; // a solo room is private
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
