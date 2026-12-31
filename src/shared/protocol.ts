// The message contract between the server and the browser. Never import from src/server here.
import type { z } from 'zod';
import type { Counter, Fragment, PracticeMiss, WaveResult } from './game.ts';
import type { Create, Deploy, Join, Pause, Reset, Skip, Solo, Staff, Try, Watch } from './schemas.ts';

export const PROTOCOL_VERSION = 6;
export const PROTOCOL_MISMATCH = 'PROTOCOL_MISMATCH';

export const REASONS = [
  'SLOW_DOWN',
  'BAD_MESSAGE',
  'SERVER_ERROR',
  'ALREADY_CREATED',
  'SERVER_FULL',
  'LIMIT_REACHED',
  'NOT_FOUND',
  'ALREADY_JOINED',
  'MATCH_IN_PROGRESS',
  'WAIT_FOR_NEXT_TEAM',
  'SEAT_GONE',
  'ROOM_FULL',
  'NO_MATCH',
  'OVER',
  'PAUSED',
  'STALE_WAVE',
  'LOCKED',
  'NOT_YOUR_COUNTER',
  'ALREADY_RUNNING',
  'NEED_TWO_PLAYERS',
  'TRY_LATER',
  'BAD_PIN',
  'STAFF_OFF',
] as const;
export type Reason = (typeof REASONS)[number];
export type Ack<T extends object = object> = ({ ok: true } & T) | { ok: false; reason: Reason };

type Send<Data, Reply extends object = object> = (data: Data, ack: (reply: Ack<Reply>) => void) => void;

export interface ClientToServerEvents {
  'room:create': Send<
    z.input<typeof Create>,
    { code: string; screenToken: string; publicUrl: string | null; best: Board[] | null }
  >;
  // NOT_FOUND: the room is gone or the token is wrong. If the room is gone, call room:create;
  // the same connection gets ALREADY_CREATED while its own room still exists.
  'room:watch': Send<z.input<typeof Watch>, { publicUrl: string | null }>;
  'room:join': Send<z.input<typeof Join>, { token: string }>;
  'match:practice': Send<z.input<typeof Watch>>;
  'practice:deploy': Send<z.input<typeof Try>, { hit: boolean }>;
  'practice:skip': Send<z.input<typeof Skip>>;
  'match:start': Send<z.input<typeof Watch>>;
  'match:solo': Send<z.input<typeof Solo>, { code: string; token: string }>;
  'match:deploy': Send<z.input<typeof Deploy>, { hit: boolean }>;
  'room:next': Send<z.input<typeof Watch>>;
  'staff:rooms': Send<z.input<typeof Staff>, { rooms: StaffRoom[] }>;
  'staff:pause': Send<z.input<typeof Pause>>;
  'staff:reset': Send<z.input<typeof Reset>>;
}

export interface ServerToClientEvents {
  screen: (state: ScreenState) => void;
  player: (state: PlayerState) => void;
  released: () => void;
  replaced: () => void;
  expired: () => void;
  restarting: () => void;
}

export type EventName = keyof ClientToServerEvents;
export type EventData<E extends EventName> = Parameters<ClientToServerEvents[E]>[0];
export type EventReply<E extends EventName> = Parameters<Parameters<ClientToServerEvents[E]>[1]>[0];

export type LobbySeat = { id: string; name: string; online: boolean };

export type PublicMatch = {
  phase: 'RUNNING' | 'OVER';
  paused: boolean;
  waveId: number;
  shields: number;
  score: number;
  matchMsLeft: number;
  waveMsLeft: number;
  lockMsLeft: number;
  lastResult: WaveResult | null;
  debrief: WaveResult[] | null;
  callsigns: Record<string, string>;
};

export type PlayerMatch = PublicMatch & {
  you: string;
  kit: Counter[];
  jammed: boolean;
  fragments: Fragment[];
  rejoining: boolean;
};

export type PublicPractice = {
  id: string;
  lastMiss: { by: string; kind: PracticeMiss } | null;
  solvedBy: string | null;
  callsigns: Record<string, string>;
};

export type PlayerPractice = PublicPractice & Pick<PlayerMatch, 'kit' | 'fragments'>;

export type ChatPost = { by: string; fragment: Fragment };

export type BoardRow = { place: number; team: string; score: number; you: boolean };

export type Board = { teamSize: number; rows: BoardRow[] }; // teamSize 1 is solo

export type ScreenState = {
  lobby: LobbySeat[];
  match: PublicMatch | null;
  practice: PublicPractice | null;
  board: Board | null;
  best: Board[] | null; // before a match: the top row of every table
};
export type PlayerState = {
  lobby: LobbySeat[];
  seat: Pick<LobbySeat, 'id' | 'name'>;
  match: PlayerMatch | null;
  practice: PlayerPractice | null;
  chat: ChatPost[] | null; // null outside solo mode
  board: Board | null;
};

export type StaffRoom = {
  code: string;
  solo: boolean;
  online: number;
  seats: number;
  state: 'LOBBY' | 'PRACTICE' | 'RUNNING' | 'PAUSED' | 'OVER';
  waveId: number | null;
  matchMsLeft: number | null;
};
