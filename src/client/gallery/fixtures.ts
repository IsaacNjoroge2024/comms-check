import { COUNTERS, type Fragment, type WaveResult, ZONES } from '../../shared/game.ts';
import type { Board, ChatPost, LobbySeat, PlayerMatch, PlayerPractice, PublicMatch } from '../../shared/protocol.ts';

export const callsigns: Record<string, string> = { p1: 'Falcon', p2: 'Comet', p3: 'Raven' };

export const seats: LobbySeat[] = [
  { id: 'p1', name: 'Falcon', online: true },
  { id: 'p2', name: 'Comet', online: true },
  { id: 'p3', name: 'Raven', online: false },
];

export const fullLobby: LobbySeat[] = ['Falcon', 'Comet', 'Raven', 'Tiger', 'Orca'].map((name) => ({
  id: name,
  name,
  online: name !== 'Falcon',
}));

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
  paused: false,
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

const wave = (waveId: number, change: Partial<WaveResult> = {}): WaveResult => ({
  ...closed,
  waveId,
  tookMs: 4_100 + waveId * 70,
  answer: { zone: ZONES[waveId % 4] ?? 'CAVE', counter: COUNTERS[waveId % 3] ?? 'NET' },
  ...change,
});

const debrief: WaveResult[] = [
  wave(1, { tookMs: 6200 }),
  wave(2, { tookMs: 9100, solvedBy: 'p2' }),
  wave(3, { tookMs: 12_400, misses: [{ by: 'p3', kind: 'HIT_DECOY' }] }),
  wave(4, { tookMs: 22_000, outcome: 'EXPIRED', solvedBy: null }),
  wave(5, { tookMs: 8800, outcome: 'TIME_UP', solvedBy: null }),
];

export const overMatch: PublicMatch = {
  ...publicMatch,
  phase: 'OVER',
  shields: 1,
  score: 3958,
  matchMsLeft: 0,
  waveMsLeft: 0,
  lastResult: debrief.at(-1) ?? null,
  debrief,
};

const longest = Array.from({ length: 14 }, (_, i) => wave(i + 1));
longest[13] = wave(14, {
  outcome: 'FAILED',
  solvedBy: null,
  misses: [
    { by: 'p2', kind: 'WRONG_COUNTER' },
    { by: 'p2', kind: 'WRONG_COUNTER' },
    { by: 'p3', kind: 'WRONG_COUNTER' },
  ],
});

export const longestMatch: PublicMatch = { ...overMatch, shields: 0, score: 18_732, debrief: longest };

const most = Array.from({ length: 28 }, (_, i) => wave(i + 1, { tookMs: 2_400 + i * 10 }));
most[4] = wave(5, { misses: [{ by: 'p2', kind: 'WRONG_COUNTER' }] });
most[11] = wave(12, { misses: [{ by: 'p3', kind: 'HIT_DECOY' }] });
most[27] = wave(28, { outcome: 'FAILED', solvedBy: null, misses: [{ by: 'p1', kind: 'WRONG_COUNTER' }] });

export const mostMatch: PublicMatch = { ...overMatch, shields: 0, score: 40_270, debrief: most };

export const abandonedMatch: PublicMatch = {
  ...overMatch,
  score: 0,
  debrief: [wave(1, { tookMs: 9400, outcome: 'ABANDONED', solvedBy: null })],
};

const teams = ['Cosmic Penguins', 'Swift Otters', 'Golden Lanterns', 'Neon Geckos', 'Brave Puffins'];

const tableOf = (scores: number[], own: number): Board => ({
  teamSize: 3,
  rows: scores.map((score, i) => ({ place: i + 1, team: teams[i] ?? '', score, you: i === own })),
});

const highScores = [31_640, 27_915, 24_380, 21_050];

export const board = tableOf([18_732, 12_406, 9_870, 6_125, overMatch.score], 4);

export const topBoard = tableOf([mostMatch.score, ...highScores], 0);

export const lowBoard: Board = {
  teamSize: 3,
  rows: [
    ...tableOf(highScores, -1).rows,
    { place: 1204, team: 'Clever Dolphins', score: longestMatch.score, you: true },
  ],
};

export const soloBoard: Board = { teamSize: 1, rows: [{ place: 1, team: 'Lucky Magpies', score: 2718, you: true }] };

export const best: Board[] = [2, 3, 4, 5, 1].map((teamSize, i) => ({
  teamSize,
  rows: board.rows.slice(i, i + 1).map((row) => ({ ...row, place: 1, you: false })),
}));

export const noScores: Board[] = best.map(({ teamSize }) => ({ teamSize, rows: [] }));

export const soloOver: PublicMatch = {
  ...overMatch,
  score: 2718,
  callsigns: { p1: 'Falcon', bot1: 'Radar', bot2: 'Relay' },
  debrief: [
    wave(1, { tookMs: 6200 }),
    wave(2, { tookMs: 9100, misses: [{ by: 'p1', kind: 'WRONG_ZONE' }] }),
    wave(3, { tookMs: 8800, outcome: 'TIME_UP', solvedBy: null }),
  ],
};
