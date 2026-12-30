import type { PublicMatch, PublicPractice } from '../../shared/protocol.ts';
import { MATCH_MS } from '../room/clock.ts';

/** All the map may know. It has no zone, counter or answer, so no effect can point at one. */
export interface MapView {
  waveId: number;
  shields: number;
  danger: 0 | 1 | 2 | 3;
  solved: boolean;
  missed: boolean;
  starting: boolean;
  over: boolean;
}

export type MapEffect = 'start' | 'solve' | 'miss' | 'shield' | 'end';

const JUST_STARTED_MS = 2_000;

/** The clocks look the same after an early pause as at the start, so the caller has to say `resumed`. */
export function matchMap(match: PublicMatch, resumed = false): MapView {
  const { phase, waveId, shields, waveMsLeft, matchMsLeft, lockMsLeft, lastResult } = match;
  const over = phase === 'OVER';
  return {
    waveId,
    shields,
    danger: over ? 0 : waveMsLeft > 12_000 ? 1 : waveMsLeft > 6_000 ? 2 : 3,
    solved: lastResult?.outcome === 'SOLVED',
    missed: (lockMsLeft > 0 && !over) || lastResult?.outcome === 'FAILED',
    starting: !resumed && waveId === 1 && matchMsLeft > MATCH_MS - JUST_STARTED_MS,
    over,
  };
}

export function practiceMap({ solvedBy }: PublicPractice): MapView {
  return {
    waveId: solvedBy ? 1 : 0,
    shields: 3,
    danger: 0,
    solved: solvedBy !== null,
    missed: false,
    starting: false,
    over: false,
  };
}

export function effectsBetween(before: MapView | null, now: MapView): MapEffect[] {
  if (!before) return now.starting ? ['start'] : [];
  const effects: MapEffect[] = [];
  if (now.waveId > before.waveId && now.solved) effects.push('solve');
  if (now.shields < before.shields) effects.push(now.missed ? 'miss' : 'shield');
  if (now.over && !before.over) effects.push('end');
  return effects;
}
