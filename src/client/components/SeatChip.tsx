import { cx } from './cx.ts';
import './SeatChip.css';

export interface SeatChipProps {
  name: string;
  online?: boolean;
  you?: boolean;
  size?: 'phone' | 'screen';
}

export function SeatChip({ name, online = true, you = false, size = 'phone' }: SeatChipProps) {
  return (
    <span className={cx('cc-seat', `cc-seat--${size}`, !online && 'cc-seat--offline')}>
      <span className="cc-seat__dot" aria-hidden="true" />
      <span className="cc-seat__name">{name}</span>
      {you ? <span className="cc-seat__you">YOU</span> : null}
      <span className="cc-seat__state">{online ? 'online' : 'offline'}</span>
    </span>
  );
}
