import type { ReactNode } from 'react';
import type { WaveResult } from '../../shared/game.ts';
import type { PlayerMatch } from '../../shared/protocol.ts';
import { cx } from '../components/cx.ts';
import { AnswerLine, OutcomeChip } from '../components/index.ts';
import { seconds } from '../room/clock.ts';
import { headline, MISS_WORDS, wavesSolved, yourPicks } from '../room/messages.ts';
import './debrief.css';

const LONG_LIST = 14;

export interface WaveListProps {
  waves: WaveResult[];
  callsigns: Record<string, string>;
  you?: string;
  size?: 'md' | 'screen';
}

export function WaveList({ waves, callsigns, you, size = 'md' }: WaveListProps) {
  const long = size === 'screen' && waves.length > LONG_LIST;
  return (
    <ol className={cx('cc-waves', `cc-waves--${size}`, long && 'cc-waves--long')} aria-label="Waves">
      {waves.map(({ waveId, outcome, tookMs, answer, misses }) => (
        <li key={waveId} className={cx('cc-waves__row', long && outcome === 'SOLVED' && 'cc-waves__row--brief')}>
          <span className="cc-waves__no">W{waveId}</span>
          <OutcomeChip outcome={outcome} size={size} />
          <span className="cc-waves__time">{seconds(tookMs)}</span>
          <AnswerLine {...answer} />
          {misses.length > 0 ? (
            <span className="cc-waves__misses">
              {misses.map(({ by, kind }) => `${by === you ? 'You' : callsigns[by]}: ${MISS_WORDS[kind]}`).join(', ')}
            </span>
          ) : null}
        </li>
      ))}
    </ol>
  );
}

export function PhoneDebrief({ match, children }: { match: PlayerMatch; children: ReactNode }) {
  return (
    <section className="cc-debrief">
      <div className="cc-debrief__result" role="status">
        <p className="cc-debrief__label">MATCH OVER</p>
        <h2 className="cc-debrief__headline">{headline(match)}</h2>
        <p className="cc-debrief__score">{match.score.toLocaleString('en-US')}</p>
        <p>
          {wavesSolved(match)}. {yourPicks(match)}
        </p>
      </div>
      {children}
      <WaveList waves={match.debrief ?? []} callsigns={match.callsigns} you={match.you} />
    </section>
  );
}

export function TeamOver({ match }: { match: PlayerMatch }) {
  return (
    <PhoneDebrief match={match}>
      <p className="cc-debrief__note">Play again: wait for the host to press Next team, then scan the code.</p>
    </PhoneDebrief>
  );
}
