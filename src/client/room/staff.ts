import type { Ack, Reason, StaffRoom } from '../../shared/protocol.ts';
import { createLink, type GameSocket, OFFLINE } from './link.ts';

export type StaffView =
  | { step: 'locked'; checking: boolean; refusal: Reason | null }
  | { step: 'open'; rooms: StaffRoom[] };

const REFRESH_MS = 2_000;

export function createStaffRoom(socket: GameSocket) {
  const link = createLink<StaffView>(socket, { step: 'locked', checking: false, refusal: null }, refresh);
  let pin: string | null = null; // kept in memory only: a refresh asks for it again
  let timer: ReturnType<typeof setTimeout> | undefined;

  const refreshLater = () => {
    clearTimeout(timer);
    if (socket.connected) timer = setTimeout(refresh, REFRESH_MS);
  };

  async function refresh(): Promise<void> {
    if (pin === null) return link.set({ link: 'online' });
    const reply = await link.ask('staff:rooms', { pin });
    if (!reply) return link.renew();
    if (reply.ok) {
      link.set({ link: 'online', view: { step: 'open', rooms: reply.rooms } });
      return refreshLater();
    }
    const { reason } = reply;
    const final = reason === 'BAD_PIN' || reason === 'STAFF_OFF';
    if (link.getSnapshot().view.step === 'open' && !final) {
      link.set({ link: 'online' });
      return refreshLater();
    }
    pin = null;
    link.set({
      link: 'online',
      view: reason === 'STAFF_OFF' ? { step: 'refused', reason } : { step: 'locked', checking: false, refusal: reason },
    });
  }

  async function act(send: (pin: string) => Promise<Ack | null>) {
    if (pin === null || link.getSnapshot().link !== 'online') return OFFLINE;
    const reply = await send(pin);
    await refresh();
    return reply ?? OFFLINE;
  }

  return {
    subscribe: link.subscribe,
    getSnapshot: link.getSnapshot,
    start() {
      const close = link.open();
      return () => {
        clearTimeout(timer);
        close();
      };
    },
    retry: link.retry,
    // Without a connection the PIN waits: connecting runs refresh, which sends it.
    async unlock(text: string) {
      if (pin !== null) return;
      pin = text;
      link.set({ view: { step: 'locked', checking: true, refusal: null } });
      if (link.getSnapshot().link === 'online') await refresh();
    },
    pause: (code: string, paused: boolean) => act((pin) => link.ask('staff:pause', { pin, code, paused })),
    reset: (code: string) => act((pin) => link.ask('staff:reset', { pin, code })),
  };
}
