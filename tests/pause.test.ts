import assert from 'node:assert/strict';
import { test } from 'node:test';
import { io, type Socket } from 'socket.io-client';
import {
  CONFIG,
  createMatch,
  deploy,
  pause,
  playerView,
  publicView,
  resume,
  tick,
  ZONES,
} from '../src/server/engine.ts';
import { startServer } from '../src/server/server.ts';
import type { PlayerState, ScreenState } from '../src/shared/protocol.ts';
import { createFakeTime } from './fake-time.ts';

const HOUR = 60 * 60_000;
const pin = 'test-pin-4821';

const clocks = (m: Parameters<typeof publicView>[0], now: number) => {
  const { matchMsLeft, waveMsLeft, lockMsLeft } = publicView(m, now);
  return { matchMsLeft, waveMsLeft, lockMsLeft };
};

test('after an hour of pause every remaining time is unchanged, and the match goes on as if it never stopped', () => {
  const paused = createMatch(['a', 'b', 'c'], 7, 0);
  const plain = createMatch(['a', 'b', 'c'], 7, 0);
  const { id: waveId, answer } = paused.wave;
  const by = paused.players.find((p) => paused.kits[p]?.includes(answer.counter)) ?? '';
  const zone = ZONES.find((z) => z !== answer.zone) ?? 'CAVE';
  for (const m of [paused, plain]) deploy(m, by, { waveId, counter: answer.counter, zone }, 9_000);

  const before = clocks(paused, 10_000);
  assert.deepEqual(before, { matchMsLeft: 65_000, waveMsLeft: 12_000, lockMsLeft: 1_000 });
  assert.equal(pause(paused, 10_000), true);
  assert.equal(tick(paused, 10_000 + HOUR), false);
  assert.deepEqual(clocks(paused, 10_000 + HOUR), before, 'frozen');
  resume(paused, HOUR);
  assert.deepEqual(clocks(paused, 10_000 + HOUR), before, 'unchanged');

  for (const [m, shift] of [
    [paused, HOUR],
    [plain, 0],
  ] as const) {
    deploy(m, by, { waveId, ...answer }, 11_500 + shift);
    tick(m, CONFIG.matchMs + shift);
  }
  assert.equal(paused.results[0]?.tookMs, 11_500);
  assert.deepEqual([paused.results, paused.score], [plain.results, plain.score]);
});

test('a paused match refuses a tap at no cost, and a match that is over cannot be paused', () => {
  const m = createMatch(['a', 'b'], 1, 0);
  pause(m, 1_000);
  const { reply, changed } = deploy(m, 'a', { waveId: 1, ...m.wave.answer }, 2_000);
  assert.deepEqual([reply, changed, m.shields], [{ ok: false, reason: 'PAUSED' }, false, 3]);
  pause(m, 3_000);
  assert.equal(m.pausedAt, 1_000, 'a second pause does not restart the first');
  assert.deepEqual([playerView(m, 'a', 0).paused, publicView(m, 0).paused], [true, true]);
  resume(m, 2_000);
  assert.equal(pause(m, 2_000 + CONFIG.matchMs), false, 'the time ran out before the pause');
  assert.deepEqual([m.phase, m.pausedAt], ['OVER', null]);
});

const settle = (ms = 60) => new Promise((resolve) => setTimeout(resolve, ms));

async function withServer(run: (harness: Awaited<ReturnType<typeof setup>>) => Promise<void>) {
  const harness = await setup();
  try {
    await run(harness);
  } finally {
    await harness.stop();
  }
}

async function setup() {
  const time = createFakeTime();
  const server = await startServer({ port: 0, staffPin: pin, now: time.now, scheduler: time.scheduler });
  const sockets: Socket[] = [];
  const open = async () => {
    const socket = io(`http://127.0.0.1:${server.port}`, { transports: ['websocket'], reconnection: false });
    sockets.push(socket);
    await new Promise<void>((resolve) => socket.once('connect', () => resolve()));
    const frames: PlayerState[] = [];
    const screens: ScreenState[] = [];
    socket.on('player', (frame) => frames.push(frame));
    socket.on('screen', (frame) => screens.push(frame));
    return { socket, frames, screens };
  };
  const staff = await open();
  const setPaused = (code: string, paused: boolean) => staff.socket.emitWithAck('staff:pause', { pin, code, paused });
  const team = async (count: number) => {
    const screen = await open();
    const { code, screenToken } = await screen.socket.emitWithAck('room:create', {});
    const phones = [];
    for (let i = 0; i < count; i += 1) {
      const phone = await open();
      const { token } = await phone.socket.emitWithAck('room:join', { code });
      phones.push({ ...phone, token });
    }
    const auth = { code, screenToken };
    assert.equal((await screen.socket.emitWithAck('match:start', auth)).ok, true);
    await settle();
    const room = server.rooms.get(code);
    assert.ok(room?.match);
    return { screen, phones, code, auth, room, match: room.match };
  };
  const stop = async () => {
    for (const socket of sockets) socket.disconnect();
    await server.close();
  };
  return { time, rooms: server.rooms, staff, open, team, setPaused, stop };
}

test('a paused room has no timer, every client is told, and resuming gives everyone the same times', () =>
  withServer(async ({ time, team, setPaused }) => {
    const { screen, phones, code, auth, match } = await team(2);
    time.advance(10_000);
    assert.deepEqual(await setPaused(code, true), { ok: true });
    await settle();
    assert.equal(time.pending, 0);
    const phone = phones[0];
    assert.ok(phone);
    assert.deepEqual([screen.screens.at(-1)?.match?.paused, phone.frames.at(-1)?.match?.paused], [true, true]);
    time.advance(HOUR);
    assert.deepEqual([match.wave.id, match.shields, match.phase], [1, 3, 'RUNNING']);

    const tap = { waveId: 1, ...match.wave.answer };
    assert.deepEqual(await phone.socket.emitWithAck('match:deploy', tap), { ok: false, reason: 'PAUSED' });
    assert.equal((await screen.socket.emitWithAck('match:start', auth)).reason, 'ALREADY_RUNNING');
    assert.equal((await screen.socket.emitWithAck('room:next', auth)).reason, 'ALREADY_RUNNING');

    assert.deepEqual(await setPaused(code, true), { ok: true }, 'pausing twice changes nothing');
    assert.deepEqual(await setPaused(code, false), { ok: true });
    assert.deepEqual(await setPaused(code, false), { ok: true }, 'resuming twice changes nothing');
    await settle();
    for (const seen of [screen.screens.at(-1)?.match, phone.frames.at(-1)?.match]) {
      assert.deepEqual([seen?.paused, seen?.matchMsLeft, seen?.waveMsLeft], [false, 65_000, 12_000]);
    }
    time.advance(11_999);
    assert.equal(match.wave.id, 1);
    time.advance(1);
    assert.equal(match.wave.id, 2, 'the wave ends 22 s into play, not into the hour');
  }));

test('a phone that is away before or during a pause keeps the rest of its 8 s', () =>
  withServer(async ({ time, team, setPaused }) => {
    const { phones, code, room, match } = await team(4);
    const [early, late] = phones;
    assert.ok(early && late);
    const seatOf = (token: string) => room.seats.find((s) => s.token === token)?.id ?? '';
    early.socket.disconnect();
    await settle();
    time.advance(5_000);
    await setPaused(code, true);
    time.advance(HOUR / 2);
    late.socket.disconnect();
    await settle();
    time.advance(HOUR / 2);
    assert.equal(match.players.length, 4, 'nobody is dropped during the pause');
    await setPaused(code, false);
    await settle();
    time.advance(2_999);
    assert.ok(match.players.includes(seatOf(early.token)));
    time.advance(1);
    assert.ok(!match.players.includes(seatOf(early.token)), '5 s before the pause and 3 s after it');
    time.advance(4_999);
    assert.ok(match.players.includes(seatOf(late.token)));
    time.advance(1);
    assert.ok(!match.players.includes(seatOf(late.token)), '8 s after the pause');
  }));

test('a phone that comes back during a pause sees the pause and keeps its seat', () =>
  withServer(async ({ time, team, setPaused, open }) => {
    const { phones, code, match } = await team(2);
    const phone = phones[0];
    assert.ok(phone);
    await setPaused(code, true);
    phone.socket.disconnect();
    await settle();
    time.advance(HOUR);
    const back = await open();
    assert.equal((await back.socket.emitWithAck('room:join', { code, token: phone.token })).ok, true);
    await settle();
    assert.equal(back.frames.at(-1)?.match?.paused, true);
    await setPaused(code, false);
    await settle();
    time.advance(9_000);
    assert.equal(match.players.length, 2);
  }));

test('in solo mode the bots stay silent during a pause, keep what they said and then finish on time', () =>
  withServer(async ({ time, rooms, open, setPaused }) => {
    const { socket, frames } = await open();
    const { code } = await socket.emitWithAck('match:solo', {});
    const room = rooms.get(code);
    assert.ok(room?.match && room.bots);
    await settle();
    const [first, second] = room.bots.posts;
    assert.ok(first && second && room.bots.posts.length === 2);
    second.at = first.at + 400;
    time.advance(first.at - time.now());
    await setPaused(code, true);
    await settle();
    time.advance(HOUR);
    await settle();
    assert.equal(frames.at(-1)?.chat?.length, 1);
    await setPaused(code, false);
    await settle();
    assert.equal(frames.at(-1)?.chat?.length, 1, 'what was said stays');
    time.advance(399);
    await settle();
    assert.equal(frames.at(-1)?.chat?.length, 1);
    time.advance(1);
    await settle();
    assert.equal(frames.at(-1)?.chat?.length, 2);
  }));

test('a reset ends a paused match, and a paused room that everyone left is removed after 10 minutes', () =>
  withServer(async ({ time, rooms, team, setPaused, staff }) => {
    const first = await team(2);
    await setPaused(first.code, true);
    assert.deepEqual(await staff.socket.emitWithAck('staff:reset', { pin, code: first.code }), { ok: true });
    assert.equal(first.room.match, null);
    assert.deepEqual(await setPaused(first.code, false), { ok: false, reason: 'NO_MATCH' });
    assert.equal((await first.screen.socket.emitWithAck('match:start', first.auth)).ok, true);
    assert.equal(rooms.get(first.code)?.match?.pausedAt, null, 'the next match is not paused');

    const second = await team(2);
    await setPaused(second.code, true);
    for (const { socket } of [second.screen, ...second.phones]) socket.disconnect();
    await settle();
    time.advance(10 * 60_000);
    assert.equal(rooms.has(second.code), false);
  }));
