import type { GameSocket } from '../http.ts';
import { isLive, type Context } from '../rooms.ts';
import { createConnection } from './connection.ts';
import { matchHandlers } from './match.ts';
import { roomHandlers } from './room.ts';
import { staffHandlers } from './staff.ts';

export function registerHandlers(socket: GameSocket, ctx: Context) {
  const connection = createConnection(socket, ctx);
  roomHandlers(connection);
  matchHandlers(connection);
  staffHandlers(connection);

  socket.on('disconnect', () => {
    connection.limit.stop();
    const { mine } = connection.session;
    if (mine && mine.seat.socketId === socket.id) {
      mine.seat.socketId = null; // keep the seat so the phone can come back
      mine.seat.goneAt = ctx.now();
      if (isLive(ctx.rooms, mine.room)) ctx.publish(mine.room);
    }
  });
}
