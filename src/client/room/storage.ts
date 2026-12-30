export interface KeyValue {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

interface SavedRoom {
  code: string;
  screenToken: string;
}

export type SeatStore = ReturnType<typeof createSeatStore>;
export type RoomStore = ReturnType<typeof createRoomStore>;
export type SwitchStore = ReturnType<typeof createSwitchStore>;

const SEAT_PREFIX = 'comms-check:seat:';
const ROOM_KEY = 'comms-check:screen';

// Reading `localStorage` itself can throw, so the store is opened inside each try.
function attempt<T>(run: () => T, fallback: T): T {
  try {
    return run();
  } catch {
    return fallback;
  }
}

export const createSeatStore = (open: () => KeyValue) => ({
  read: (code: string) => attempt(() => open().getItem(SEAT_PREFIX + code), null),
  write: (code: string, token: string) => attempt(() => open().setItem(SEAT_PREFIX + code, token), undefined),
  clear: (code: string) => attempt(() => open().removeItem(SEAT_PREFIX + code), undefined),
});

function parseRoom(text: string | null): SavedRoom | null {
  const value: Partial<SavedRoom> | null = JSON.parse(text ?? 'null');
  const { code, screenToken } = value ?? {};
  return typeof code === 'string' && typeof screenToken === 'string' ? { code, screenToken } : null;
}

export const createRoomStore = (open: () => KeyValue) => ({
  read: () => attempt(() => parseRoom(open().getItem(ROOM_KEY)), null),
  write: (room: SavedRoom) => attempt(() => open().setItem(ROOM_KEY, JSON.stringify(room)), undefined),
  clear: () => attempt(() => open().removeItem(ROOM_KEY), undefined),
});

export const createSwitchStore = (open: () => KeyValue, name: string, byDefault: boolean) => ({
  read: () => attempt(() => (open().getItem(`comms-check:${name}`) ?? (byDefault ? 'on' : 'off')) === 'on', byDefault),
  write: (on: boolean) => attempt(() => open().setItem(`comms-check:${name}`, on ? 'on' : 'off'), undefined),
});
