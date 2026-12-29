import type { Counter, Fragment, Zone } from '../../shared/game.ts';
import type { PlayerMatch, PlayerPractice, Reason } from '../../shared/protocol.ts';

export const NOTICE_MS = 1_500;

export interface Turn {
  picked: Counter | null;
  sending: Zone | null;
  result: { zone: Zone; hit: boolean; until: number } | null;
  notice: { label: string; word: string; until: number } | null;
  refusal: Reason | 'OFFLINE' | null;
}

export const FRESH_TURN: Turn = { picked: null, sending: null, result: null, notice: null, refusal: null };

function noticeOf(before: PlayerMatch, after: PlayerMatch) {
  if (after.waveId !== before.waveId && after.lastResult) {
    return { label: `WAVE ${after.lastResult.waveId}`, word: after.lastResult.outcome };
  }
  return after.shields < before.shields ? { label: 'SHIELD', word: 'LOST' } : null;
}

export function followMatch(turn: Turn, before: PlayerMatch | null, after: PlayerMatch | null, now: number): Turn {
  if (before?.phase !== 'RUNNING' || after?.phase !== 'RUNNING' || after.paused) return FRESH_TURN;
  const { picked, refusal } = turn;
  const calm = after.waveId === before.waveId && after.shields === before.shields && after.lockMsLeft === 0;
  const keep = calm && picked && after.kit.includes(picked);
  const notice = noticeOf(before, after);
  return {
    ...turn,
    picked: keep ? picked : null,
    notice: notice ? { ...notice, until: now + NOTICE_MS } : turn.notice,
    refusal: refusal === 'OFFLINE' ? null : refusal,
  };
}

/** Practice has no lockout, so a teammate's miss leaves this phone's pick alone. */
export function followPractice(turn: Turn, before: PlayerPractice | null, after: PlayerPractice): Turn {
  if (before?.id !== after.id || after.solvedBy) return FRESH_TURN;
  const { picked, refusal } = turn;
  return {
    ...turn,
    picked: picked && after.kit.includes(picked) ? picked : null,
    refusal: refusal === 'OFFLINE' ? null : refusal,
  };
}

/** A phone can hold both halves of a split RULE after a hand-off. One card keeps the longest set on screen. */
export function clueCards(fragments: Fragment[]): Fragment[] {
  const rows = fragments.flatMap((fragment) => (fragment.kind === 'RULE' ? fragment.rows : []));
  const others = fragments.filter(({ kind }) => kind !== 'RULE');
  return rows.length > 0 ? [...others, { kind: 'RULE', rows }] : others;
}
