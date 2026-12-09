import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  CONFIG, COUNTERS, ZONES, createMatch, deploy, handOff, playerView, publicView, tick,
  type Counter, type Fragment, type Match, type Zone,
} from '../src/server/engine.ts';

const names = (n: number) => Array.from({ length: n }, (_, i) => `p${i + 1}`);
const owner = (m: Match, c: Counter) => m.players.find((p) => m.kits[p]!.includes(c))!;
const solve = (m: Match, now: number) =>
  deploy(m, owner(m, m.wave.answer.counter), { waveId: m.wave.id, ...m.wave.answer }, now);

/** Solves the wave using ONLY the fragments, like a team that shared everything. */
function solveFromFragments(frags: Fragment[]): { zone: Zone; counter: Counter } {
  const where = frags.find((f) => f.kind === 'WHERE')!;
  const what = frags.find((f) => f.kind === 'WHAT')!;
  const rows = frags.flatMap((f) => (f.kind === 'RULE' ? f.rows : []));
  const filter = frags.find((f) => f.kind === 'FILTER');
  const real = what.signals.filter((s) => s.shape !== filter?.fakeShape);
  assert.equal(real.length, 1, 'exactly one real signal');
  return {
    zone: where.signals.find((s) => s.id === real[0]!.id)!.zone,
    counter: rows.find((r) => r.shape === real[0]!.shape)!.counter,
  };
}

test('10,000 seeds: solvable, split between players, nobody holds everything, all counters owned', () => {
  for (let seed = 0; seed < 10_000; seed++) {
    const n = 2 + (seed % 4);
    const m = createMatch(names(n), seed, 0);
    for (const c of COUNTERS) assert.ok(owner(m, c), `counter ${c} has an owner`);
    for (const p of m.players) assert.ok(m.kits[p]!.length >= 1, 'every player has a button');
    for (let w = 1; w <= 7; w++) {
      const all = Object.values(m.wave.fragments).flat();
      assert.deepEqual(solveFromFragments(all), m.wave.answer);
      for (const p of m.players) assert.ok(m.wave.fragments[p]!.length < all.length);
      if (m.wave.jammed) assert.equal(m.wave.fragments[m.wave.jammed]!.length, 0);
      const sizes = m.players.filter((p) => p !== m.wave.jammed).map((p) => m.wave.fragments[p]!.length);
      assert.ok(Math.max(...sizes) - Math.min(...sizes) <= 1, 'balanced deal');
      assert.notEqual(m.wave.decoyZone, m.wave.answer.zone);
      solve(m, w * 1000);
    }
  }
});

test('crowd screen and phones never receive the answer or the seed', () => {
  const m = createMatch(names(4), 42, 0);
  const pub = JSON.stringify(publicView(m, 10));
  for (const word of [...ZONES, ...COUNTERS]) assert.ok(!pub.includes(word), `leaked ${word}`);
  for (const p of m.players) {
    const view = playerView(m, p, 10) as Record<string, unknown>;
    for (const key of ['answer', 'decoyZone', 'rngState', 'wave', 'kits']) assert.ok(!(key in view));
    assert.deepEqual(view.fragments, m.wave.fragments[p]);
  }
});

test('correct deploy scores and starts the next wave; a repeat is stale', () => {
  const m = createMatch(names(3), 7, 0);
  const action = { waveId: 1, ...m.wave.answer };
  const who = owner(m, action.counter);
  assert.deepEqual(deploy(m, who, action, 5000), { ok: true, hit: true });
  assert.equal(m.wave.id, 2);
  assert.ok(m.score >= 1000);
  assert.deepEqual(deploy(m, who, action, 5001), { ok: false, reason: 'STALE_WAVE' });
});

test('a wrong deploy costs one shield, locks the team, and three end the match', () => {
  const m = createMatch(names(2), 3, 0);
  const { counter, zone } = m.wave.answer;
  const bad = ZONES.find((z) => z !== zone)!;
  const who = owner(m, counter);
  assert.deepEqual(deploy(m, who, { waveId: 1, counter, zone: bad }, 100), { ok: true, hit: false });
  assert.equal(m.shields, 2);
  assert.deepEqual(deploy(m, who, { waveId: 1, counter, zone }, 200), { ok: false, reason: 'LOCKED' });
  deploy(m, who, { waveId: 1, counter, zone: bad }, 2200);
  deploy(m, who, { waveId: 1, counter, zone: bad }, 4300);
  assert.equal(m.phase, 'OVER');
  assert.equal(m.results.at(-1)!.misses.length, 3);
});

test('players cannot use a counter they do not hold', () => {
  const m = createMatch(names(4), 11, 0);
  const counter = COUNTERS.find((c) => !m.kits.p1!.includes(c))!;
  assert.deepEqual(deploy(m, 'p1', { waveId: 1, counter, zone: 'TOWER' }, 1), { ok: false, reason: 'NOT_YOUR_COUNTER' });
});

test('idle team: waves expire, shields run out', () => {
  const m = createMatch(names(2), 1, 0);
  tick(m, CONFIG.waveMaxMs * 3);
  assert.equal(m.phase, 'OVER');
  assert.equal(m.shields, 0);
  assert.equal(m.results.filter((r) => r.outcome === 'EXPIRED').length, 3);
});

test('the match always ends at 75 s, and a late tap is refused', () => {
  const m = createMatch(names(3), 5, 0);
  for (let t = 5000; t < CONFIG.matchMs; t += 5000) solve(m, t);
  const late = solve(m, CONFIG.matchMs);
  assert.deepEqual(late, { ok: false, reason: 'OVER' });
  assert.equal(m.results.at(-1)!.outcome, 'TIME_UP');
});

test('a late tap cannot solve an expired wave', () => {
  const m = createMatch(names(2), 9, 0);
  const action = { waveId: 1, ...m.wave.answer };
  const reply = deploy(m, owner(m, action.counter), action, CONFIG.waveMaxMs + 1);
  assert.deepEqual(reply, { ok: false, reason: 'STALE_WAVE' });
});

test('solo mode: the human owns every button, computer seats own none', () => {
  const m = createMatch(['human', 'bot1', 'bot2'], 4, 0, ['human']);
  assert.equal(m.kits.human!.length, 4);
  assert.equal(m.kits.bot1!.length, 0);
});

test('same seed and same actions give the same match', () => {
  const a = createMatch(names(4), 99, 0);
  const b = createMatch(names(4), 99, 0);
  for (let t = 3000; t < 30_000; t += 3000) { solve(a, t); solve(b, t); }
  assert.deepEqual(a, b);
});

test('random guessing is a poor strategy', () => {
  let solved = 0;
  for (let seed = 0; seed < 2000; seed++) {
    const m = createMatch(names(2), seed, 0);
    let now = 0;
    let k = seed;
    while (m.phase === 'RUNNING') {
      k = (k * 1103515245 + 12345) >>> 0;
      const counter = COUNTERS[(k >>> 8) % 4]!;
      deploy(m, owner(m, counter), { waveId: m.wave.id, counter, zone: ZONES[(k >>> 16) % 4]! }, (now += 2100));
    }
    solved += m.results.filter((r) => r.outcome === 'SOLVED').length;
  }
  console.log(`random guessing solves ${(solved / 2000).toFixed(2)} waves per match on average`);
  assert.ok(solved / 2000 < 0.6);
});

test('hand-off: after any player drops, the others still hold every button and every clue', () => {
  for (let seed = 0; seed < 4000; seed++) {
    const n = 3 + (seed % 3);
    const m = createMatch(names(n), seed, 0);
    for (let w = 0; w < seed % 7; w++) solve(m, (w + 1) * 1000);
    const gone = m.players[seed % n]!;
    assert.ok(handOff(m, gone, 8000));
    for (const c of COUNTERS) assert.ok(owner(m, c), `counter ${c} still owned`);
    const left = m.players.flatMap((p) => m.wave.fragments[p]!);
    assert.deepEqual(solveFromFragments(left), m.wave.answer);
    assert.deepEqual(solve(m, 8100), { ok: true, hit: true });
    assert.equal(m.wave.fragments[gone], undefined, 'later waves skip the missing player');
  }
});

test('hand-off: one player left means the match ends', () => {
  const m = createMatch(names(2), 8, 0);
  handOff(m, 'p1', 100);
  assert.equal(m.phase, 'OVER');
  assert.equal(m.results.at(-1)!.outcome, 'ABANDONED');
});
