import type { Shape } from '../../shared/game.ts';
import { SIGNALS } from '../icons/index.ts';
import { cx } from './cx.ts';
import './SignalBadge.css';

export interface SignalBadgeProps {
  shape: Shape;
  size?: 'md' | 'screen';
  fake?: boolean;
}

export function SignalBadge({ shape, size = 'md', fake = false }: SignalBadgeProps) {
  const { Icon, label } = SIGNALS[shape];
  return (
    <span className={cx('cc-badge', `cc-badge--${size}`, fake && 'cc-badge--fake')}>
      <Icon className="cc-badge__icon" />
      <span className="cc-badge__word">{label}</span>
    </span>
  );
}
