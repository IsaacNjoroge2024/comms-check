import assert from 'node:assert/strict';
import { test } from 'node:test';
import { keepAwake } from '../src/client/app/wakeLock.ts';
import { clueCards, FRESH_TURN, followMatch, followPractice, NOTICE_MS, type Turn } from '../src/client/room/turn.ts';
import { createMatch, deploy, handOff, playerView } from '../src/server/engine.ts';
import type { Fragment } from '../src/shared/game.ts';
import type { PlayerMatch, PlayerPractice } from '../src/shared/protocol.ts';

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
  assert.deepEqual(follow({ paused: true }), FRESH_TURN, 'a pause');
  assert.deepEqual(followMatch(picked, { ...before, phase: 'OVER' }, before, 0), FRESH_TURN, 'a second match');
  assert.deepEqual(followMatch(picked, before, null, 0), FRESH_TURN);
});

test('in practice a teammate miss keeps the pick, and starting or solving gives a fresh turn', () => {
  const start: PlayerPractice = {
    id: 'first',
    lastMiss: null,
    solvedBy: null,
    callsigns: {},
    kit: ['WALL'],
    fragments: [],
  };
  const missed: PlayerPractice = { ...start, lastMiss: { by: 'b', kind: 'WRONG_ZONE' } };
  assert.equal(followPractice(picked, start, missed).picked, 'WALL');
  assert.equal(followPractice(picked, start, { ...start, kit: ['NET'] }).picked, null, 'the counter moved');
  assert.equal(followPractice({ ...picked, refusal: 'OFFLINE' }, start, start).refusal, null);
  assert.deepEqual(followPractice(picked, null, start), FRESH_TURN);
  assert.deepEqual(followPractice(picked, start, { ...start, id: 'next' }), FRESH_TURN);
  assert.deepEqual(followPractice(picked, start, { ...start, solvedBy: 'b' }), FRESH_TURN);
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
const settle = () => new Promise((resolve) => setImmediate(resolve));

function fakeWakeLock() {
  const pending: (() => void)[] = [];
  const locks: { release: () => Promise<void> }[] = [];
  let held = 0;
  const grant = (resolve: (lock: { release: () => Promise<void> }) => void) => () => {
    let released = false;
    const lock = {
      release: async () => {
        if (!released) held -= 1;
        released = true;
      },
    };
    held += 1;
    locks.push(lock);
    resolve(lock);
  };
  return {
    pending,
    locks,
    held: () => held,
    manual: { request: () => new Promise<{ release: () => Promise<void> }>((resolve) => pending.push(grant(resolve))) },
    instant: { request: () => new Promise<{ release: () => Promise<void> }>((resolve) => grant(resolve)()) },
  };
}

const show = (page: ReturnType<typeof fakePage>, state: 'visible' | 'hidden') => {
  page.visibilityState = state;
  page.dispatchEvent(new Event('visibilitychange'));
};

test('the screen stays awake, is asked for again after a return, and is let go at the end', async () => {
  const page = fakePage();
  const fake = fakeWakeLock();
  const stop = keepAwake(page, fake.instant);
  await settle();
  assert.equal(fake.held(), 1);
  await fake.locks[0]?.release();
  show(page, 'hidden');
  await settle();
  assert.equal(fake.locks.length, 1, 'a hidden page does not ask');
  show(page, 'visible');
  await settle();
  assert.equal(fake.held(), 1);
  stop();
  await settle();
  show(page, 'hidden');
  show(page, 'visible');
  await settle();
  assert.deepEqual([fake.held(), fake.locks.length], [0, 2]);

  keepAwake(page, fake.manual)();
  fake.pending.at(-1)?.();
  await settle();
  assert.equal(fake.held(), 0, 'a lock that arrives after the page has gone is released');
});

test('two requests that both finish after a quick hide and return leave one lock, released at the end', async () => {
  const page = fakePage();
  const fake = fakeWakeLock();
  const stop = keepAwake(page, fake.manual);
  show(page, 'hidden');
  show(page, 'visible');
  for (const grant of fake.pending) grant();
  await settle();
  assert.deepEqual([fake.locks.length, fake.held()], [2, 1]);
  stop();
  await settle();
  assert.equal(fake.held(), 0);
});

test('no wake lock, or a refused one, changes nothing', async () => {
  assert.doesNotThrow(keepAwake(fakePage(), undefined));
  const refused = { request: () => Promise.reject(new Error('low battery')) };
  assert.doesNotThrow(keepAwake(fakePage(), refused));
  await new Promise((resolve) => setImmediate(resolve));
});
