import type { Zone } from '../../shared/game.ts';
import { HitIcon, LockIcon, MissIcon, ZONES_UI } from '../icons/index.ts';
import { cx } from './cx.ts';
import './ZoneTile.css';

type Common = { zone: Zone };

export type ZoneTileProps =
  | (Common & {
      variant: 'play';
      armed?: boolean;
      disabled?: boolean;
      locked?: boolean;
      feedback?: 'hit' | 'miss' | 'sending';
      onSelect?: (zone: Zone) => void;
    })
  | (Common & { variant: 'map'; closedAnswer?: boolean });

function PlayTile({
  zone,
  armed = false,
  disabled = false,
  locked = false,
  feedback,
  onSelect,
}: Extract<ZoneTileProps, { variant: 'play' }>) {
  const { Icon, label } = ZONES_UI[zone];
  const tag =
    feedback === 'hit' ? (
      <>
        <HitIcon /> HIT
      </>
    ) : feedback === 'miss' ? (
      <>
        <MissIcon /> MISS
      </>
    ) : feedback === 'sending' ? (
      'SENDING'
    ) : locked ? (
      <>
        <LockIcon /> LOCKED
      </>
    ) : armed ? (
      'TAP'
    ) : null;
  return (
    <button
      type="button"
      className={cx(
        'cc-control',
        'cc-zone',
        'cc-zone--play',
        armed && 'cc-zone--armed',
        feedback && `cc-zone--${feedback}`,
      )}
      disabled={disabled || locked}
      onClick={() => onSelect?.(zone)}
    >
      <span className="cc-zone__main">
        <Icon className="cc-zone__icon" />
        <span>{label}</span>
      </span>
      {tag ? <span className="cc-zone__tag">{tag}</span> : null}
    </button>
  );
}

export function ZoneTile(props: ZoneTileProps) {
  if (props.variant === 'play') return <PlayTile {...props} />;
  const { Icon, label } = ZONES_UI[props.zone];
  return (
    <div className={cx('cc-zone', 'cc-zone--map', props.closedAnswer && 'cc-zone--answer')}>
      <span className="cc-zone__main">
        <Icon className="cc-zone__icon" />
        <span>{label}</span>
      </span>
      {props.closedAnswer ? <span className="cc-zone__tag">ANSWER</span> : null}
    </div>
  );
}
