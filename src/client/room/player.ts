import type { Counter, Zone } from '../../shared/game.ts';
import type { EventData, EventName, PlayerState } from '../../shared/protocol.ts';
import { createLink, type GameSocket, OFFLINE, type SendResult } from './link.ts';
import type { SeatStore } from './storage.ts';
import { FRESH_TURN, followMatch, followPractice, NOTICE_MS, type Turn } from './turn.ts';

export type PlayerView =
  | { step: 'joining' }
  | { step: 'seated'; state: PlayerState; receivedAt: number; turn: Turn }
  | { step: 'released' }
  | { step: 'replaced' };

export function createPlayerRoom(
  socket: GameSocket,
  first: string | null,
  seats: SeatStore,
  onSolo: (code: string) => void = () => {},
) {
  const link = createLink<PlayerView>(socket, { step: 'joining' }, join);
  let code = first;
  let token = code && seats.read(code);

  const forget = () => {
    token = null;
    if (code) seats.clear(code);
  };

  const keepSolo = (seat: { code: string; token: string }) => {
    ({ code, token } = seat);
    seats.write(seat.code, seat.token);
    onSolo(seat.code);
  };

  async function startSolo(): Promise<void> {
    const reply = await link.ask('match:solo', {});
    if (!reply) return link.renew();
    if (!reply.ok) return link.set({ link: 'online', view: { step: 'refused', reason: reply.reason } });
    keepSolo(reply);
    link.set({ link: 'online' });
  }

  async function join(): Promise<void> {
    if (!code) return startSolo();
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

  const follow = ({ turn, state: before }: Extract<PlayerView, { step: 'seated' }>, state: PlayerState, now: number) =>
    state.practice
      ? followPractice(turn, before.practice, state.practice)
      : followMatch(turn, before.match, state.match, now);

  const show = (state: PlayerState) => {
    const { view } = link.getSnapshot();
    const now = performance.now();
    const turn = view.step === 'seated' ? follow(view, state, now) : FRESH_TURN;
    link.set({ view: { step: 'seated', state, receivedAt: now, turn } });
  };

  const setTurn = (change: Partial<Turn>) => {
    const { view } = link.getSnapshot();
    if (view.step === 'seated') link.set({ view: { ...view, turn: { ...view.turn, ...change } } });
  };

  async function send<E extends EventName>(event: E, data: EventData<E>): Promise<SendResult<E>> {
    if (link.getSnapshot().link !== 'online') return OFFLINE;
    return (await link.ask(event, data)) ?? OFFLINE;
  }

  const deploy = (action: EventData<'match:deploy'>) => send('match:deploy', action);

  const unsolved = (practiceId: string) => {
    const { view } = link.getSnapshot();
    const practice = view.step === 'seated' ? view.state.practice : null;
    return practice?.id === practiceId && !practice.solvedBy;
  };

  async function tryPractice(practiceId: string, counter: Counter, zone: Zone) {
    setTurn({ picked: null, sending: zone, result: null, refusal: null });
    const reply = await send('practice:deploy', { practiceId, counter, zone });
    if (!unsolved(practiceId)) return; // a late answer must not show after the solve, or in what comes next
    if (!reply.ok) return setTurn({ sending: null, refusal: reply.reason });
    setTurn({ sending: null, result: { zone, hit: reply.hit, until: Number.POSITIVE_INFINITY } });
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
      socket.on('expired', () => {
        forget();
        socket.disconnect();
        link.set({ link: 'online', view: { step: 'refused', reason: 'NOT_FOUND' } });
      });
      return link.open();
    },
    retry() {
      const { view } = link.getSnapshot();
      const saved = (code && seats.read(code)) ?? token;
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
      if (view.step !== 'seated' || !view.turn.picked || view.turn.sending) return;
      if (view.state.practice) return tryPractice(view.state.practice.id, view.turn.picked, zone);
      if (!view.state.match) return;
      const action = { waveId: view.state.match.waveId, counter: view.turn.picked, zone };
      setTurn({ picked: null, sending: zone, result: null, refusal: null });
      const reply = await deploy(action);
      if (!reply.ok) return setTurn({ sending: null, refusal: reply.reason });
      setTurn({ sending: null, result: { zone, hit: reply.hit, until: performance.now() + NOTICE_MS } });
    },
    async skipPractice() {
      const { view } = link.getSnapshot();
      if (view.step !== 'seated' || !view.state.practice) return;
      const practiceId = view.state.practice.id;
      const reply = await send('practice:skip', { practiceId });
      if (!reply.ok && unsolved(practiceId)) setTurn({ refusal: reply.reason });
    },
    async playAgain() {
      const reply = await send('match:solo', {});
      if (reply.ok) keepSolo(reply);
      else setTurn({ refusal: reply.reason });
    },
    dismiss: () => setTurn({ refusal: null }),
  };
}
