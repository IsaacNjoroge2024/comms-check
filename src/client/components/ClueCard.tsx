import type { Fragment } from '../../shared/game.ts';
import { ArrowIcon, ClockIcon, COUNTERS_UI, JamIcon, ZONES_UI } from '../icons/index.ts';
import { cx } from './cx.ts';
import { SignalBadge } from './SignalBadge.tsx';
import './ClueCard.css';

export type ClueState = 'jammed' | 'none' | 'waiting';

export type ClueCardProps = { fragment: Fragment; hint?: string } | { state: ClueState; hint?: string };

const STATE_COPY: Record<ClueState, { word: string; line: string }> = {
  jammed: { word: 'JAMMED', line: 'No clues this wave. Your buttons still work.' },
  none: { word: 'NO CLUE', line: 'No clue for you this wave. Listen and talk.' },
  waiting: { word: 'WAITING', line: 'Waiting for the next wave.' },
};

function Rows({ fragment }: { fragment: Fragment }) {
  switch (fragment.kind) {
    case 'WHERE':
      return fragment.signals.map(({ id, zone }) => {
        const { Icon, label } = ZONES_UI[zone];
        return (
          <li key={id} className="cc-clue__row">
            <span className="cc-clue__letter">{id}</span>
            <Icon />
            {label}
          </li>
        );
      });
    case 'WHAT':
      return fragment.signals.map(({ id, shape }) => (
        <li key={id} className="cc-clue__row">
          <span className="cc-clue__letter">{id}</span>
          <SignalBadge shape={shape} />
        </li>
      ));
    case 'RULE':
      return fragment.rows.map(({ shape, counter }) => {
        const { Icon, label } = COUNTERS_UI[counter];
        return (
          <li key={shape} className="cc-clue__row cc-clue__row--full">
            <SignalBadge shape={shape} />
            <ArrowIcon label="needs" />
            <Icon />
            {label}
          </li>
        );
      });
    case 'FILTER':
      return (
        <li className="cc-clue__row">
          <span className="cc-clue__fake">FAKE</span>
          <SignalBadge shape={fragment.fakeShape} fake />
        </li>
      );
  }
}

export function ClueCard(props: ClueCardProps) {
  const hint = props.hint ? <p className="cc-clue__hint">{props.hint}</p> : null;

  if ('state' in props) {
    const { word, line } = STATE_COPY[props.state];
    const Icon = props.state === 'jammed' ? JamIcon : props.state === 'waiting' ? ClockIcon : null;
    return (
      <article className={cx('cc-clue', 'cc-clue--state', `cc-clue--${props.state}`)}>
        {Icon ? <Icon className="cc-clue__state-icon" /> : null}
        <div>
          <h2 className="cc-clue__kind">{word}</h2>
          <p className="cc-clue__line">{line}</p>
        </div>
        {hint}
      </article>
    );
  }

  const { fragment } = props;
  return (
    <article className={cx('cc-clue', `cc-clue--${fragment.kind.toLowerCase()}`)}>
      <h2 className="cc-clue__kind">{fragment.kind}</h2>
      <ul className="cc-clue__rows">
        <Rows fragment={fragment} />
      </ul>
      {hint}
    </article>
  );
}
