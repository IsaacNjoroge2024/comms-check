import assert from 'node:assert/strict';
import { test } from 'node:test';
import { keepAwake } from '../src/client/app/wakeLock.ts';
import { clueCards, FRESH_TURN, followMatch, NOTICE_MS, type Turn } from '../src/client/room/turn.ts';
import { createMatch, deploy, handOff, playerView } from '../src/server/engine.ts';
import type { Fragment } from '../src/shared/game.ts';
import type { PlayerMatch } from '../src/shared/protocol.ts';

const before: PlayerMatch = { ...playerView(createMatch(['a', 'b'], 1, 0), 'a', 0), kit: ['WALL', 'NET'] };
const picked: Turn = { ...FRESH_TURN, picked: 'WALL' };
const follow = (change: Partial<PlayerMatch>, turn = picked) =>
  followMatch(turn, before, { ...before, ...change }, 1_000);

test('a pick survives an update in the same wave and nothing else', () => {
  assert.equal(follow({ score: 1 }).picked, 'WALL');
  assert.equal(follow({ waveId: 2 }).picked, null, 'new wave');
  assert.equal(follow({ lockMsLeft: 1 }).picked, null, 'lockout');
  assert.equal(follow({ shields: 2 }).picked, null, 'a lockout that ended while this phone was offline');
  assert.equal(follow({ kit: ['NET'] }).picked, null, 'the counter moved to another phone');
  assert.deepEqual(follow({ phase: 'OVER' }), FRESH_TURN);
  assert.deepEqual(followMatch(picked, { ...before, phase: 'OVER' }, before, 0), FRESH_TURN, 'a second match');
  assert.deepEqual(followMatch(picked, before, null, 0), FRESH_TURN);
});

test('the notice names a closed wave or a lost shield, and an ordinary update leaves it alone', () => {
  const lastResult = {
    waveId: 1,
    outcome: 'EXPIRED',
    tookMs: 1,
    solvedBy: null,
    misses: [],
    answer: { zone: 'CAVE', counter: 'NET' },
  } as const;
  const expired = follow({ waveId: 2, shields: 2, lastResult: { ...lastResult, misses: [] } });
  assert.deepEqual(expired.notice, { label: 'WAVE 1', word: 'EXPIRED', until: 1_000 + NOTICE_MS });
  assert.equal(follow({ shields: 2 }).notice?.word, 'LOST');
  assert.equal(follow({}, expired).notice, expired.notice);
  assert.equal(follow({}).notice, null);
});

test('the clue set never needs more than four cards or nine lines, whoever drops out', () => {
  const lines = (card: Fragment) =>
    card.kind === 'FILTER' ? 1 : card.kind === 'RULE' ? card.rows.length : card.signals.length;
  let most = 0;
  let raw = 0;
  for (const count of [2, 3, 4, 5]) {
    for (let seed = 0; seed < 150; seed += 1) {
      const players = Array.from({ length: count }, (_, i) => `p${i}`);
      const match = createMatch(players, seed, 0);
      while (match.wave.id < 6) {
        const { answer, id } = match.wave;
        const owner = players.find((player) => match.kits[player]?.includes(answer.counter)) ?? '';
        deploy(match, owner, { waveId: id, ...answer }, 0);
      }
      for (const gone of players.slice(2)) handOff(match, gone, 0);
      for (const player of match.players) {
        const { fragments } = playerView(match, player, 0);
        const cards = clueCards(fragments);
        raw = Math.max(raw, fragments.length);
        assert.equal(new Set(cards.map(({ kind }) => kind)).size, cards.length, 'one card per kind');
        assert.equal(cards.flatMap((card) => (card.kind === 'RULE' ? card.rows : [])).length % 2, 0);
        most = Math.max(
          most,
          cards.reduce((sum, card) => sum + lines(card), 0),
        );
        assert.ok(cards.length <= 4);
      }
    }
  }
  assert.equal(raw, 5, 'the engine can deal five pieces to one phone');
  assert.equal(most, 9);
});

const fakePage = () => Object.assign(new EventTarget(), { visibilityState: 'visible' });

test('the screen stays awake, is asked for again after a return, and is let go at the end', async () => {
  const page = fakePage();
  let held = 0;
  let asked = 0;
  const wakeLock = {
    request: async () => {
      asked += 1;
      held += 1;
      return {
        release: async () => {
          held -= 1;
        },
      };
    },
  };
  const settle = () => new Promise((resolve) => setImmediate(resolve));
  const stop = keepAwake(page, wakeLock);
  await settle();
  assert.equal(held, 1);
  held = 0;
  page.visibilityState = 'hidden';
  page.dispatchEvent(new Event('visibilitychange'));
  await settle();
  assert.equal(asked, 1, 'a hidden page does not ask');
  page.visibilityState = 'visible';
  page.dispatchEvent(new Event('visibilitychange'));
  await settle();
  assert.equal(held, 1);
  stop();
  await settle();
  page.dispatchEvent(new Event('visibilitychange'));
  await settle();
  assert.deepEqual([held, asked], [0, 2]);

  keepAwake(page, wakeLock)();
  await settle();
  assert.equal(held, 0, 'a lock that arrives after the page has gone is released');
});

test('no wake lock, or a refused one, changes nothing', async () => {
  assert.doesNotThrow(keepAwake(fakePage(), undefined));
  const refused = { request: () => Promise.reject(new Error('low battery')) };
  assert.doesNotThrow(keepAwake(fakePage(), refused));
  await new Promise((resolve) => setImmediate(resolve));
});
