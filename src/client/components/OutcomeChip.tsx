import type { ComponentType } from 'react';
import type { WaveResult } from '../../shared/game.ts';
import { ClockIcon, HitIcon, type IconProps, OfflineIcon, ShieldIcon } from '../icons/index.ts';
import { cx } from './cx.ts';
import './OutcomeChip.css';

export interface OutcomeChipProps {
  outcome: WaveResult['outcome'];
  size?: 'md' | 'screen';
}

const OUTCOMES: Record<WaveResult['outcome'], { word: string; Icon: ComponentType<IconProps> }> = {
  SOLVED: { word: 'SOLVED', Icon: HitIcon },
  EXPIRED: { word: 'EXPIRED', Icon: ClockIcon },
  FAILED: { word: 'FAILED', Icon: (props) => <ShieldIcon lost {...props} /> },
  TIME_UP: { word: 'TIME UP', Icon: ClockIcon },
  ABANDONED: { word: 'ABANDONED', Icon: OfflineIcon },
};

export function OutcomeChip({ outcome, size = 'md' }: OutcomeChipProps) {
  const { word, Icon } = OUTCOMES[outcome];
  return (
    <span className={cx('cc-outcome', `cc-outcome--${outcome.toLowerCase().replace('_', '-')}`, `cc-outcome--${size}`)}>
      <Icon className="cc-outcome__icon" />
      <span className="cc-outcome__word">{word}</span>
    </span>
  );
}
