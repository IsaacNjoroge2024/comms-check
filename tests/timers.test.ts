import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { io, type Socket } from 'socket.io-client';
import { CONFIG } from '../src/server/engine.ts';
import * as loop from '../src/server/loop.ts';
import { startServer } from '../src/server/server.ts';
import { createFakeTime, type FakeTime } from './fake-time.ts';

const staffPin = 'test-pin-4821';
const pause = (ms = 250) => new Promise((resolve) => setTimeout(resolve, ms));

type Harness = Awaited<ReturnType<typeof setup>>;

async function setup(time: FakeTime, scheduler = time.scheduler) {
  const server = await startServer({ port: 0, staffPin, now: time.now, scheduler });
  const sockets: Socket[] = [];
  const open = async () => {
    const socket = io(`http://127.0.0.1:${server.port}`, { transports: ['websocket'], reconnection: false });
    sockets.push(socket);
    await new Promise<void>((resolve) => socket.once('connect', () => resolve()));
    return socket;
  };
  const stop = async () => {
    for (const socket of sockets) socket.disconnect();
    await server.close();
  };
  return { server, open, stop };
}

/** A screen plus `count` phones in a room. With `start`, the match is running. */
async function room({ server, open }: Harness, count: number, start = true) {
  const screen = await open();
  const created = await screen.emitWithAck('room:create', {});
  const auth = { code: created.code, screenToken: created.screenToken };
  const phones: { socket: Socket; token: string }[] = [];
  for (let i = 0; i < count; i++) {
    const socket = await open();
    phones.push({ socket, token: (await socket.emitWithAck('room:join', { code: created.code })).token });
  }
  if (start) assert.equal((await screen.emitWithAck('match:start', auth)).ok, true);
  await pause();
  const stored = server.rooms.get(created.code);
  assert.ok(stored);
  return { screen, auth, phones, room: stored };
}

const seatId = (stored: { seats: { id: string; token: string }[] }, token: string) =>
  stored.seats.find((s) => s.token === token)?.id ?? '';

test('a quiet room has no timer, and a running match has exactly one', async () => {
  const time = createFakeTime();
  const harness = await setup(time);
  try {
    const lobby = await room(harness, 2, false);
    assert.equal(time.pending, 0, 'a watched lobby has nothing due');
    await lobby.screen.emitWithAck('match:start', lobby.auth);
    await pause();
    assert.equal(time.pending, 1, 'the wave deadline');
    await room(harness, 2);
    assert.equal(time.pending, 2, 'one timer per running room');
  } finally {
    await harness.stop();
  }
});

test('waves expire and the match ends exactly on time, with nothing left running afterwards', async () => {
  const time = createFakeTime();
  const harness = await setup(time);
  try {
    const { room: stored } = await room(harness, 2);
    const match = stored.match;
    assert.ok(match);
    time.advance(CONFIG.waveMaxMs - 1);
    assert.equal(match.wave.id, 1);
    time.advance(1);
    assert.deepEqual([match.wave.id, match.shields], [2, 2]);
    time.advance(CONFIG.waveMaxMs * 2);
    assert.deepEqual([match.phase, match.shields], ['OVER', 0]);
    await pause();
    assert.equal(time.pending, 0);
  } finally {
    await harness.stop();
  }
});

test('a timer that fires a millisecond early waits for the rest instead of spinning', async () => {
  const time = createFakeTime();
  const harness = await setup(time, (run, ms) => time.scheduler(run, ms > 1 ? ms - 1 : ms));
  try {
    const { room: stored } = await room(harness, 2);
    const match = stored.match;
    assert.ok(match);
    time.advance(CONFIG.waveMaxMs);
    assert.equal(match.wave.id, 2);
  } finally {
    await harness.stop();
  }
});

test('a phone that stays away is handed off after 8 s, not before', async () => {
  const time = createFakeTime();
  const harness = await setup(time);
  try {
    const { phones, room: stored } = await room(harness, 3);
    const gone = phones[2];
    assert.ok(gone && stored.match);
    gone.socket.disconnect();
    await pause();
    time.advance(7_999);
    assert.ok(stored.match.players.includes(seatId(stored, gone.token)), 'still in the match');
    time.advance(1);
    assert.ok(!stored.match.players.includes(seatId(stored, gone.token)), 'handed off');
  } finally {
    await harness.stop();
  }
});

test('a lobby seat is freed 30 s after its phone left', async () => {
  const time = createFakeTime();
  const harness = await setup(time);
  try {
    const { phones, room: stored } = await room(harness, 2, false);
    phones[0]?.socket.disconnect();
    await pause();
    time.advance(29_999);
    assert.equal(stored.seats.length, 2);
    time.advance(1);
    assert.equal(stored.seats.length, 1);
    await pause();
    assert.equal(time.pending, 0);
  } finally {
    await harness.stop();
  }
});

test('a room nobody watches or uses is removed after 10 minutes, and its timer goes with it', async () => {
  const time = createFakeTime();
  const harness = await setup(time);
  try {
    const { screen, room: stored } = await room(harness, 0, false);
    screen.disconnect();
    await pause();
    assert.equal(time.pending, 1, 'the idle timer');
    time.advance(10 * 60_000 - 1);
    assert.ok(harness.server.rooms.has(stored.code));
    time.advance(1);
    assert.ok(!harness.server.rooms.has(stored.code));
    assert.equal(time.pending, 0);
  } finally {
    await harness.stop();
  }
});

test('a screen that comes back in time keeps the room, and the idle timer is cancelled', async () => {
  const time = createFakeTime();
  const harness = await setup(time);
  try {
    const { screen, auth, room: stored } = await room(harness, 0, false);
    screen.disconnect();
    await pause();
    time.advance(9 * 60_000);
    const back = await harness.open();
    assert.equal((await back.emitWithAck('room:watch', auth)).ok, true);
    await pause();
    assert.equal(time.pending, 0);
    time.advance(3 * 60 * 60_000);
    assert.ok(harness.server.rooms.has(stored.code));
  } finally {
    await harness.stop();
  }
});

test('a room that throws is removed with its timer, and the other rooms keep theirs', async (t: TestContext) => {
  const errors = t.mock.method(console, 'error', () => {});
  const time = createFakeTime();
  const harness = await setup(time);
  try {
    const one = await room(harness, 2);
    const two = await room(harness, 2);
    assert.equal(time.pending, 2);
    Object.assign(one.room.match ?? {}, { wave: null });
    time.advance(CONFIG.waveMaxMs);
    assert.ok(!harness.server.rooms.has(one.room.code), 'the broken room was removed');
    assert.equal(two.room.match?.wave.id, 2, 'the healthy room carried on');
    assert.equal(time.pending, 1, 'only the healthy room has a timer');
    assert.ok(errors.mock.callCount() >= 1);
  } finally {
    await harness.stop();
  }
});

test('resetting or clearing a room leaves no stale timer', async () => {
  const time = createFakeTime();
  const harness = await setup(time);
  try {
    const first = await room(harness, 2);
    assert.equal(time.pending, 1);
    assert.equal((await first.screen.emitWithAck('staff:reset', { pin: staffPin, code: first.room.code })).ok, true);
    await pause();
    assert.equal(time.pending, 0, 'after a reset');

    const second = await room(harness, 2);
    time.advance(CONFIG.matchMs);
    assert.equal(second.room.match?.phase, 'OVER');
    assert.equal((await second.screen.emitWithAck('room:next', second.auth)).ok, true);
    await pause();
    assert.equal(time.pending, 0, 'after the debrief');
  } finally {
    await harness.stop();
  }
});

test('closing the server clears every timer, and sockets leaving during the close arm none', async () => {
  const time = createFakeTime();
  const harness = await setup(time);
  let stopped = false;
  try {
    await room(harness, 2);
    await room(harness, 2);
    await room(harness, 2, false);
    assert.equal(time.pending, 2);
    await harness.stop();
    stopped = true;
    assert.equal(time.pending, 0);
  } finally {
    if (!stopped) await harness.stop();
  }
});

test('the server starts no interval timer', async (t: TestContext) => {
  const intervals = t.mock.method(globalThis, 'setInterval');
  const time = createFakeTime();
  const harness = await setup(time);
  try {
    const { phones } = await room(harness, 2);
    phones[0]?.socket.disconnect();
    await pause();
    assert.equal(intervals.mock.callCount(), 0);
  } finally {
    await harness.stop();
  }
});

test('the real scheduler runs a timer once and can cancel it', async () => {
  const log: string[] = [];
  const cancel = loop.realScheduler(() => log.push('cancelled'), 20);
  loop.realScheduler(() => log.push('ran'), 20);
  cancel();
  await pause(80);
  assert.deepEqual(log, ['ran']);
});
