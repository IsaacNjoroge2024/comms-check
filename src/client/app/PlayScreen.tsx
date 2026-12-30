import { type Counter, ZONES, type Zone } from '../../shared/game.ts';
import type { ChatPost, PlayerMatch } from '../../shared/protocol.ts';
import { Clock, ClueCard, CounterButton, formatClock, Shields, ZoneTile } from '../components/index.ts';
import { LockIcon } from '../icons/index.ts';
import { clueCards, type Turn } from '../room/turn.ts';
import { TeamChat } from './SoloScreen.tsx';
import './play.css';

const LOCKOUT_MS = 2_000;

function Clues({ match }: { match: PlayerMatch }) {
  if (match.rejoining) return <ClueCard state="waiting" />;
  if (match.jammed) return <ClueCard state="jammed" />;
  if (match.fragments.length === 0) return <ClueCard state="none" />;
  return clueCards(match.fragments).map((fragment) => (
    <ClueCard key={`${match.waveId}-${fragment.kind}`} fragment={fragment} />
  ));
}

export interface ControlsProps {
  kit: Counter[];
  turn: Turn;
  now: number;
  lockMsLeft?: number;
  onPick?: (counter: Counter) => void;
  onFire?: (zone: Zone) => void;
}

export function Controls({ kit, turn, now, lockMsLeft = 0, onPick, onFire }: ControlsProps) {
  const locked = lockMsLeft > 0;
  const { picked, sending, result } = turn;

  const feedback = (zone: Zone) => {
    if (sending === zone) return 'sending';
    if (result?.zone === zone && now < result.until) return result.hit ? 'hit' : 'miss';
  };

  return (
    <>
      <div className="cc-counters">
        {kit.map((counter) => (
          <CounterButton
            key={counter}
            counter={counter}
            selected={picked === counter}
            locked={locked}
            onSelect={onPick}
          />
        ))}
        {locked ? (
          <div className="cc-lock">
            <LockIcon />
            LOCKED
            <span className="cc-lock__bar" aria-hidden="true">
              <span
                className="cc-lock__fill"
                style={{ transform: `scaleX(${Math.min(1, lockMsLeft / LOCKOUT_MS)})` }}
              />
            </span>
            <span className="cc-lock__time" aria-hidden="true">
              {(lockMsLeft / 1000).toFixed(1)} s
            </span>
          </div>
        ) : null}
      </div>
      <div className="cc-zones">
        {ZONES.map((zone) => (
          <ZoneTile
            key={zone}
            variant="play"
            zone={zone}
            armed={picked !== null && sending === null}
            locked={locked}
            feedback={feedback(zone)}
            onSelect={onFire}
          />
        ))}
      </div>
    </>
  );
}

export interface PlayScreenProps extends Omit<ControlsProps, 'kit' | 'lockMsLeft'> {
  match: PlayerMatch;
  chat?: ChatPost[] | null;
}

export function PlayScreen({ match, chat = null, turn, now, ...controls }: PlayScreenProps) {
  const notice = turn.notice && now < turn.notice.until ? turn.notice : null;
  const last = match.lastResult;
  return (
    <div className="cc-play">
      <p className="cc-visually-hidden" role="status">
        {last ? `Wave ${last.waveId} ${last.outcome.toLowerCase()}. ` : null}Wave {match.waveId}
      </p>
      <p className="cc-visually-hidden" role="status">
        {match.lockMsLeft > 0 ? 'Shield lost. Locked.' : null}
      </p>
      <header className="cc-topbar">
        <Clock label="MATCH" msLeft={match.matchMsLeft} />
        <p className="cc-wave">
          <span>{notice?.label ?? 'WAVE'}</span> <strong>{notice?.word ?? match.waveId}</strong>
        </p>
        <Shields value={match.shields} />
      </header>
      {chat ? (
        <p className="cc-hud">
          <span>SCORE {match.score.toLocaleString('en-US')}</span>
          <span>WAVE ENDS {formatClock(match.waveMsLeft)}</span>
        </p>
      ) : null}
      <div className="cc-clues">
        <Clues match={match} />
        {chat ? <TeamChat key={match.waveId} chat={chat} callsigns={match.callsigns} /> : null}
      </div>
      {match.kit.length > 0 ? (
        <Controls kit={match.kit} turn={turn} now={now} lockMsLeft={match.lockMsLeft} {...controls} />
      ) : null}
    </div>
  );
}
