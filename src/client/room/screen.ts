import type { ScreenState } from '../../shared/protocol.ts';
import { createLink, type GameSocket, OFFLINE, type SendResult } from './link.ts';
import type { RoomStore } from './storage.ts';

export type ScreenView =
  | { step: 'opening' }
  | { step: 'replacing' }
  | { step: 'expired' }
  | { step: 'open'; code: string; publicUrl: string | null; state: ScreenState; receivedAt: number };

const EMPTY: ScreenState = { lobby: [], match: null, practice: null, board: null, best: null };

export function createScreenRoom(socket: GameSocket, saved: RoomStore) {
  const link = createLink<ScreenView>(socket, { step: 'opening' }, enter);
  let room = saved.read();
  let publicUrl: string | null = null;

  const show = (code: string, state: ScreenState) =>
    link.set({ view: { step: 'open', code, publicUrl, state, receivedAt: performance.now() } });

  async function create(): Promise<void> {
    const reply = await link.ask('room:create', {});
    if (!reply) return link.renew();
    if (!reply.ok) {
      if (reply.reason === 'ALREADY_CREATED') return link.renew();
      return link.set({ link: 'online', view: { step: 'refused', reason: reply.reason } });
    }
    room = { code: reply.code, screenToken: reply.screenToken };
    saved.write(room);
    publicUrl = reply.publicUrl;
    show(room.code, { ...EMPTY, best: reply.best });
    link.set({ link: 'online' });
  }

  async function replace() {
    room = null;
    saved.clear();
    link.set({ view: { step: 'replacing' } });
    await create();
  }

  async function enter(): Promise<void> {
    if (!room) return create();
    const reply = await link.ask('room:watch', room);
    if (!reply) return link.renew();
    if (reply.ok) {
      publicUrl = reply.publicUrl;
      const { view } = link.getSnapshot();
      return link.set({ link: 'online', view: view.step === 'open' ? { ...view, publicUrl } : view });
    }
    if (reply.reason === 'NOT_FOUND' || reply.reason === 'BAD_MESSAGE') return replace();
    link.set({ link: 'online', view: { step: 'refused', reason: reply.reason } });
  }

  async function send(event: 'match:practice' | 'match:start' | 'room:next'): Promise<SendResult<typeof event>> {
    if (!room || link.getSnapshot().link !== 'online') return OFFLINE;
    const reply = await link.ask(event, room);
    if (reply && !reply.ok && reply.reason === 'NOT_FOUND') void replace();
    return reply ?? OFFLINE;
  }

  return {
    subscribe: link.subscribe,
    getSnapshot: link.getSnapshot,
    start() {
      socket.on('screen', (state) => {
        if (room) show(room.code, state);
      });
      // Disconnecting here stops Socket.IO from reconnecting and opening a room that nobody needs.
      socket.on('expired', () => {
        room = null;
        saved.clear();
        socket.disconnect();
        link.set({ view: { step: 'expired' } });
      });
      return link.open();
    },
    retry: link.retry,
    startPractice: () => send('match:practice'),
    startMatch: () => send('match:start'),
    nextTeam: () => send('room:next'),
  };
}
