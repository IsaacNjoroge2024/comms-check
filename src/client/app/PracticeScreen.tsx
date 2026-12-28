import { useState } from 'react';
import type { Counter, Fragment, Zone } from '../../shared/game.ts';
import type { PlayerPractice } from '../../shared/protocol.ts';
import { Button, Clock, ClueCard, Shields, StatusPanel } from '../components/index.ts';
import { HitIcon } from '../icons/index.ts';
import { practiceTip } from '../room/messages.ts';
import { clueCards, type Turn } from '../room/turn.ts';
import { Controls } from './PlayScreen.tsx';
import './play.css';

const HINTS: Record<Fragment['kind'], string> = {
  WHERE: 'Say this zone out loud.',
  WHAT: 'Say this shape out loud.',
  RULE: 'Hear the shape, then say its counter.',
  FILTER: 'Say which shape to ignore.',
};

export interface PracticeScreenProps {
  practice: PlayerPractice;
  turn: Turn;
  onPick?: (counter: Counter) => void;
  onFire?: (zone: Zone) => void;
  onSkip?: () => Promise<void>;
}

export function PracticeScreen({ practice, turn, onPick, onFire, onSkip }: PracticeScreenProps) {
  const [skipping, setSkipping] = useState(false);
  const { fragments, kit, solvedBy, callsigns } = practice;

  if (solvedBy) {
    return (
      <StatusPanel icon={HitIcon} title="Practice solved">
        {callsigns[solvedBy]} got it. The real match starts when the host presses Start.
      </StatusPanel>
    );
  }

  const skip = async () => {
    setSkipping(true);
    await onSkip?.();
    setSkipping(false);
  };

  return (
    <div className="cc-play">
      <header className="cc-topbar">
        <Clock label="MATCH" msLeft={null} untimed />
        <p className="cc-tag">PRACTICE</p>
        <Shields value={3} muted />
      </header>
      <div className="cc-clues">
        {fragments.length === 0 ? <ClueCard state="none" /> : null}
        {clueCards(fragments).map((fragment) => (
          <ClueCard key={fragment.kind} fragment={fragment} hint={HINTS[fragment.kind]} />
        ))}
      </div>
      <p className="cc-tip" role="status">
        {practiceTip(practice)}
      </p>
      <Button variant="ghost" className="cc-skip" loading={skipping} onClick={skip}>
        Skip practice
      </Button>
      <Controls kit={kit} turn={turn} now={0} onPick={onPick} onFire={onFire} />
    </div>
  );
}
