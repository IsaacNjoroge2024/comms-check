import assert from 'node:assert/strict';
import { test } from 'node:test';
import { io, type Socket } from 'socket.io-client';
import { createPractice, passOn, playerPractice, publicPractice, tryPractice } from '../src/server/engine.ts';
import type { Room } from '../src/server/rooms.ts';
import { startServer } from '../src/server/server.ts';
import { COUNTERS, type Counter, ZONES } from '../src/shared/game.ts';
import { createFakeTime } from './fake-time.ts';

const names = (n: number) => Array.from({ length: n }, (_, i) => `p${i + 1}`);
type Practice = ReturnType<typeof createPractice>;
const owner = (p: Practice, counter: Counter) => p.players.find((id) => p.kits[id]?.includes(counter)) ?? '';
const kinds = (p: Practice) =>
  Object.values(p.wave.fragments)
    .flat()
    .map(({ kind }) => kind);

test('practice is one plain wave, solvable by the team, for every team size', () => {
  for (let seed = 0; seed < 2_000; seed += 1) {
    const p = createPractice('p', names(2 + (seed % 4)), seed);
    assert.ok(!kinds(p).includes('FILTER') && p.wave.jammed === null && p.wave.decoyZone === null);
    for (const counter of COUNTERS) assert.ok(owner(p, counter), `${counter} has an owner`);
    const { answer } = p.wave;
    assert.deepEqual(tryPractice(p, owner(p, answer.counter), answer), { ok: true, hit: true });
    assert.equal(p.solvedBy, owner(p, answer.counter));
  }
});

test('practice holds no score, shields, clock or results that could reach a match', () => {
  const p = createPractice('p', names(3), 7);
  assert.deepEqual(Object.keys(p).sort(), ['callsigns', 'id', 'kits', 'lastMiss', 'players', 'solvedBy', 'wave']);
});

test('a wrong try says which part was wrong and costs nothing, however often', () => {
  const p = createPractice('p', names(2), 3);
  const { zone, counter } = p.wave.answer;
  const badZone = ZONES.find((z) => z !== zone) ?? zone;
  const badCounter = COUNTERS.find((c) => c !== counter) ?? counter;
  const wave = structuredClone(p.wave);
  const tries = [
    [counter, badZone, 'WRONG_ZONE'],
    [badCounter, zone, 'WRONG_COUNTER'],
    [badCounter, badZone, 'BOTH_WRONG'],
  ] as const;
  for (const [c, z, kind] of [...tries, ...tries]) {
    const by = owner(p, c);
    assert.deepEqual(tryPractice(p, by, { counter: c, zone: z }), { ok: true, hit: false });
    assert.deepEqual(p.lastMiss, { by, kind });
  }
  assert.deepEqual(p.wave, wave, 'the same wave stays open');
  assert.equal(tryPractice(p, owner(p, counter), p.wave.answer).ok, true);
});

test('a try with a button the player does not hold, or after the solve, is refused and changes nothing', () => {
  const p = createPractice('p', names(4), 11);
  const { answer } = p.wave;
  const other = p.players.find((id) => id !== owner(p, answer.counter)) ?? '';
  assert.deepEqual(tryPractice(p, other, answer), { ok: false, reason: 'NOT_YOUR_COUNTER' });
  assert.deepEqual(tryPractice(p, 'nobody', answer), { ok: false, reason: 'NOT_YOUR_COUNTER' });
  assert.deepEqual([p.lastMiss, p.solvedBy], [null, null]);
  tryPractice(p, owner(p, answer.counter), answer);
  assert.deepEqual(tryPractice(p, owner(p, answer.counter), answer), { ok: false, reason: 'STALE_WAVE' });
});

test('practice views hold no answer or seed, and only your own clues', () => {
  const p = createPractice('p', names(4), 42);
  assert.deepEqual(Object.keys(publicPractice(p)).sort(), ['callsigns', 'id', 'lastMiss', 'solvedBy']);
  for (const id of p.players) {
    const view = playerPractice(p, id);
    assert.deepEqual(view, { ...publicPractice(p), kit: p.kits[id], fragments: p.wave.fragments[id] });
  }
  assert.equal(playerPractice(p, 'late'), null);
});

test('when players leave practice it stays solvable, until one is left', () => {
  for (let seed = 0; seed < 1_000; seed += 1) {
    const p = createPractice('p', names(3 + (seed % 3)), seed);
    const clues = kinds(p).sort();
    while (p.players.length > 2) {
      assert.equal(passOn(p, p.players[seed % p.players.length] ?? ''), true);
      assert.deepEqual(kinds(p).sort(), clues);
      for (const counter of COUNTERS) assert.ok(owner(p, counter));
    }
    assert.equal(passOn(p, p.players[0] ?? ''), false);
  }
});

const pause = (ms = 250) => new Promise((resolve) => setTimeout(resolve, ms));

async function practising(count: number, run: (table: Awaited<ReturnType<typeof setup>>) => Promise<void>) {
  const table = await setup(count);
  try {
    await run(table);
  } finally {
    await table.stop();
  }
}

async function setup(count: number) {
  const time = createFakeTime();
  const pin = 'test-pin-4821';
  const server = await startServer({ port: 0, staffPin: pin, now: time.now, scheduler: time.scheduler });
  const sockets: Socket[] = [];
  const open = async () => {
    const socket = io(`http://127.0.0.1:${server.port}`, { transports: ['websocket'], reconnection: false });
    sockets.push(socket);
    await new Promise<void>((resolve) => socket.once('connect', () => resolve()));
    return socket;
  };
  const screen = await open();
  const { code, screenToken } = await screen.emitWithAck('room:create', {});
  const auth = { code, screenToken };
  const room = server.rooms.get(code);
  assert.ok(room);
  assert.deepEqual(await screen.emitWithAck('match:practice', auth), { ok: false, reason: 'NEED_TWO_PLAYERS' });
  const phones: { socket: Socket; token: string; id: string; seen: () => string }[] = [];
  const join = async (token?: string) => {
    const socket = await open();
    const frames: unknown[] = [];
    socket.on('player', (frame) => frames.push(frame));
    const reply = await socket.emitWithAck('room:join', { code, token });
    const id = room.seats.find((s) => s.token === reply.token)?.id ?? '';
    return { socket, token: reply.token as string, id, seen: () => JSON.stringify(frames.at(-1)) };
  };
  for (let i = 0; i < count; i += 1) phones.push(await join());
  const start = () => screen.emitWithAck('match:start', auth);
  const practise = () => screen.emitWithAck('match:practice', auth);
  assert.deepEqual(await practise(), { ok: true });
  assert.ok(room.practice);
  const stop = async () => {
    for (const socket of sockets) socket.disconnect();
    await server.close();
  };
  return { time, pin, room, live: room.practice, screen, auth, phones, join, start, practise, stop };
}

const practiceOf = ({ practice }: Room) => {
  assert.ok(practice);
  return practice;
};

test('practice never ends by itself: no timer, no shield, no result, for an hour', () =>
  practising(2, async ({ time, room, live, practise }) => {
    await pause();
    assert.equal(time.pending, 0);
    time.advance(60 * 60_000);
    assert.equal(room.practice, live);
    assert.equal(room.match, null);
    assert.deepEqual(await practise(), { ok: false, reason: 'ALREADY_RUNNING' });
  }));

test('Start works at any point of practice and gives a whole new match', () =>
  practising(2, async ({ time, room, live, phones, start, practise }) => {
    const [a] = phones;
    assert.ok(a);
    const tap = { practiceId: live.id, counter: live.kits[a.id]?.[0], zone: 'CAVE' };
    await a.socket.emitWithAck('practice:deploy', tap);
    time.advance(500_000);
    assert.deepEqual(await start(), { ok: true });
    assert.equal(room.practice, null);
    const { match } = room;
    assert.ok(match);
    assert.notEqual(match.wave, live.wave);
    assert.deepEqual(
      [match.shields, match.score, match.results, match.misses, match.wave.id, match.endsAt - time.now()],
      [3, 0, [], [], 1, 75_000],
    );
    assert.deepEqual(await a.socket.emitWithAck('practice:deploy', tap), { ok: false, reason: 'NO_MATCH' });
    assert.deepEqual(await a.socket.emitWithAck('practice:skip', { practiceId: live.id }), { ok: true });
    assert.equal(room.match, match, 'a late Skip leaves the match alone');
    assert.equal(match.shields, 3);
    assert.deepEqual(await practise(), { ok: false, reason: 'ALREADY_RUNNING' });
  }));

test('a Skip or a tap meant for an earlier practice leaves the next one alone', () =>
  practising(2, async ({ room, live, phones: [a, b], practise }) => {
    assert.ok(a && b);
    assert.deepEqual(await b.socket.emitWithAck('practice:skip', { practiceId: live.id }), { ok: true });
    assert.deepEqual(await practise(), { ok: true });
    const next = practiceOf(room);
    assert.notEqual(next.id, live.id);

    assert.deepEqual(await a.socket.emitWithAck('practice:skip', { practiceId: live.id }), { ok: true });
    assert.equal(room.practice, next);
    const tap = { practiceId: live.id, counter: next.kits[a.id]?.[0], zone: 'CAVE' };
    assert.deepEqual(await a.socket.emitWithAck('practice:deploy', tap), { ok: false, reason: 'STALE_WAVE' });
    assert.deepEqual([next.lastMiss, next.solvedBy], [null, null]);
  }));

test('match:deploy does nothing in practice', () =>
  practising(2, async ({ live, phones: [a] }) => {
    const reply = await a?.socket.emitWithAck('match:deploy', { waveId: 1, ...live.wave.answer });
    assert.deepEqual(reply, { ok: false, reason: 'NO_MATCH' });
    assert.equal(live.solvedBy, null);
  }));

test('a dropped player blocks neither Start nor Skip, before or after 8 s', () =>
  practising(3, async ({ room, live, phones: [a, b, c], start, practise }) => {
    assert.ok(a && b && c);
    c.socket.disconnect();
    await pause();
    assert.deepEqual(await a.socket.emitWithAck('practice:skip', { practiceId: live.id }), { ok: true });
    assert.equal(room.practice, null);

    assert.deepEqual(await practise(), { ok: true });
    assert.equal(practiceOf(room).players.length, 2, 'only connected players practise');
    assert.notEqual(practiceOf(room), live);
    assert.deepEqual(await start(), { ok: true });
    assert.deepEqual(room.match?.players, [a.id, b.id]);
  }));

test('a player gone for 8 s passes on their clues; with one left, practice ends in the lobby', () =>
  practising(3, async ({ time, room, live, phones: [a, b, c], join }) => {
    assert.ok(a && b && c);
    c.socket.disconnect();
    await pause();
    time.advance(7_999);
    assert.equal(live.players.length, 3);
    time.advance(1);
    assert.deepEqual(live.players, [a.id, b.id]);
    const back = await join(c.token);
    await pause();
    assert.equal(back.id, c.id);
    assert.match(back.seen(), /"practice":null/, 'they wait in the lobby for the match');
    b.socket.disconnect();
    await pause();
    time.advance(8_000);
    assert.equal(room.practice, null);
    assert.equal(room.seats.length, 3, 'the lobby keeps the seat for 30 s');
  }));

test('a phone that comes back within 8 s is still in practice, and a late one can join for the match', () =>
  practising(2, async ({ time, room, live, phones: [a, b], join, start }) => {
    assert.ok(a && b);
    b.socket.disconnect();
    await pause();
    time.advance(5_000);
    const back = await join(b.token);
    const late = await join();
    time.advance(20_000);
    await pause();
    assert.deepEqual(live.players, [a.id, b.id]);
    assert.match(back.seen(), /"fragments"/);
    assert.match(late.seen(), /"practice":null/);
    assert.deepEqual(await start(), { ok: true });
    assert.equal(room.match?.players.length, 3);
  }));

test('Next team and a staff reset both clear practice', () =>
  practising(2, async ({ pin, room, screen, auth, practise }) => {
    assert.deepEqual(await screen.emitWithAck('staff:reset', { pin, code: auth.code }), { ok: true });
    assert.equal(room.practice, null);
    assert.deepEqual(await practise(), { ok: true });
    assert.deepEqual(await screen.emitWithAck('room:next', auth), { ok: true });
    assert.equal(room.practice, null);
  }));

test('no practice message carries the answer, the seed or a teammate clue', () =>
  practising(2, async ({ live, screen, auth, phones }) => {
    const frames: unknown[] = [];
    screen.on('screen', (frame) => frames.push(frame));
    await screen.emitWithAck('room:watch', auth);
    await pause();
    assert.ok(frames.length > 0);
    assert.doesNotMatch(JSON.stringify(frames), /answer|rngState|fragments|kit|decoy/);
    for (const phone of phones) {
      assert.doesNotMatch(phone.seen(), /answer|rngState|decoy|"kits"/);
      assert.deepEqual(JSON.parse(phone.seen()).practice.fragments, live.wave.fragments[phone.id]);
    }
  }));
