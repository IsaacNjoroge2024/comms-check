import type { WaveResult } from '../../shared/game.ts';
import { COUNTERS_UI, ZONES_UI } from '../icons/index.ts';
import './AnswerLine.css';

export function AnswerLine({ zone, counter }: WaveResult['answer']) {
  const place = ZONES_UI[zone];
  const tool = COUNTERS_UI[counter];
  return (
    <span className="cc-answer">
      <span className="cc-answer__label">ANSWER</span>
      <place.Icon /> {place.label} + <tool.Icon /> {tool.label}
    </span>
  );
}
