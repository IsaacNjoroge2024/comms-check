import type { Counter } from '../../shared/game.ts';
import { COUNTERS_UI, HitIcon, LockIcon } from '../icons/index.ts';
import { cx } from './cx.ts';
import './CounterButton.css';

export interface CounterButtonProps {
  counter: Counter;
  selected?: boolean;
  disabled?: boolean;
  locked?: boolean;
  onSelect?: (counter: Counter) => void;
}

export function CounterButton({
  counter,
  selected = false,
  disabled = false,
  locked = false,
  onSelect,
}: CounterButtonProps) {
  const { Icon, label } = COUNTERS_UI[counter];
  return (
    <button
      type="button"
      className={cx('cc-control', 'cc-counter', selected && 'cc-counter--selected')}
      aria-pressed={selected}
      disabled={disabled || locked}
      onClick={() => onSelect?.(counter)}
    >
      <Icon className="cc-counter__icon" />
      <span>{label}</span>
      {selected ? <HitIcon className="cc-counter__mark" /> : null}
      {locked ? <LockIcon className="cc-counter__mark" /> : null}
    </button>
  );
}
