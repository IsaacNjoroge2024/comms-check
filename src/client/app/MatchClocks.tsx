import type { PublicMatch } from '../../shared/protocol.ts';
import { Clock } from '../components/index.ts';
import { useMatchClocks } from '../room/useRoom.ts';

export function MatchClocks({ match, receivedAt }: { match: PublicMatch; receivedAt: number }) {
  const { matchMsLeft, waveMsLeft } = useMatchClocks(match, receivedAt);
  return (
    <div className="cc-clocks">
      <Clock label="MATCH" msLeft={matchMsLeft} size="screen" />
      <Clock label="WAVE" msLeft={waveMsLeft} size="screen-sm" />
    </div>
  );
}
