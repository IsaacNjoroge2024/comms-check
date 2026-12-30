import { useEffect, useRef, useState } from 'react';
import type { PublicMatch, PublicPractice } from '../../shared/protocol.ts';
import { createCountdown } from './countdown.ts';
import { type Cue, matchCues, practiceCues } from './cues.ts';

interface Game {
  match: PublicMatch | null;
  practice: PublicPractice | null;
}

export function useCues({ match, practice }: Game, receivedAt: number, lost: boolean, play: (cues: Cue[]) => void) {
  const last = useRef<Game>({ match: null, practice: null });
  const [countdown] = useState(createCountdown);
  const running = match?.phase === 'RUNNING';
  const msLeft = running && !match.paused && !lost ? match.matchMsLeft : 0;

  useEffect(() => {
    const before = last.current;
    last.current = { match, practice };
    const cues = match ? matchCues(before.match, match) : practice ? practiceCues(before.practice, practice) : [];
    if (cues.length > 0) play(cues);
  }, [match, practice, play]);

  useEffect(() => {
    if (!running) countdown.reset();
  }, [running, countdown]);

  useEffect(() => {
    const passed = performance.now() - receivedAt;
    return countdown.follow(msLeft - passed, () => play(['countdown']));
  }, [msLeft, receivedAt, countdown, play]);
}
