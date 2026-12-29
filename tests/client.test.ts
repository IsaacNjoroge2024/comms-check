import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { isSolo, joinLink, roomCodeOf, surfaceOf } from '../src/client/app/route.ts';
import { clocksAt, MATCH_MS, WAVE_MS } from '../src/client/room/clock.ts';
import {
  explain,
  headline,
  HOW_TO_PLAY,
  HOW_TO_SOLO,
  practiceTip,
  sayClue,
  wavesSolved,
  yourPicks,
} from '../src/client/room/messages.ts';
import { createRoomStore, createSeatStore } from '../src/client/room/storage.ts';
import { CONFIG } from '../src/server/engine.ts';
import type { WaveResult } from '../src/shared/game.ts';
import { REASONS, type Reason } from '../src/shared/protocol.ts';

const client = new URL('../src/client/', import.meta.url);
const sources = readdirSync(client, { recursive: true })
  .map((file) => String(file).replaceAll('\\', '/'))
  .filter((file) => /\.tsx?$/.test(file))
  .map((file) => ({ file, text: readFileSync(new URL(file, client), 'utf8') }));

test('each path opens its own surface and anything else opens none', () => {
  assert.equal(surfaceOf('/'), 'screen');
  assert.equal(surfaceOf('/play'), 'phone');
  assert.equal(surfaceOf('/play/'), 'phone');
  assert.equal(surfaceOf('/staff'), 'staff');
  for (const path of ['/index.html', '/player', '/play/x', '/toString']) assert.equal(surfaceOf(path), null, path);
});

test('a phone at the public address gets the phone page, and nothing else depends on size', () => {
  assert.equal(surfaceOf('/', true), 'phone');
  assert.equal(surfaceOf('/play', true), 'phone');
  assert.equal(surfaceOf('/staff', true), 'staff');
  assert.equal(surfaceOf('/nope', true), null);
});

test('the solo address starts a match, or names the one to go back to', () => {
  assert.deepEqual([isSolo('?solo'), roomCodeOf('?solo', 'solo')], [true, null]);
  assert.deepEqual([isSolo('?solo=k7qm'), roomCodeOf('?solo=k7qm', 'solo')], [true, 'K7QM']);
  assert.deepEqual([isSolo('?room=K7QM'), roomCodeOf('?solo=K7QM')], [false, null]);
});

test('a room code is trimmed and upper-cased, and a bad one is ignored', () => {
  assert.equal(roomCodeOf('?room=k7qm'), 'K7QM');
  assert.equal(roomCodeOf('?room=%20K7QM%20'), 'K7QM');
  for (const search of ['', '?room=', '?room=K7Q', '?room=K7QMX', '?room=%3Cb%3E1', '?code=K7QM']) {
    assert.equal(roomCodeOf(search), null, search);
  }
});

test('the join link opens the room, and an address phones cannot reach is marked local', () => {
  assert.deepEqual(joinLink('http://192.168.1.20:3000', 'K7QM'), {
    href: 'http://192.168.1.20:3000/play?room=K7QM',
    label: '192.168.1.20:3000/play',
    local: false,
  });
  for (const host of [
    'localhost:3000',
    'localhost.:3000',
    'LOCALHOST',
    'app.localhost',
    'app.localhost.',
    '127.0.0.1',
    '127.1',
    '0.0.0.0',
    '[::1]:3000',
  ]) {
    assert.equal(joinLink(`http://${host}`, 'K7QM').local, true, host);
  }
  for (const host of ['play.example', 'localhost.example', '127.0.0.1.example', '10.0.0.5']) {
    assert.equal(joinLink(`https://${host}`, 'K7QM').local, false, host);
  }
});

test('the full length of each clock bar matches the engine', () => {
  assert.deepEqual([MATCH_MS, WAVE_MS], [CONFIG.matchMs, CONFIG.waveMaxMs]);
});

test('every reason has its own title and a next step', () => {
  const titles = [...REASONS, 'OFFLINE' as const].map((reason) => {
    const { title, line } = explain(reason);
    assert.ok(title.length > 0 && title.length <= 28, `${reason} title`);
    assert.match(line, /^[A-Z].*\.$/, `${reason} line`);
    return title;
  });
  assert.equal(new Set(titles).size, titles.length);
  assert.equal(explain('FROM_A_NEWER_SERVER' as Reason).title, 'Something went wrong');
});

test('the lobby has three short steps, and each practice miss is named and explained in its own words', () => {
  assert.equal(HOW_TO_PLAY.length, 3);
  const callsigns = { p1: 'Falcon' };
  const tips = ([null, 'WRONG_ZONE', 'WRONG_COUNTER', 'BOTH_WRONG'] as const).map((kind) =>
    practiceTip({ id: 'p', lastMiss: kind && { by: 'p1', kind }, solvedBy: null, callsigns }),
  );
  assert.equal(new Set(tips).size, 4);
  for (const tip of tips.slice(1)) assert.match(tip, /^Falcon: .*wrong/i);
  for (const text of [...HOW_TO_PLAY, ...tips]) assert.ok(text.length <= 64, text);
});

test('a bot says every part of a clue in plain words', () => {
  assert.equal(HOW_TO_SOLO.length, 3);
  assert.deepEqual(sayClue({ kind: 'FILTER', fakeShape: 'BOX' }), ['BOX is fake.', 'Ignore it.']);
  const where = [
    { id: 'A', zone: 'CAVE' },
    { id: 'B', zone: 'TOWER' },
  ] as const;
  assert.deepEqual(sayClue({ kind: 'WHERE', signals: [...where] }), ['A is at the CAVE.', 'B is at the TOWER.']);
  assert.deepEqual(sayClue({ kind: 'WHAT', signals: [{ id: 'A', shape: 'STAR' }] }), ['A is a STAR.']);
  assert.deepEqual(sayClue({ kind: 'RULE', rows: [{ shape: 'BOX', counter: 'NET' }] }), ['BOX needs NET.']);
});

test('the result counts solved waves and uses the singular for one', () => {
  const wave = { waveId: 1, tookMs: 1, solvedBy: null, misses: [], answer: { zone: 'CAVE', counter: 'NET' } } as const;
  const over = (...outcomes: ('SOLVED' | 'FAILED')[]) =>
    wavesSolved({ debrief: outcomes.map((outcome) => ({ ...wave, misses: [], outcome })) });
  assert.equal(over('FAILED'), '0 of 1 wave solved');
  assert.equal(over('SOLVED', 'SOLVED', 'FAILED'), '2 of 3 waves solved');
});

const ended = (...waves: Partial<WaveResult>[]): WaveResult[] =>
  waves.map((change, i) => ({
    waveId: i + 1,
    outcome: 'SOLVED',
    tookMs: 5_000,
    solvedBy: null,
    misses: [],
    answer: { zone: 'CAVE', counter: 'NET' },
    ...change,
  }));

test('the headline follows from the recorded outcomes and never explains them', () => {
  const miss = { by: 'a', kind: 'WRONG_ZONE' } as const;
  const lines = [
    [ended({}, { outcome: 'TIME_UP' }), 'Flawless run!'],
    [ended({ misses: [miss] }, { outcome: 'TIME_UP' }), 'You held out to the end!'],
    [ended({}, { outcome: 'EXPIRED' }, { outcome: 'TIME_UP' }), 'You held out to the end!'],
    [ended({}, { outcome: 'TIME_UP', misses: [miss] }), 'You held out to the end!'],
    [ended({}, { outcome: 'FAILED', misses: [miss, miss, miss] }), 'Good fight. Go again!'],
    [ended({}, { outcome: 'EXPIRED' }), 'Good fight. Go again!'],
    [ended({ outcome: 'TIME_UP' }), 'Tough match. Go again!'],
    [ended({ outcome: 'FAILED' }), 'Tough match. Go again!'],
    [ended({}, { outcome: 'ABANDONED' }), 'Cut short. Come back soon!'],
  ] as const;
  for (const [debrief, line] of lines) {
    assert.equal(headline({ debrief: [...debrief] }), line);
    assert.doesNotMatch(line, /talk|speech|said|heard|hand|fast|quick/i);
  }
});

test('your picks count only what this phone sent', () => {
  const debrief = ended(
    { solvedBy: 'me' },
    { solvedBy: 'you', misses: [{ by: 'me', kind: 'BOTH_WRONG' }] },
    { solvedBy: 'me', misses: [{ by: 'you', kind: 'HIT_DECOY' }] },
  );
  assert.equal(yourPicks({ debrief, you: 'me' }), 'Your picks: 2 right, 1 wrong.');
  assert.equal(yourPicks({ debrief, you: 'late' }), 'No picks from this phone.');
});

test('clocks count down from the last message, stop at zero and never run ahead of the server', () => {
  const match = { matchMsLeft: 60_000, waveMsLeft: 2_000, lockMsLeft: 500 };
  assert.deepEqual(clocksAt(match, 1_000, 1_000), match);
  assert.deepEqual(clocksAt(match, 1_000, 2_500), { matchMsLeft: 58_500, waveMsLeft: 500, lockMsLeft: 0 });
  assert.deepEqual(clocksAt(match, 1_000, 400), match, 'a tick from before the message changes nothing');
  assert.equal(clocksAt(match, 1_000, 999_999).matchMsLeft, 0);
});

test('broken or blocked storage reads as empty and never throws', () => {
  const value = (text: string | null) =>
    createRoomStore(() => ({ getItem: () => text, setItem() {}, removeItem() {} }));
  for (const text of [null, '', 'null', '{', '[]', '7', '{"code":"K7QM"}', '{"code":1,"screenToken":"t"}']) {
    assert.equal(value(text).read(), null, String(text));
  }
  assert.deepEqual(value('{"code":"K7QM","screenToken":"t","x":1}').read(), { code: 'K7QM', screenToken: 't' });
  const blocked = () => {
    throw new Error('blocked');
  };
  for (const store of [createSeatStore(blocked), createRoomStore(blocked)]) {
    assert.equal(store.read('K7QM'), null);
    assert.doesNotThrow(() => store.clear('K7QM'));
  }
});

test('the browser code needs no secure context, writes no raw HTML and imports no server code', () => {
  for (const { file, text } of sources) {
    assert.doesNotMatch(text, /\bcrypto\b|navigator\.clipboard/, `${file} needs HTTPS`);
    assert.doesNotMatch(text, /dangerouslySetInnerHTML|innerHTML/, `${file} writes raw HTML`);
    assert.doesNotMatch(text, /STAFF_PIN|import\.meta\.env|process\.env/, `${file} could carry a setting`);
    assert.doesNotMatch(text, /from ['"][^'"]*(?:\/server\/|schemas|zod)/, `${file} imports server code`);
  }
});
