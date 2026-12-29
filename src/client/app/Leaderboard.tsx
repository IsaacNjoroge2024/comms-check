import type { Board } from '../../shared/protocol.ts';
import { cx } from '../components/cx.ts';
import { tableName } from '../room/messages.ts';
import './leaderboard.css';

const points = (score: number) => score.toLocaleString('en-US');

export function BestScores({ boards }: { boards: Board[] }) {
  return (
    <section className="cc-board cc-board--screen">
      <h2 className="cc-board__title">BEST SCORES</h2>
      <ul className="cc-board__rows" aria-label="Best scores">
        {boards.map(({ teamSize, rows: [first] }) => (
          <li key={teamSize}>
            <span className="cc-board__muted">{tableName(teamSize)}</span>
            {first ? (
              <>
                <span>{first.team}</span>
                <span className="cc-board__score">{points(first.score)}</span>
              </>
            ) : (
              <span className="cc-board__muted">No score yet</span>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

export function ScoreBoard({ board: { teamSize, rows }, size = 'md' }: { board: Board; size?: 'md' | 'screen' }) {
  return (
    <section className={cx('cc-board', `cc-board--${size}`)}>
      <h3 className="cc-board__title">BEST SCORES, {tableName(teamSize)}</h3>
      <ul className="cc-board__rows" aria-label="Best scores">
        {rows.map(({ place, team, score, you }) => (
          <li key={place} className={cx(you && 'cc-board__you')}>
            <span className="cc-board__muted">{place}</span>
            <span>
              {team}
              {you ? ' (you)' : null}
            </span>
            <span className="cc-board__score">{points(score)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
