import type { PublicMatch, PublicPractice } from '../../shared/protocol.ts';
import { effectsBetween, type MapEffect, matchMap } from './mapView.ts';

export type Cue = 'countdown' | 'hit' | 'miss' | 'shield' | 'wave' | 'win' | 'lose';

const CUES: Record<Exclude<MapEffect, 'end'>, Cue> = { start: 'wave', solve: 'hit', miss: 'miss', shield: 'shield' };

const heldOut = ({ debrief }: PublicMatch) =>
  debrief?.at(-1)?.outcome === 'TIME_UP' && debrief.some(({ outcome }) => outcome === 'SOLVED');

export function matchCues(last: PublicMatch | null, now: PublicMatch): Cue[] {
  if (now.paused) return [];
  const before = last?.phase === 'OVER' && now.phase === 'RUNNING' ? null : last;
  const cues: Cue[] = [];
  for (const effect of effectsBetween(before && matchMap(before), matchMap(now))) {
    if (effect === 'end') return [heldOut(now) ? 'win' : 'lose'];
    cues.push(CUES[effect]);
  }
  if (before && now.waveId > before.waveId) cues.push('wave');
  return cues;
}

export function practiceCues(last: PublicPractice | null, now: PublicPractice): Cue[] {
  if (last?.id !== now.id) return [];
  if (now.solvedBy) return last.solvedBy ? [] : ['hit'];
  return JSON.stringify(now.lastMiss) === JSON.stringify(last.lastMiss) ? [] : ['miss'];
}
