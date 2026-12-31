import type { Socket } from 'socket.io-client';
import {
  type ClientToServerEvents,
  type EventData,
  type EventName,
  type EventReply,
  PROTOCOL_MISMATCH,
  type Reason,
  REASONS,
  type ServerToClientEvents,
} from '../../shared/protocol.ts';

export type GameSocket = Socket<ServerToClientEvents, ClientToServerEvents>;
type LinkStatus = 'connecting' | 'online' | 'lost';
type SharedView = { step: 'refused'; reason: Reason } | { step: 'outdated' };
export type Snapshot<View> = { link: LinkStatus; restarting: boolean; view: View | SharedView };
export type SendResult<E extends EventName> = EventReply<E> | { ok: false; reason: 'OFFLINE' };

export const OFFLINE = { ok: false, reason: 'OFFLINE' } as const;
const RETRY_MS = 1_000;

export function createLink<View>(socket: GameSocket, first: View, enter: () => Promise<void>) {
  let snapshot: Snapshot<View> = { link: 'connecting', restarting: false, view: first };
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  let entered = false;
  const listeners = new Set<() => void>();

  const set = (change: Partial<Snapshot<View>>) => {
    snapshot = { ...snapshot, ...change };
    if (change.link === 'online') snapshot.restarting = false;
    for (const listener of listeners) listener();
  };

  const retryLater = () => {
    clearTimeout(retryTimer);
    retryTimer = setTimeout(() => socket.connect(), RETRY_MS);
  };

  return {
    set,
    getSnapshot: () => snapshot,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },

    async ask<E extends EventName>(event: E, data: EventData<E>): Promise<EventReply<E> | null> {
      if (!socket.connected) return null;
      try {
        return await (socket as Socket).emitWithAck(event, data);
      } catch {
        return null;
      }
    },

    /** A new connection is a new session on the server, which clears a half-finished join or create. */
    renew() {
      if (!socket.connected) return;
      socket.disconnect();
      socket.connect();
    },

    retry() {
      entered = socket.connected;
      set({ link: 'connecting', view: first });
      if (socket.connected) void enter();
      else socket.connect();
    },

    open() {
      socket.on('connect', () => {
        entered = true;
        void enter();
      });
      socket.on('restarting', () => set({ restarting: true }));
      socket.on('disconnect', (reason) => {
        set({ link: 'lost' });
        if (reason === 'io server disconnect') retryLater();
      });
      socket.on('connect_error', (error) => {
        if (error.message === PROTOCOL_MISMATCH) return set({ view: { step: 'outdated' } });
        const reason = REASONS.find((each) => each === error.message);
        // The server may still count this page's lost connection for a few seconds, so then keep trying.
        if (reason && !entered) return set({ link: 'online', view: { step: 'refused', reason } });
        set({ link: 'lost' });
        if (!socket.active) retryLater();
      });
      // Strict mode starts, stops and starts at once: wait a moment, so that only one connection is opened.
      retryTimer = setTimeout(() => socket.connect());
      return () => {
        clearTimeout(retryTimer);
        socket.off();
        socket.disconnect();
      };
    },
  };
}
