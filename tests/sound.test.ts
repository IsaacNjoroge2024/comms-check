import assert from 'node:assert/strict';
import { mock, test } from 'node:test';
import { createCountdown } from '../src/client/app/countdown.ts';
import { matchCues, practiceCues } from '../src/client/app/cues.ts';
import { createSound, lengthOf, NOTES } from '../src/client/app/sound.ts';
import { createVibration } from '../src/client/app/vibration.ts';
import { headline } from '../src/client/room/messages.ts';
import { createSwitchStore } from '../src/client/room/storage.ts';
import type { WaveResult } from '../src/shared/game.ts';
import type { PublicMatch } from '../src/shared/protocol.ts';

const wave = (outcome: WaveResult['outcome']): WaveResult => ({
  waveId: 1,
  outcome,
  tookMs: 6_000,
  solvedBy: outcome === 'SOLVED' ? 'p1' : null,
  misses: [],
  answer: { zone: 'CAVE', counter: 'NET' },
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
const with_ = (change: Partial<PublicMatch>): PublicMatch => ({ ...running, ...change });
const over = (...outcomes: WaveResult['outcome'][]) =>
  with_({ phase: 'OVER', debrief: outcomes.map(wave), lastResult: wave(outcomes.at(-1) ?? 'TIME_UP') });

test('each event has its own cues, and a match that is already running has none', () => {
  const first = with_({ waveId: 1, matchMsLeft: 74_900 });
  assert.deepEqual(matchCues(null, first), ['wave']);
  assert.deepEqual(matchCues(null, running), []);
  assert.deepEqual(matchCues(null, { ...first, paused: true }), [], 'a page opened during an early pause');
  assert.deepEqual(matchCues({ ...first, paused: true }, first), [], 'a resume');
  assert.deepEqual(matchCues(running, running), []);
  assert.deepEqual(matchCues(running, with_({ waveId: 5, lastResult: wave('SOLVED') })), ['hit', 'wave']);
  assert.deepEqual(matchCues(running, with_({ shields: 2, lockMsLeft: 2_000 })), ['miss']);
  assert.deepEqual(matchCues(running, with_({ shields: 2, waveId: 5, lastResult: wave('EXPIRED') })), [
    'shield',
    'wave',
  ]);
  assert.deepEqual(matchCues(running, with_({ paused: true })), []);
  assert.deepEqual(matchCues(over('FAILED'), first), ['wave'], 'a new solo match in the same room');
});

test('the end has one cue, and win is only for a match that was held to the clock', () => {
  assert.deepEqual(matchCues(running, over('SOLVED', 'TIME_UP')), ['win']);
  for (const lost of [
    over('SOLVED', 'FAILED'),
    over('SOLVED', 'EXPIRED'),
    over('EXPIRED', 'TIME_UP'),
    over('ABANDONED'),
  ])
    assert.deepEqual(matchCues(running, { ...lost, shields: 0 }), ['lose'], headline(lost));
});

test('practice has a hit and a miss, and a new practice starts silent', () => {
  const practice = { id: 'a', lastMiss: null, solvedBy: null, callsigns: {} };
  const missed = { ...practice, lastMiss: { by: 'p1', kind: 'WRONG_ZONE' } as const };
  assert.deepEqual(practiceCues(null, practice), []);
  assert.deepEqual(practiceCues(practice, missed), ['miss']);
  assert.deepEqual(practiceCues(missed, structuredClone(missed)), []);
  assert.deepEqual(practiceCues(missed, { ...missed, solvedBy: 'p1' }), ['hit']);
  assert.deepEqual(practiceCues(missed, { ...practice, id: 'b' }), []);
});

test('sounds stay short, so players can talk', () => {
  for (const cue of ['countdown', 'hit', 'miss', 'shield', 'wave'] as const) assert.ok(lengthOf(cue) <= 0.5, cue);
  for (const cue of ['win', 'lose'] as const) assert.ok(lengthOf(cue) <= 1, cue);
  for (const { hz, to = hz } of Object.values(NOTES).flat()) assert.ok(Math.min(hz, to) >= 150, 'small speakers');
});

function memory(saved: Record<string, string> = {}) {
  return {
    saved,
    getItem: (key: string) => saved[key] ?? null,
    setItem: (key: string, value: string) => {
      saved[key] = value;
    },
    removeItem: () => {},
  };
}

function fakeAudio() {
  const listeners: (() => void)[] = [];
  const audio = {
    state: 'suspended',
    addEventListener: (_: string, listener: () => void) => listeners.push(listener),
    async resume() {
      audio.state = 'running';
      for (const listener of listeners) listener();
    },
    async close() {
      audio.state = 'closed';
    },
  };
  return audio;
}

const settled = () => new Promise(setImmediate);

test('no audio is made before a click, and mute is remembered', async () => {
  const store = memory();
  const heard: string[] = [];
  const made: ReturnType<typeof fakeAudio>[] = [];
  const open = () => {
    const audio = fakeAudio();
    made.push(audio);
    return audio;
  };
  const create = () =>
    createSound(
      createSwitchStore(() => store, 'test', true),
      open,
      (_, cues) => heard.push(...cues),
    );
  const page = new EventTarget();
  const sound = create();
  const stop = sound.listen(page);
  sound.play(['hit']);
  assert.equal(made.length, 0);
  assert.equal(sound.state(), 'waiting');
  page.dispatchEvent(new Event('click'));
  page.dispatchEvent(new Event('click'));
  assert.equal(made.length, 1);
  assert.equal(sound.state(), 'on');
  sound.play(['miss']);
  await settled();
  assert.deepEqual(heard, ['miss']);

  sound.play(['win']);
  sound.toggle();
  await settled();
  assert.deepEqual(heard, ['miss'], 'mute also stops a sound that was about to start');
  assert.equal(sound.state(), 'off');
  assert.equal(made[0]?.state, 'closed');
  assert.equal(create().state(), 'off');
  page.dispatchEvent(new Event('click'));
  assert.equal(made.length, 1);
  sound.toggle();
  assert.equal(sound.state(), 'on');
  assert.equal(create().state(), 'waiting');
  stop();
});

test('storage or audio that throws leaves the game silent, not broken', () => {
  const blocked = () => {
    throw new Error('blocked');
  };
  const sound = createSound(createSwitchStore(blocked, 'test', true), blocked, blocked);
  sound.toggle();
  sound.play(['hit']);
  assert.equal(sound.state(), 'missing');
});

test('vibration needs a phone that has it, a tap first, and the switch on', () => {
  const felt: unknown[] = [];
  const device = { vibrate: (pattern: unknown) => felt.push(pattern) > 0, userActivation: { hasBeenActive: false } };
  const store = createSwitchStore(() => memory(), 'test', true);
  const phone = createVibration(store, device, true);
  phone.play(['miss']);
  assert.deepEqual(felt, []);
  device.userActivation.hasBeenActive = true;
  phone.play(['miss', 'wave']);
  phone.play(['countdown']);
  phone.play([]);
  assert.equal(felt.length, 1);
  phone.toggle();
  phone.play(['miss']);
  assert.equal(felt.length, 1);
  assert.equal(createVibration(store, {}, true).state(), 'missing');
  assert.equal(createVibration(store, device, false).state(), 'missing');
});

test('the last five seconds count once each, and stop during a pause', () => {
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    let ticks = 0;
    const count = () => {
      ticks += 1;
    };
    const { follow, reset } = createCountdown();
    let stop = follow(6_000, count);
    mock.timers.tick(1_000);
    stop();
    stop = follow(5_100, count);
    mock.timers.tick(1_200);
    assert.equal(ticks, 2, 'a late time that is above five seconds again');
    stop();
    stop = follow(4_020, count);
    mock.timers.tick(500);
    assert.equal(ticks, 2, 'a time from the server that is a little later than ours');
    stop();
    stop = follow(0, count);
    mock.timers.tick(10_000);
    assert.equal(ticks, 2, 'a pause or a lost connection');
    stop = follow(3_500, count);
    mock.timers.tick(10_000);
    assert.equal(ticks, 5);
    stop();
    reset();
    stop = follow(75_000, count);
    mock.timers.tick(75_000);
    assert.equal(ticks, 10, 'the next match');
    stop();
  } finally {
    mock.timers.reset();
  }
});
