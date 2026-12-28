export const SHAPES = ['CIRCLE', 'TRIANGLE', 'BOX', 'STAR'] as const;
export const ZONES = ['BRIDGE', 'TOWER', 'MARKET', 'CAVE'] as const;
export const COUNTERS = ['WALL', 'NET', 'FLARE', 'DRONE'] as const;
export type Shape = (typeof SHAPES)[number];
export type Zone = (typeof ZONES)[number];
export type Counter = (typeof COUNTERS)[number];
export type Signal = 'A' | 'B';

export type Fragment =
  | { kind: 'WHERE'; signals: { id: Signal; zone: Zone }[] }
  | { kind: 'WHAT'; signals: { id: Signal; shape: Shape }[] }
  | { kind: 'RULE'; rows: { shape: Shape; counter: Counter }[] }
  | { kind: 'FILTER'; fakeShape: Shape };

export type Miss = 'WRONG_ZONE' | 'WRONG_COUNTER' | 'BOTH_WRONG' | 'HIT_DECOY';

export type PracticeMiss = Exclude<Miss, 'HIT_DECOY'>;

export interface WaveResult {
  waveId: number;
  outcome: 'SOLVED' | 'EXPIRED' | 'FAILED' | 'TIME_UP' | 'ABANDONED';
  tookMs: number;
  solvedBy: string | null;
  misses: { by: string; kind: Miss }[];
  answer: { zone: Zone; counter: Counter };
}
