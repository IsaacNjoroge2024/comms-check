import { ShieldIcon } from '../icons/index.ts';
import { cx } from './cx.ts';
import './Shields.css';

export interface ShieldsProps {
  value: number;
  max?: number;
  size?: 'phone' | 'screen';
  muted?: boolean;
}

export function Shields({ value, max = 3, size = 'phone', muted = false }: ShieldsProps) {
  const total = Math.min(8, Math.max(1, Math.round(max)));
  const left = Number.isFinite(value) ? Math.min(total, Math.max(0, Math.round(value))) : 0;
  const slots = Array.from({ length: total }, (_, slot) => slot);
  return (
    <div className={cx('cc-shields', `cc-shields--${size}`, muted && 'cc-shields--muted')}>
      <span className="cc-visually-hidden">
        {left} of {total} shields
      </span>
      <ul className="cc-shields__list" aria-hidden="true">
        {slots.map((slot) => (
          <li key={slot} className={cx('cc-shield', slot < left ? 'cc-shield--full' : 'cc-shield--lost')}>
            <ShieldIcon lost={slot >= left} />
          </li>
        ))}
      </ul>
      {muted ? <span className="cc-shields__note">NO PENALTY</span> : null}
    </div>
  );
}
