import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  CONFIG, COUNTERS, ZONES, createMatch, deploy, handOff, playerView, publicView, rejoin, tick,
  type Counter, type Fragment, type Match, type Zone,
} from '../src/server/engine.ts';

const names = (n: number) => Array.from({ length: n }, (_, i) => `p${i + 1}`);
const lastResult = (m: Match) => {
  const result = m.results.at(-1);
  assert.ok(result);
  return result;
};
const owner = (m: Match, c: Counter) => m.players.find((p) => m.kits[p]!.includes(c))!;
const solve = (m: Match, now: number) =>
  deploy(m, owner(m, m.wave.answer.counter), { waveId: m.wave.id, ...m.wave.answer }, now).reply;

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

test('crowd screen and phones never receive the live answer or the seed', () => {
  const m = createMatch(names(4), 42, 0);
  const pub = JSON.stringify(publicView(m, 10));
  for (const word of [...ZONES, ...COUNTERS]) assert.ok(!pub.includes(word), `leaked ${word}`);
  for (let t = 1000; t <= 3000; t += 1000) solve(m, t);
  const views = [publicView(m, 3100), ...m.players.map((p) => playerView(m, p, 3100))];
  for (const view of views) {
    for (const key of ['answer', 'decoyZone', 'rngState', 'wave', 'kits']) assert.ok(!(key in view));
    assert.equal(view.debrief, null);
    assert.ok(view.lastResult && view.lastResult.waveId < m.wave.id, 'only a closed wave is shown');
    assert.deepEqual(view.lastResult.answer, lastResult(m).answer);
    assert.equal((JSON.stringify(view).match(/"answer"/g) ?? []).length, 1, 'one answer, from the closed wave');
  }
  for (const p of m.players) assert.deepEqual(playerView(m, p, 3100).fragments, m.wave.fragments[p]);
  tick(m, CONFIG.matchMs);
  const over = publicView(m, CONFIG.matchMs);
  assert.deepEqual(over.debrief?.map((r) => r.answer), m.results.map((r) => r.answer));
});

test('correct deploy scores and starts the next wave; a repeat is stale', () => {
  const m = createMatch(names(3), 7, 0);
  const action = { waveId: 1, ...m.wave.answer };
  const who = owner(m, action.counter);
  assert.deepEqual(deploy(m, who, action, 5000).reply, { ok: true, hit: true });
  assert.equal(m.wave.id, 2);
  assert.ok(m.score >= 1000);
  assert.deepEqual(deploy(m, who, action, 5001).reply, { ok: false, reason: 'STALE_WAVE' });
});

test('a wrong deploy costs one shield, locks the team, and three end the match', () => {
  const m = createMatch(names(2), 3, 0);
  const { counter, zone } = m.wave.answer;
  const bad = ZONES.find((z) => z !== zone)!;
  const who = owner(m, counter);
  assert.deepEqual(deploy(m, who, { waveId: 1, counter, zone: bad }, 100).reply, { ok: true, hit: false });
  assert.equal(m.shields, 2);
  assert.deepEqual(deploy(m, who, { waveId: 1, counter, zone }, 200).reply, { ok: false, reason: 'LOCKED' });
  deploy(m, who, { waveId: 1, counter, zone: bad }, 2200);
  deploy(m, who, { waveId: 1, counter, zone: bad }, 4300);
  assert.equal(m.phase, 'OVER');
  assert.equal(m.results.at(-1)!.misses.length, 3);
});

test('players cannot use a counter they do not hold', () => {
  const m = createMatch(names(4), 11, 0);
  const counter = COUNTERS.find((c) => !m.kits.p1!.includes(c))!;
  const refused = deploy(m, 'p1', { waveId: 1, counter, zone: 'TOWER' }, 1);
  assert.deepEqual(refused.reply, { ok: false, reason: 'NOT_YOUR_COUNTER' });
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
  const { reply } = deploy(m, owner(m, action.counter), action, CONFIG.waveMaxMs + 1);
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

test('every closed wave result carries the answer of that wave', () => {
  const scenarios: [string, (m: Match) => { zone: Zone; counter: Counter }][] = [
    ['SOLVED', (m) => { const live = m.wave.answer; solve(m, 1000); return live; }],
    ['EXPIRED', (m) => { const live = m.wave.answer; tick(m, CONFIG.waveMaxMs); return live; }],
    ['FAILED', (m) => {
      const live = m.wave.answer;
      const bad = ZONES.find((z) => z !== live.zone)!;
      const action = { waveId: 1, counter: live.counter, zone: bad };
      for (const t of [100, 2200, 4300]) deploy(m, owner(m, live.counter), action, t);
      return live;
    }],
    ['TIME_UP', (m) => {
      for (let t = 5000; t < CONFIG.matchMs; t += 5000) solve(m, t);
      const live = m.wave.answer;
      tick(m, CONFIG.matchMs);
      return live;
    }],
    ['ABANDONED', (m) => { const live = m.wave.answer; handOff(m, 'p1', 100); return live; }],
  ];
  for (const [outcome, play] of scenarios) {
    const m = createMatch(names(outcome === 'ABANDONED' ? 2 : 3), 7, 0);
    const live = play(m);
    const last = lastResult(m);
    assert.equal(last.outcome, outcome);
    assert.deepEqual(last.answer, live, outcome);
    assert.ok(m.phase === 'OVER' || m.results.every((r) => r.waveId < m.wave.id), 'the running wave has no result');
  }
});

test('a handed-off player who returns is restored from the next wave with one button', () => {
  const m = createMatch(names(3), 21, 0);
  assert.ok(handOff(m, 'p1', 8000));
  const before = structuredClone({ kits: m.kits, fragments: m.wave.fragments });
  assert.equal(rejoin(m, 'p1', 9000), true);
  assert.equal(rejoin(m, 'p1', 9001), false, 'a second call changes nothing');
  assert.deepEqual({ kits: m.kits, fragments: m.wave.fragments }, before, 'nothing moves mid-wave');
  const waiting = playerView(m, 'p1', 9100);
  assert.deepEqual([waiting.rejoining, waiting.kit, waiting.fragments], [true, [], []]);
  assert.deepEqual(deploy(m, 'p1', { waveId: 1, ...m.wave.answer }, 9150).reply, { ok: false, reason: 'NOT_YOUR_COUNTER' });
  assert.deepEqual(solve(m, 9200), { ok: true, hit: true });
  assert.ok(m.players.includes('p1'));
  const back = playerView(m, 'p1', 9300);
  assert.equal(back.rejoining, false);
  assert.equal(back.kit.length, 1);
  for (const c of COUNTERS) {
    assert.equal(m.players.filter((p) => m.kits[p]?.includes(c)).length, 1, `${c} has one owner`);
  }
  assert.deepEqual(solveFromFragments(Object.values(m.wave.fragments).flat()), m.wave.answer);
});

test('rejoin: any dropped player can return, nobody holds two copies of a button, the team stays solvable', () => {
  for (let seed = 0; seed < 3000; seed++) {
    const n = 3 + (seed % 3);
    const m = createMatch(names(n), seed, 0);
    for (let w = 0; w < seed % 5; w++) solve(m, (w + 1) * 1000);
    const gone = m.players[seed % n] ?? '';
    handOff(m, gone, 8000);
    assert.ok(rejoin(m, gone, 8100));
    assert.deepEqual(solve(m, 8200), { ok: true, hit: true });
    assert.ok(m.players.includes(gone) && m.players.length === n);
    for (const p of m.players) assert.ok((m.kits[p]?.length ?? 0) >= 1, 'every player has a button');
    for (const c of COUNTERS) {
      const owners = m.players.filter((p) => m.kits[p]?.includes(c)).length;
      assert.ok(owners >= 1 && (n <= 4 ? owners === 1 : owners <= 2), `${c} owners: ${owners}`);
    }
    assert.deepEqual(solveFromFragments(Object.values(m.wave.fragments).flat()), m.wave.answer);
  }
});

test('a player who drops again before the next wave is not dealt back in', () => {
  const m = createMatch(names(3), 5, 0);
  handOff(m, 'p1', 8000);
  rejoin(m, 'p1', 8100);
  handOff(m, 'p1', 17_000);
  assert.equal(playerView(m, 'p1', 17_100).rejoining, false);
  solve(m, 17_200);
  assert.ok(!m.players.includes('p1'));
  assert.deepEqual(m.kits.p1, []);
  assert.equal(rejoin(createMatch(names(3), 5, 0), 'nobody', 100), false, 'unknown ids are ignored');
});

test('solo mode: if the human drops, the match ends instead of handing the buttons to the computer seats', () => {
  const m = createMatch(['human', 'bot1', 'bot2'], 4, 0, ['human']);
  assert.equal(handOff(m, 'human', 8000), true);
  assert.equal(m.phase, 'OVER');
  assert.equal(lastResult(m).outcome, 'ABANDONED');
  assert.deepEqual([m.kits.bot1, m.kits.bot2], [[], []]);
});

test('the match keeps every callsign, so the debrief names survive hand-off', () => {
  const callsigns = { p1: 'Falcon', p2: 'Comet', p3: 'Raven' };
  const m = createMatch(names(3), 2, 0, undefined, callsigns);
  handOff(m, 'p1', 8000);
  assert.deepEqual(publicView(m, 8100).callsigns, callsigns);
  assert.deepEqual(playerView(m, 'p2', 8100).callsigns, callsigns);
  assert.deepEqual(createMatch(names(2), 1, 0).callsigns, { p1: 'p1', p2: 'p2' });
});

test('deploy reports whether anything changed, so a refused tap that changes nothing is not broadcast', () => {
  const m = createMatch(names(2), 3, 0);
  const { counter, zone } = m.wave.answer;
  const who = owner(m, counter);
  const bad = ZONES.find((z) => z !== zone);
  const notMine = COUNTERS.find((c) => !m.kits[who]?.includes(c));
  assert.ok(bad && notMine);
  assert.equal(deploy(m, who, { waveId: 99, counter, zone }, 100).changed, false, 'stale wave id');
  assert.equal(deploy(m, who, { waveId: 1, counter: notMine, zone }, 100).changed, false, 'not your counter');
  assert.equal(deploy(m, who, { waveId: 1, counter, zone: bad }, 200).changed, true, 'a wrong tap costs a shield');
  assert.equal(deploy(m, who, { waveId: 1, counter, zone }, 300).changed, false, 'locked out');
  assert.equal(deploy(m, who, { waveId: 1, counter, zone }, 3000).changed, true, 'a right tap scores');
});

test('a refused tap still reports a change when it made the clock move the match on', () => {
  const m = createMatch(names(2), 3, 0);
  const { counter, zone } = m.wave.answer;
  const late = deploy(m, owner(m, counter), { waveId: 1, counter, zone }, CONFIG.waveMaxMs + 1);
  assert.deepEqual(late.reply, { ok: false, reason: 'STALE_WAVE' });
  assert.equal(late.changed, true, 'the wave expired and a shield was lost');
  const over = createMatch(names(2), 3, 0);
  tick(over, CONFIG.matchMs);
  assert.equal(deploy(over, 'p1', { waveId: 1, counter, zone }, CONFIG.matchMs + 1).changed, false, 'already over');
});

test('handOff reports whether anything changed, including what its own clock tick changed', () => {
  const m = createMatch(names(3), 21, 0);
  assert.equal(handOff(m, 'nobody', 100), false, 'an unknown player changes nothing');
  assert.equal(handOff(m, 'p1', 8000), true);
  assert.equal(handOff(m, 'p1', 8001), false, 'already handed off');
  const late = createMatch(names(2), 21, 0);
  assert.equal(handOff(late, 'nobody', CONFIG.waveMaxMs + 1), true, 'the wave expired during the tick');
  assert.equal(late.wave.id, 2);
});
