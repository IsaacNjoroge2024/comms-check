import type { PublicMatch } from '../../shared/protocol.ts';

export const MATCH_MS = 75_000;
export const WAVE_MS = 22_000;

type Clocks = Pick<PublicMatch, 'matchMsLeft' | 'waveMsLeft' | 'lockMsLeft'>;

export function clocksAt(match: Clocks, receivedAt: number, now: number): Clocks {
  const passed = Math.max(0, now - receivedAt);
  const left = (ms: number) => Math.max(0, ms - passed);
  return {
    matchMsLeft: left(match.matchMsLeft),
    waveMsLeft: left(match.waveMsLeft),
    lockMsLeft: left(match.lockMsLeft),
  };
}

export const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`;
