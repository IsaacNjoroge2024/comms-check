import type { EventData, PlayerState } from '../../shared/protocol.ts';
import { createLink, type GameSocket, OFFLINE, type SendResult } from './link.ts';
import type { SeatStore } from './storage.ts';

export type PlayerView =
  | { step: 'joining' }
  | { step: 'seated'; state: PlayerState; receivedAt: number }
  | { step: 'released' }
  | { step: 'replaced' };

export function createPlayerRoom(socket: GameSocket, code: string, seats: SeatStore) {
  const link = createLink<PlayerView>(socket, { step: 'joining' }, join);
  let token = seats.read(code);

  const forget = () => {
    token = null;
    seats.clear(code);
  };

  async function join(): Promise<void> {
    const { view } = link.getSnapshot();
    const played = view.step === 'seated' && view.state.match !== null;
    const reply = await link.ask('room:join', token ? { code, token } : { code });
    if (!reply) return link.renew();
    if (reply.ok) {
      // A new seat after a match means Next team was pressed while this phone was offline.
      if (played && reply.token !== token) return release();
      token = reply.token;
      seats.write(code, token);
      return link.set({ link: 'online' });
    }
    if (reply.reason === 'ALREADY_JOINED') return link.renew();
    if (reply.reason === 'NOT_FOUND' || reply.reason === 'BAD_MESSAGE') forget();
    link.set({ link: 'online', view: { step: 'refused', reason: reply.reason } });
  }

  // Disconnecting here stops Socket.IO from reconnecting and taking the seat back.
  const leave = (step: 'released' | 'replaced') => {
    socket.disconnect();
    link.set({ view: { step } });
  };

  const release = () => {
    forget();
    leave('released');
  };

  return {
    subscribe: link.subscribe,
    getSnapshot: link.getSnapshot,
    start() {
      socket.on('player', (state) => link.set({ view: { step: 'seated', state, receivedAt: performance.now() } }));
      socket.on('released', release);
      socket.on('replaced', () => leave('replaced'));
      return link.open();
    },
    retry() {
      token = seats.read(code) ?? token;
      link.retry();
    },
    async deploy(action: EventData<'match:deploy'>): Promise<SendResult<'match:deploy'>> {
      if (link.getSnapshot().link !== 'online') return OFFLINE;
      return (await link.ask('match:deploy', action)) ?? OFFLINE;
    },
  };
}
