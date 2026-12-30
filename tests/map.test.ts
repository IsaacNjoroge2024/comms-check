import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { effectsBetween, type MapView, matchMap, practiceMap } from '../src/client/app/mapView.ts';
import { COUNTERS, type WaveResult, ZONES } from '../src/shared/game.ts';
import type { PublicMatch } from '../src/shared/protocol.ts';

const result = (outcome: WaveResult['outcome'], answer: WaveResult['answer']): WaveResult => ({
  waveId: 3,
  outcome,
  tookMs: 6_000,
  solvedBy: outcome === 'SOLVED' ? 'p1' : null,
  misses: [],
  answer,
});

const running: PublicMatch = {
  phase: 'RUNNING',
  paused: false,
  waveId: 4,
  shields: 3,
  score: 3_000,
  matchMsLeft: 40_000,
  waveMsLeft: 20_000,
  lockMsLeft: 0,
  lastResult: null,
  debrief: null,
  callsigns: { p1: 'Falcon' },
};
const view = (change: Partial<PublicMatch> = {}) => matchMap({ ...running, ...change });
const play = (before: MapView, change: Partial<PublicMatch>) => effectsBetween(before, view(change));

test('the map gets the same view whatever the answer of the last wave was', () => {
  for (const outcome of ['SOLVED', 'EXPIRED', 'FAILED', 'TIME_UP', 'ABANDONED'] as const) {
    const views = ZONES.flatMap((zone) =>
      COUNTERS.map((counter) => JSON.stringify(view({ lastResult: result(outcome, { zone, counter }) }))),
    );
    assert.equal(new Set(views).size, 1, outcome);
    assert.doesNotMatch(views[0] ?? '', new RegExp([...ZONES, ...COUNTERS].join('|')));
  }
});

test('each event plays its own effect, once', () => {
  const answer = { zone: 'CAVE', counter: 'NET' } as const;
  const before = view();
  const solved = { waveId: 5, lastResult: result('SOLVED', answer) };
  assert.deepEqual(play(before, solved), ['solve']);
  assert.deepEqual(play(view(solved), { ...solved, waveMsLeft: 5_000 }), []);
  assert.deepEqual(play(before, { shields: 2, lockMsLeft: 2_000 }), ['miss']);
  assert.deepEqual(play(before, { shields: 2, waveId: 5, lastResult: result('EXPIRED', answer) }), ['shield']);
  assert.deepEqual(play(before, { phase: 'OVER', lastResult: result('TIME_UP', answer) }), ['end']);
  const last = view({ shields: 1 });
  const lateMiss = { phase: 'OVER', shields: 0, lockMsLeft: 900, lastResult: result('EXPIRED', answer) } as const;
  assert.deepEqual(play(last, lateMiss), ['shield', 'end']);
  assert.deepEqual(play(last, { phase: 'OVER', shields: 0, lastResult: result('FAILED', answer) }), ['miss', 'end']);
  assert.deepEqual(play(last, { phase: 'OVER', shields: 0, lastResult: result('EXPIRED', answer) }), ['shield', 'end']);
});

test('only a match that has just begun plays the start; a refresh or a resume does not', () => {
  assert.deepEqual(effectsBetween(null, view({ waveId: 1, matchMsLeft: 74_900 })), ['start']);
  assert.deepEqual(effectsBetween(null, view({ waveId: 1, matchMsLeft: 60_000 })), []);
  assert.deepEqual(effectsBetween(null, view({ shields: 1 })), []);
  const early = { ...running, waveId: 1, matchMsLeft: 74_500 };
  assert.deepEqual(effectsBetween(null, matchMap(early, true)), []);
});

test('threat pulses speed up as the wave runs out, and stop in practice and at the end', () => {
  const dangers = [22_000, 12_000, 6_000].map((waveMsLeft) => view({ waveMsLeft }).danger);
  assert.deepEqual(dangers, [1, 2, 3]);
  assert.equal(view({ phase: 'OVER' }).danger, 0);
  const practice = { id: 'a', lastMiss: null, solvedBy: null, callsigns: {} };
  assert.equal(practiceMap(practice).danger, 0);
  assert.deepEqual(effectsBetween(practiceMap(practice), practiceMap({ ...practice, solvedBy: 'p1' })), ['solve']);
});

test('PixiJS is imported by the map scene only, and the scene only on demand', () => {
  const root = new URL('../src/client/', import.meta.url);
  for (const path of readdirSync(root, { recursive: true, encoding: 'utf8' })) {
    if (!/\.tsx?$/.test(path)) continue;
    const code = readFileSync(new URL(path.replaceAll('\\', '/'), root), 'utf8');
    if (!path.endsWith('mapScene.ts')) assert.doesNotMatch(code, /['"]pixi\.js/, path);
    assert.doesNotMatch(code, /^import (?!type)[^;]*mapScene/m, path);
  }
});
