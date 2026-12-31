import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { io, type Socket } from 'socket.io-client';
import { REASONS, type PlayerState } from '../src/shared/protocol.ts';
import type { Room } from '../src/server/rooms.ts';
import { startServer } from '../src/server/server.ts';
import { createFakeTime, type FakeTime } from './fake-time.ts';

const staffPin = 'test-pin-4821';
const pause = (ms = 250) => new Promise((resolve) => setTimeout(resolve, ms));

const once = <T = unknown>(s: Socket, event: string, ok: (v: T) => boolean = () => true) =>
  new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`timeout waiting for ${event}`)), 3000);
    const listen = (v: T) => {
      if (!ok(v)) return;
      clearTimeout(timer);
      s.off(event, listen);
      resolve(v);
    };
    s.on(event, listen);
  });

type Harness = Awaited<ReturnType<typeof setup>>;

async function setup(time?: FakeTime) {
  const server = await startServer({ port: 0, staffPin, now: time?.now, scheduler: time?.scheduler });
  const sockets: Socket[] = [];
  const open = async (options: object = {}) => {
    const s = io(`http://127.0.0.1:${server.port}`, { transports: ['websocket'], reconnection: false, ...options });
    sockets.push(s);
    await once(s, 'connect');
    return s;
  };
  const stop = async () => {
    for (const socket of sockets) socket.disconnect();
    await server.close();
  };
  return { server, open, stop };
}

const roomOf = ({ server }: Harness, code: string) => {
  const room = server.rooms.get(code);
  assert.ok(room);
  return room;
};

const matchOf = (harness: Harness, code: string) => {
  const { match } = roomOf(harness, code);
  assert.ok(match);
  return match;
};

/** A screen plus `count` phones that have joined, with the match started. */
async function startedRoom(open: Harness['open'], count: number) {
  const screen = await open();
  const room = await screen.emitWithAck('room:create', {});
  const auth = { code: room.code, screenToken: room.screenToken };
  const phones: { socket: Socket; token: string }[] = [];
  for (let i = 0; i < count; i++) {
    const socket = await open();
    phones.push({ socket, token: (await socket.emitWithAck('room:join', { code: room.code })).token });
  }
  assert.equal((await screen.emitWithAck('match:start', auth)).ok, true);
  return { screen, room, auth, phones };
}

/** Breaks one room's match so the code that touches it throws. */
const corrupt = (harness: Harness, code: string, field: 'wave' | 'kits') => {
  Object.assign(matchOf(harness, code), { [field]: null });
};

test('a player who comes back after hand-off is told they rejoin next wave, then gets a button', async () => {
  const time = createFakeTime();
  const harness = await setup(time);
  try {
    const { room, phones } = await startedRoom(harness.open, 3);
    const live = matchOf(harness, room.code);
    const seatOf = (token: string) => roomOf(harness, room.code).seats.find((s) => s.token === token)?.id ?? '';
    const [holders, returning] = [phones.slice(0, 2), phones[2]];
    assert.ok(returning);

    returning.socket.disconnect();
    await pause();
    time.advance(9_000);
    await pause();
    assert.ok(!live.players.includes(seatOf(returning.token)), 'the loop handed their seat off');

    const back = await harness.open();
    const view = once<PlayerState>(back, 'player', (v) => v.match !== null);
    assert.equal((await back.emitWithAck('room:join', { code: room.code, token: returning.token })).ok, true);
    const waiting = (await view).match;
    assert.deepEqual([waiting?.rejoining, waiting?.kit, waiting?.fragments], [true, [], []]);

    const { wave } = live;
    const holder = holders.find((p) => live.kits[seatOf(p.token)]?.includes(wave.answer.counter));
    assert.ok(holder);
    const next = once<PlayerState>(back, 'player', (v) => v.match?.waveId === 2);
    assert.deepEqual(await holder.socket.emitWithAck('match:deploy', { waveId: wave.id, ...wave.answer }), {
      ok: true,
      hit: true,
    });
    const restored = (await next).match;
    assert.equal(restored?.rejoining, false);
    assert.equal(restored?.kit.length, 1);
    assert.deepEqual(restored?.fragments, live.wave.fragments[seatOf(returning.token)]);
  } finally {
    await harness.stop();
  }
});

test('opening the same seat in a second tab tells the first tab it was replaced', async () => {
  const harness = await setup();
  try {
    const screen = await harness.open();
    const room = await screen.emitWithAck('room:create', {});
    const first = await harness.open();
    const { token } = await first.emitWithAck('room:join', { code: room.code });
    const second = await harness.open();
    const replaced = once(first, 'replaced');
    const closed = once(first, 'disconnect');
    assert.equal((await second.emitWithAck('room:join', { code: room.code, token })).ok, true);
    await replaced;
    await closed;
    await pause();
    const [seat] = roomOf(harness, room.code).seats;
    assert.equal(seat?.socketId, second.id);
    assert.equal(seat?.goneAt, null, 'the replaced tab did not count as a drop');
  } finally {
    await harness.stop();
  }
});

test('a silent phone is noticed within seconds, not the Socket.IO default of 45', async () => {
  const { server, stop } = await setup();
  try {
    const reply = await fetch(`http://127.0.0.1:${server.port}/socket.io/?EIO=4&transport=polling`);
    const text = await reply.text();
    const handshake = JSON.parse(text.slice(text.indexOf('{')));
    assert.ok(handshake.pingInterval > 0 && handshake.pingInterval <= 5_000, `pingInterval ${handshake.pingInterval}`);
    assert.ok(handshake.pingTimeout > 0 && handshake.pingTimeout <= 5_000, `pingTimeout ${handshake.pingTimeout}`);
  } finally {
    await stop();
  }
});

test('a room that throws in the loop is dropped and the other rooms keep running', async (t: TestContext) => {
  const errors = t.mock.method(console, 'error', () => {});
  const time = createFakeTime();
  const harness = await setup(time);
  try {
    const one = await startedRoom(harness.open, 2);
    const two = await startedRoom(harness.open, 2);
    corrupt(harness, one.room.code, 'wave');
    time.advance(80_000);
    await pause();
    assert.ok(!harness.server.rooms.has(one.room.code), 'the broken room was removed');
    assert.equal(matchOf(harness, two.room.code).phase, 'OVER', 'the healthy room still ticks');
    assert.ok(errors.mock.callCount() >= 1);
    assert.equal((await (await harness.open()).emitWithAck('room:create', {})).ok, true, 'the server still answers');
  } finally {
    await harness.stop();
  }
});

test('a screen leaves the channel of a removed room, so it only hears about its new room', async (t: TestContext) => {
  t.mock.method(console, 'error', () => {});
  const time = createFakeTime();
  const harness = await setup(time);
  try {
    const old = await startedRoom(harness.open, 2);
    corrupt(harness, old.room.code, 'kits');
    old.phones[0]?.socket.disconnect();
    await pause();
    time.advance(9_000);
    await pause();
    assert.ok(!harness.server.rooms.has(old.room.code), 'the broken room was removed');
    assert.equal((await old.screen.emitWithAck('room:create', {})).ok, true);

    const updates: unknown[] = [];
    old.screen.on('screen', (state) => updates.push(state));
    old.phones[1]?.socket.disconnect();
    await pause();
    assert.deepEqual(updates, [], 'nothing from the removed room reaches the recovered screen');
  } finally {
    await harness.stop();
  }
});

/** Starts a room, breaks it so the loop removes it, and leaves its second phone connected. */
async function evictedRoom(harness: Harness, time: FakeTime) {
  const old = await startedRoom(harness.open, 2);
  corrupt(harness, old.room.code, 'kits');
  old.phones[0]?.socket.disconnect();
  await pause();
  time.advance(9_000);
  await pause();
  assert.ok(!harness.server.rooms.has(old.room.code), 'the broken room was removed');
  return old;
}

const takeCode = (harness: Harness, code: string): Room => {
  const empty = { seats: [], match: null, practice: null, bots: null };
  const room: Room = { code, owner: 'test', screenToken: 'successor-token', ...empty, touchedAt: 0 };
  harness.server.rooms.set(code, room);
  return room;
};

test('a phone whose room was removed can join another room on the same connection', async (t: TestContext) => {
  t.mock.method(console, 'error', () => {});
  const time = createFakeTime();
  const harness = await setup(time);
  try {
    const old = await evictedRoom(harness, time);
    const next = await (await harness.open()).emitWithAck('room:create', {});
    const reply = await old.phones[1]?.socket.emitWithAck('room:join', { code: next.code });
    assert.equal(reply?.ok, true);
  } finally {
    await harness.stop();
  }
});

test('a phone of a removed room cannot deploy or publish into a room that reuses its code', async (t: TestContext) => {
  t.mock.method(console, 'error', () => {});
  const time = createFakeTime();
  const harness = await setup(time);
  try {
    const old = await evictedRoom(harness, time);
    const successor = takeCode(harness, old.room.code);
    const watcher = await harness.open();
    const auth = { code: successor.code, screenToken: successor.screenToken };
    assert.equal((await watcher.emitWithAck('room:watch', auth)).ok, true);
    await pause();

    const updates: unknown[] = [];
    watcher.on('screen', (state) => updates.push(state));
    const stale = old.phones[1]?.socket;
    const deploy = await stale?.emitWithAck('match:deploy', { waveId: 1, counter: 'FLARE', zone: 'BRIDGE' });
    assert.deepEqual(deploy, { ok: false, reason: 'NO_MATCH' });
    stale?.disconnect();
    await pause();
    assert.deepEqual(updates, [], 'nothing from the removed room reaches the successor screen');
  } finally {
    await harness.stop();
  }
});

test('a screen whose room was removed can create a room even if another room took its code', async (t: TestContext) => {
  t.mock.method(console, 'error', () => {});
  const time = createFakeTime();
  const harness = await setup(time);
  try {
    const old = await evictedRoom(harness, time);
    takeCode(harness, old.room.code);
    assert.equal((await old.screen.emitWithAck('room:create', {})).ok, true);
  } finally {
    await harness.stop();
  }
});

test('a publish that throws is logged and the server keeps running', async (t: TestContext) => {
  const errors = t.mock.method(console, 'error', () => {});
  const harness = await setup();
  try {
    const { room, auth } = await startedRoom(harness.open, 2);
    corrupt(harness, room.code, 'kits');
    const watcher = await harness.open();
    assert.equal((await watcher.emitWithAck('room:watch', auth)).ok, true);
    await pause();
    assert.ok(errors.mock.callCount() >= 1);
    assert.equal((await (await harness.open()).emitWithAck('room:create', {})).ok, true, 'the server still answers');
  } finally {
    await harness.stop();
  }
});

test('one bad message cannot crash the server', async (t: TestContext) => {
  t.mock.method(console, 'error', () => {});
  const harness = await setup();
  try {
    const events = [
      'room:create',
      'room:watch',
      'room:join',
      'match:start',
      'match:deploy',
      'room:next',
      'staff:reset',
    ];
    const payloads = [
      null,
      undefined,
      0,
      'text',
      [],
      {},
      { code: 5 },
      JSON.parse('{"code":"ABCD","__proto__":{"x":1}}'),
      'x'.repeat(2_000),
    ];
    for (const event of events) {
      const socket = await harness.open();
      for (const payload of payloads) {
        const reply = await socket.emitWithAck(event, payload);
        assert.equal(typeof reply?.ok, 'boolean', `${event} ${JSON.stringify(payload)?.slice(0, 20)}`);
        if (!reply.ok) assert.ok((REASONS as readonly string[]).includes(reply.reason));
      }
      socket.emit(event);
      socket.emit(event, { code: 'ABCD' }, 'not a function');
    }

    const huge = await harness.open();
    const closed = once(huge, 'disconnect');
    huge.emit('room:join', { code: 'x'.repeat(20_000) }, () => {});
    await closed;

    const { room, phones } = await startedRoom(harness.open, 2);
    corrupt(harness, room.code, 'kits');
    const reply = await phones[0]?.socket.emitWithAck('match:deploy', { waveId: 1, counter: 'WALL', zone: 'CAVE' });
    assert.deepEqual(reply, { ok: false, reason: 'SERVER_ERROR' });
    assert.equal((await (await harness.open()).emitWithAck('room:create', {})).ok, true, 'the server still answers');
  } finally {
    await harness.stop();
  }
});

test('a screen whose room has gone is told NOT_FOUND and can create a new one on the same connection', async () => {
  const harness = await setup();
  try {
    const screen = await harness.open();
    const room = await screen.emitWithAck('room:create', {});
    const auth = { code: room.code, screenToken: room.screenToken };
    assert.equal((await screen.emitWithAck('room:create', {})).reason, 'ALREADY_CREATED');
    const wrongToken = { code: room.code, screenToken: 'wrong' };
    assert.deepEqual(await screen.emitWithAck('room:watch', wrongToken), { ok: false, reason: 'NOT_FOUND' });
    assert.equal((await screen.emitWithAck('room:create', {})).reason, 'ALREADY_CREATED', 'the room is still alive');
    harness.server.rooms.delete(room.code);
    for (const event of ['room:watch', 'match:start', 'room:next']) {
      assert.deepEqual(await screen.emitWithAck(event, auth), { ok: false, reason: 'NOT_FOUND' }, event);
    }
    const fresh = await screen.emitWithAck('room:create', {});
    assert.equal(fresh.ok, true);
    assert.notEqual(fresh.screenToken, room.screenToken);
    assert.deepEqual(await screen.emitWithAck('room:watch', { code: fresh.code, screenToken: fresh.screenToken }), {
      ok: true,
      publicUrl: null,
    });
  } finally {
    await harness.stop();
  }
});

test('after a server restart the screen reconnects, is told NOT_FOUND, and creates a new room', async () => {
  const first = await setup();
  let restarted: Awaited<ReturnType<typeof startServer>> | undefined;
  try {
    const screen = await first.open({ reconnection: true, reconnectionDelay: 50, reconnectionDelayMax: 100 });
    const room = await screen.emitWithAck('room:create', {});
    const lost = once(screen, 'disconnect');
    await first.server.close();
    await lost;

    const back = once(screen, 'connect');
    restarted = await startServer({ port: first.server.port, staffPin });
    await back;
    const reply = await screen.emitWithAck('room:watch', { code: room.code, screenToken: room.screenToken });
    assert.deepEqual(reply, { ok: false, reason: 'NOT_FOUND' });
    assert.equal((await screen.emitWithAck('room:create', {})).ok, true);
  } finally {
    await first.stop();
    await restarted?.close();
  }
});
