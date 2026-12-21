import type { Counter, Zone } from '../../shared/game.ts';
import type { EventData, PlayerState } from '../../shared/protocol.ts';
import { createLink, type GameSocket, OFFLINE, type SendResult } from './link.ts';
import type { SeatStore } from './storage.ts';
import { FRESH_TURN, followMatch, NOTICE_MS, type Turn } from './turn.ts';

export type PlayerView =
  | { step: 'joining' }
  | { step: 'seated'; state: PlayerState; receivedAt: number; turn: Turn }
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
    const reply = await link.ask('room:join', token ? { code, token } : { code });
    if (!reply) return link.renew();
    if (reply.ok) {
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

  const show = (state: PlayerState) => {
    const { view } = link.getSnapshot();
    const now = performance.now();
    const turn = view.step === 'seated' ? followMatch(view.turn, view.state.match, state.match, now) : FRESH_TURN;
    link.set({ view: { step: 'seated', state, receivedAt: now, turn } });
  };

  const setTurn = (change: Partial<Turn>) => {
    const { view } = link.getSnapshot();
    if (view.step === 'seated') link.set({ view: { ...view, turn: { ...view.turn, ...change } } });
  };

  async function deploy(action: EventData<'match:deploy'>): Promise<SendResult<'match:deploy'>> {
    if (link.getSnapshot().link !== 'online') return OFFLINE;
    return (await link.ask('match:deploy', action)) ?? OFFLINE;
  }

  return {
    subscribe: link.subscribe,
    getSnapshot: link.getSnapshot,
    start() {
      socket.on('player', show);
      socket.on('released', () => {
        forget();
        leave('released');
      });
      socket.on('replaced', () => leave('replaced'));
      return link.open();
    },
    retry() {
      const { view } = link.getSnapshot();
      const saved = seats.read(code) ?? token;
      if (view.step === 'refused' && view.reason === 'SEAT_GONE' && saved === token) forget();
      else token = saved;
      link.retry();
    },
    deploy,
    pick(counter: Counter) {
      const { view } = link.getSnapshot();
      if (view.step !== 'seated') return;
      setTurn({ picked: view.turn.picked === counter ? null : counter, result: null, refusal: null });
    },
    async fire(zone: Zone) {
      const { view } = link.getSnapshot();
      if (view.step !== 'seated' || !view.state.match || !view.turn.picked || view.turn.sending) return;
      const action = { waveId: view.state.match.waveId, counter: view.turn.picked, zone };
      setTurn({ picked: null, sending: zone, result: null, refusal: null });
      const reply = await deploy(action);
      if (!reply.ok) return setTurn({ sending: null, refusal: reply.reason });
      setTurn({ sending: null, result: { zone, hit: reply.hit, until: performance.now() + NOTICE_MS } });
    },
    dismiss: () => setTurn({ refusal: null }),
  };
}
