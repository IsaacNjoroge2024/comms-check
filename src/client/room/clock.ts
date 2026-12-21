import type { PublicMatch } from '../../shared/protocol.ts';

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
