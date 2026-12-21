import type { PublicMatch } from '../../shared/protocol.ts';
import { Clock } from '../components/index.ts';
import { useMatchClocks } from '../room/useRoom.ts';

export function MatchClocks({
  match,
  receivedAt,
  big = false,
}: {
  match: PublicMatch;
  receivedAt: number;
  big?: boolean;
}) {
  const { matchMsLeft, waveMsLeft } = useMatchClocks(match, receivedAt);
  return (
    <div className="cc-clocks">
      <Clock label="MATCH" msLeft={matchMsLeft} size={big ? 'screen' : 'phone'} />
      <Clock label="WAVE" msLeft={waveMsLeft} size={big ? 'screen-sm' : 'phone'} />
    </div>
  );
}
