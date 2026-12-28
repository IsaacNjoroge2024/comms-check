import { COUNTERS, type Fragment, type WaveResult } from '../../shared/game.ts';
import type { ChatPost, LobbySeat, PlayerMatch, PlayerPractice, PublicMatch } from '../../shared/protocol.ts';

export const callsigns: Record<string, string> = { p1: 'Falcon', p2: 'Comet', p3: 'Raven' };

export const seats: LobbySeat[] = [
  { id: 'p1', name: 'Falcon', online: true },
  { id: 'p2', name: 'Comet', online: true },
  { id: 'p3', name: 'Raven', online: false },
];

const closed: WaveResult = {
  waveId: 3,
  outcome: 'SOLVED',
  tookMs: 6200,
  solvedBy: 'p1',
  misses: [],
  answer: { zone: 'BRIDGE', counter: 'FLARE' },
};

export const publicMatch: PublicMatch = {
  phase: 'RUNNING',
  waveId: 4,
  shields: 3,
  score: 3240,
  matchMsLeft: 72_000,
  waveMsLeft: 14_000,
  lockMsLeft: 0,
  lastResult: closed,
  debrief: null,
  callsigns,
};

export const whereClue: Fragment = { kind: 'WHERE', signals: [{ id: 'A', zone: 'BRIDGE' }] };

export const fragments: Fragment[] = [
  whereClue,
  {
    kind: 'RULE',
    rows: [
      { shape: 'CIRCLE', counter: 'FLARE' },
      { shape: 'STAR', counter: 'NET' },
    ],
  },
];

export const longestFragments: Fragment[] = [
  {
    kind: 'WHERE',
    signals: [
      { id: 'A', zone: 'MARKET' },
      { id: 'B', zone: 'BRIDGE' },
    ],
  },
  {
    kind: 'WHAT',
    signals: [
      { id: 'A', shape: 'TRIANGLE' },
      { id: 'B', shape: 'CIRCLE' },
    ],
  },
  { kind: 'FILTER', fakeShape: 'BOX' },
  {
    kind: 'RULE',
    rows: [
      { shape: 'CIRCLE', counter: 'FLARE' },
      { shape: 'TRIANGLE', counter: 'DRONE' },
      { shape: 'BOX', counter: 'WALL' },
      { shape: 'STAR', counter: 'NET' },
    ],
  },
];

export const playerMatch: PlayerMatch = {
  ...publicMatch,
  you: 'p1',
  kit: ['WALL', 'NET'],
  jammed: false,
  fragments,
  rejoining: false,
};

export const practice: PlayerPractice = {
  id: 'practice',
  lastMiss: null,
  solvedBy: null,
  callsigns,
  kit: ['WALL', 'NET'],
  fragments: [whereClue, ...longestFragments.filter(({ kind }) => kind === 'RULE')],
};

export const missedPractice: PlayerPractice = { ...practice, lastMiss: { by: 'p1', kind: 'WRONG_ZONE' } };

export const solvedPractice: PlayerPractice = { ...practice, solvedBy: 'p1' };

export const soloMatch: PlayerMatch = {
  ...playerMatch,
  kit: [...COUNTERS],
  callsigns: { p1: 'Falcon', bot1: 'Radar', bot2: 'Relay' },
  fragments: [whereClue],
};

const says = (by: string, kind: Fragment['kind']): ChatPost[] =>
  longestFragments.filter((clue) => clue.kind === kind).map((fragment) => ({ by, fragment }));

export const chat: ChatPost[] = [...says('bot2', 'WHAT'), ...says('bot1', 'RULE'), ...says('bot1', 'FILTER')];

export const longestChat: ChatPost[] = [...says('bot2', 'WHERE'), ...chat];

export const lowMatch: PublicMatch = { ...publicMatch, matchMsLeft: 8000, waveMsLeft: 6000, shields: 1, score: 2180 };

export const debrief: WaveResult[] = [
  {
    waveId: 1,
    outcome: 'SOLVED',
    tookMs: 6200,
    solvedBy: 'p1',
    misses: [],
    answer: { zone: 'BRIDGE', counter: 'FLARE' },
  },
  { waveId: 2, outcome: 'SOLVED', tookMs: 9100, solvedBy: 'p2', misses: [], answer: { zone: 'CAVE', counter: 'WALL' } },
  {
    waveId: 3,
    outcome: 'FAILED',
    tookMs: 12_400,
    solvedBy: null,
    misses: [
      { by: 'p2', kind: 'WRONG_ZONE' },
      { by: 'p1', kind: 'WRONG_COUNTER' },
    ],
    answer: { zone: 'TOWER', counter: 'NET' },
  },
  {
    waveId: 4,
    outcome: 'EXPIRED',
    tookMs: 22_000,
    solvedBy: null,
    misses: [],
    answer: { zone: 'MARKET', counter: 'DRONE' },
  },
  {
    waveId: 5,
    outcome: 'TIME_UP',
    tookMs: 8800,
    solvedBy: null,
    misses: [{ by: 'p3', kind: 'HIT_DECOY' }],
    answer: { zone: 'BRIDGE', counter: 'WALL' },
  },
];

export const overMatch: PublicMatch = {
  ...publicMatch,
  phase: 'OVER',
  shields: 1,
  score: 2430,
  matchMsLeft: 0,
  waveMsLeft: 0,
  debrief,
};

export const MISS_WORDS = {
  WRONG_ZONE: 'wrong zone',
  WRONG_COUNTER: 'wrong counter',
  BOTH_WRONG: 'both wrong',
  HIT_DECOY: 'hit the decoy',
} as const;

export const name = (id: string | null) => (id ? (callsigns[id] ?? id) : '');
