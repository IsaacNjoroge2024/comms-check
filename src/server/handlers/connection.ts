import type { z } from 'zod';
import type { EventData, EventName, EventReply } from '../../shared/protocol.ts';
import type { GameSocket } from '../http.ts';
import type { Context, Room, Seat } from '../rooms.ts';
import { log } from '../log.ts';
import { createRateLimit } from '../security.ts';

export interface Session {
  created: Room | null;
  mine: { room: Room; seat: Seat } | null;
}

export type On = <E extends EventName>(
  event: E,
  schema: z.ZodType<EventData<E>>,
  handle: (data: EventData<E>) => EventReply<E>,
) => void;

export interface Connection {
  socket: GameSocket;
  ctx: Context;
  session: Session;
  limit: ReturnType<typeof createRateLimit>;
  on: On;
}

export function createConnection(socket: GameSocket, ctx: Context): Connection {
  const limit = createRateLimit(ctx.now);
  const session: Session = { created: null, mine: null };

  // Every handler validates its input and always answers through `ack`.
  const on: On = (event, schema, handle) => {
    socket.on(event, ((raw: unknown, ack: unknown) => {
      if (typeof ack !== 'function') return;
      if (!limit.allow()) return ack({ ok: false, reason: 'SLOW_DOWN' });
      const parsed = schema.safeParse(raw);
      if (!parsed.success) return ack({ ok: false, reason: 'BAD_MESSAGE' });
      try {
        ack(handle(parsed.data));
      } catch (error) {
        log('error', 'handler_failed', { message: event }, error);
        ack({ ok: false, reason: 'SERVER_ERROR' });
      }
    }) as never); // Socket.IO cannot type a listener for a generic event name
  };

  return { socket, ctx, session, limit, on };
}
