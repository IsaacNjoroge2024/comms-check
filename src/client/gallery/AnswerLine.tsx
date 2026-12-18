import type { Counter, Zone } from '../../shared/game.ts';
import { COUNTERS_UI, ZONES_UI } from '../icons/index.ts';

export function AnswerLine({ zone, counter }: { zone: Zone; counter: Counter }) {
  const place = ZONES_UI[zone];
  const tool = COUNTERS_UI[counter];
  return (
    <span className="gx-wave-answer">
      <place.Icon /> {place.label} + <tool.Icon /> {tool.label}
    </span>
  );
}
