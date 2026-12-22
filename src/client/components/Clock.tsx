import { ClockIcon } from '../icons/index.ts';
import { cx } from './cx.ts';
import './Clock.css';

export const LOW_MS = 10_000;

export interface ClockProps {
  msLeft: number | null;
  label: 'MATCH' | 'WAVE';
  size?: 'phone' | 'screen' | 'screen-sm';
  totalMs?: number;
  untimed?: boolean;
}

export function formatClock(msLeft: number | null) {
  if (msLeft === null || !Number.isFinite(msLeft)) return '-:--';
  const seconds = Math.ceil(Math.max(0, msLeft) / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

export function Clock({ msLeft, label, size = 'phone', totalMs, untimed = false }: ClockProps) {
  const known = !untimed && msLeft !== null && Number.isFinite(msLeft);
  const low = known && msLeft <= LOW_MS;
  const ratio = known && totalMs && totalMs > 0 ? Math.min(1, Math.max(0, msLeft / totalMs)) : null;
  return (
    <div
      className={cx('cc-clock', `cc-clock--${size}`, low && 'cc-clock--low')}
      role="timer"
      aria-label={`${label} time`}
      data-testid={label === 'MATCH' ? 'clock' : 'wave-clock'}
    >
      <div className="cc-clock__head">
        <span>{label}</span>
        {low ? (
          <span className="cc-clock__low">
            <ClockIcon /> LOW
          </span>
        ) : null}
      </div>
      <span className="cc-clock__time">{untimed ? 'UNTIMED' : formatClock(msLeft)}</span>
      {ratio === null ? null : (
        <div className="cc-clock__bar" aria-hidden="true">
          <div className="cc-clock__fill" style={{ transform: `scaleX(${ratio})` }} />
        </div>
      )}
    </div>
  );
}
