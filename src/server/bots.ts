// The computer teammates of a solo match. They only read out clues dealt to them; the human has every button.
// No timers here: the room's own timer in loop.ts asks when the next post is due, so nothing outlives the room.
import { randomInt } from 'node:crypto';
import type { ChatPost } from '../shared/protocol.ts';
import type { Match } from './engine.ts';

export const BOTS: Record<string, string> = { bot1: 'Radar', bot2: 'Relay' };
export const POST_AFTER_MS = { min: 1_500, max: 3_000 };

export interface Bots {
  waveId: number;
  posts: (ChatPost & { at: number })[];
  posted: number;
}

export const createBots = (): Bots => ({ waveId: 0, posts: [], posted: 0 });

/** Plans the posts of a new wave. Posts still waiting from an older wave, or a finished match, are dropped. */
export function planPosts(bots: Bots, match: Match | null): void {
  const waveId = match?.phase === 'RUNNING' ? match.wave.id : 0;
  if (waveId === bots.waveId) return;
  Object.assign(bots, createBots(), { waveId });
  if (!match || !waveId) return;
  const { startedAt, fragments } = match.wave;
  bots.posts = Object.keys(BOTS)
    .flatMap((by) => {
      const at = startedAt + randomInt(POST_AFTER_MS.min, POST_AFTER_MS.max + 1);
      return (fragments[by] ?? []).map((fragment) => ({ by, fragment, at }));
    })
    .sort((a, b) => a.at - b.at);
}

export const nextPostAt = ({ posts, posted }: Bots): number | null => posts[posted]?.at ?? null;

export function postDue(bots: Bots, now: number): boolean {
  const before = bots.posted;
  while ((nextPostAt(bots) ?? Number.POSITIVE_INFINITY) <= now) bots.posted += 1;
  return bots.posted > before;
}

export function delayPosts(bots: Bots, ms: number): void {
  for (const post of bots.posts) post.at += ms;
}

export function chatOf(bots: Bots, match: Match | null): ChatPost[] {
  if (match?.phase !== 'RUNNING' || match.wave.id !== bots.waveId) return [];
  return bots.posts.slice(0, bots.posted).map(({ by, fragment }) => ({ by, fragment }));
}
