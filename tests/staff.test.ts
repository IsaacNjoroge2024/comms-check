import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { io, type Socket } from 'socket.io-client';
import type { GameSocket } from '../src/client/room/link.ts';
import { createStaffRoom } from '../src/client/room/staff.ts';
import { startServer } from '../src/server/server.ts';
import type { StaffRoom } from '../src/shared/protocol.ts';

const pin = 'test-pin-4821';

async function setup(t: TestContext, options: { staffActions?: boolean } = {}) {
  let clock = 1_000;
  const server = await startServer({ port: 0, staffPin: pin, now: () => clock, ...options });
  const sockets: Socket[] = [];
  const connect = (from = '127.0.0.1') => {
    const socket = io(`http://127.0.0.1:${server.port}`, {
      transports: ['websocket'],
      forceNew: true,
      autoConnect: false,
      reconnection: false,
      localAddress: from,
    } as Parameters<typeof io>[1]);
    sockets.push(socket);
    return socket;
  };
  const open = async (from?: string) => {
    const socket = connect(from);
    socket.connect();
    await new Promise<void>((resolve) => socket.once('connect', () => resolve()));
    return socket;
  };
  t.after(async () => {
    for (const socket of sockets) socket.disconnect();
    await server.close();
  });
  const wait = (ms: number) => {
    clock += ms;
  };
  return { server, connect, open, wait };
}

const EVENTS = ['staff:rooms', 'staff:pause', 'staff:reset'];

test('the room list shows every room and no token, clue or answer', async (t) => {
  const { server, open } = await setup(t);
  const screen = await open();
  const phones = [await open(), await open()];
  const { code, screenToken } = await screen.emitWithAck('room:create', {});
  const staff = await open();
  const list = async (): Promise<StaffRoom[]> => (await staff.emitWithAck('staff:rooms', { pin })).rooms;
  const lobby = { code, solo: false, online: 0, seats: 0, state: 'LOBBY', waveId: null, matchMsLeft: null };
  assert.deepEqual(await list(), [lobby]);

  for (const phone of phones) await phone.emitWithAck('room:join', { code });
  await screen.emitWithAck('match:practice', { code, screenToken });
  assert.equal((await list())[0]?.state, 'PRACTICE');
  await screen.emitWithAck('match:start', { code, screenToken });
  const { code: soloCode } = await (await open()).emitWithAck('match:solo', {});
  const running = { ...lobby, online: 2, seats: 2, state: 'RUNNING', waveId: 1, matchMsLeft: 75_000 };
  assert.deepEqual(await list(), [running, { ...running, code: soloCode, solo: true, online: 1, seats: 1 }]);
  await staff.emitWithAck('staff:pause', { pin, code, paused: true });
  assert.equal((await list())[0]?.state, 'PAUSED');
  const match = server.rooms.get(code)?.match;
  assert.ok(match);
  match.phase = 'OVER';
  match.pausedAt = null;
  assert.equal((await list())[0]?.state, 'OVER');
});

test('without the PIN a real room and an invented one get the same answer', async (t) => {
  const { open, wait } = await setup(t);
  const socket = await open();
  const { code } = await socket.emitWithAck('room:create', {});
  for (const event of EVENTS) {
    for (const guess of [code, 'ZZZZ']) {
      const message = { pin: 'wrong-pin-000', code: guess, paused: true };
      assert.deepEqual(await socket.emitWithAck(event, message), { ok: false, reason: 'BAD_PIN' }, event);
      assert.deepEqual(await socket.emitWithAck(event, message), { ok: false, reason: 'TRY_LATER' }, event);
      wait(1_000);
    }
  }
});

test('someone guessing PINs cannot lock out staff on another device, or skip the wait by reconnecting', async (t) => {
  const { open } = await setup(t);
  const staff = await open('127.0.0.1');
  const guesser = await open('127.0.0.2');
  assert.equal((await guesser.emitWithAck('staff:rooms', { pin: 'wrong-pin-000' })).reason, 'BAD_PIN');
  guesser.disconnect();
  const again = await open('127.0.0.2');
  assert.equal((await again.emitWithAck('staff:rooms', { pin })).reason, 'TRY_LATER');
  assert.equal((await staff.emitWithAck('staff:rooms', { pin })).ok, true);
});

test('with staff actions off even the right PIN does nothing and learns nothing', async (t) => {
  const { server, open } = await setup(t, { staffActions: false });
  const socket = await open();
  const { code } = await socket.emitWithAck('match:solo', {});
  for (const event of EVENTS) {
    for (const guess of [code, 'ZZZZ']) {
      const reply = await socket.emitWithAck(event, { pin, code: guess, paused: true });
      assert.deepEqual(reply, { ok: false, reason: 'STAFF_OFF' }, event);
    }
  }
  const match = server.rooms.get(code)?.match;
  assert.deepEqual([match?.phase, match?.pausedAt], ['RUNNING', null]);
});

test('no log line ever holds a PIN, not even when a handler fails', async (t) => {
  const lines: unknown[][] = [];
  for (const level of ['log', 'info', 'warn', 'error', 'debug'] as const) {
    t.mock.method(console, level, (...args: unknown[]) => void lines.push(args));
  }
  const { server, open, wait } = await setup(t);
  const socket = await open();
  const { code } = await socket.emitWithAck('match:solo', {});
  await socket.emitWithAck('staff:rooms', { pin: 'wrong-pin-000' });
  wait(1_000);
  Object.assign(server.rooms.get(code)?.match ?? {}, { wave: null });
  const reply = await socket.emitWithAck('staff:rooms', { pin });
  assert.deepEqual(reply, { ok: false, reason: 'SERVER_ERROR' });
  assert.ok(lines.length > 0);
  const text = lines.flat().map((part) => (part instanceof Error ? part.stack : String(part)));
  assert.doesNotMatch(text.join('\n'), /test-pin-4821|wrong-pin-000/);
});

const settle = (ms = 80) => new Promise((resolve) => setTimeout(resolve, ms));

test('the console asks for the PIN, keeps the list fresh, comes back by itself and locks on a changed PIN', async (t) => {
  const { server, connect, open, wait } = await setup(t);
  const socket = connect() as GameSocket;
  const room = createStaffRoom(socket);
  t.after(room.start());
  await room.unlock('wrong-pin-000');
  assert.deepEqual(room.getSnapshot().view, { step: 'locked', checking: true, refusal: null }, 'waits to connect');
  await settle();
  assert.deepEqual(room.getSnapshot().view, { step: 'locked', checking: false, refusal: 'BAD_PIN' });
  await room.unlock(pin);
  assert.deepEqual(room.getSnapshot().view, { step: 'locked', checking: false, refusal: 'TRY_LATER' });
  wait(1_000);
  await room.unlock(pin);
  assert.deepEqual(room.getSnapshot().view, { step: 'open', rooms: [] });

  const { code } = await (await open()).emitWithAck('match:solo', {});
  assert.deepEqual(await room.pause(code, true), { ok: true });
  const state = () => {
    const { view } = room.getSnapshot();
    return view.step === 'open' ? view.rooms.map((each) => each.state) : view.step;
  };
  assert.deepEqual(state(), ['PAUSED'], 'an action refreshes the list at once');
  await room.pause(code, false);
  assert.deepEqual(state(), ['RUNNING']);
  assert.deepEqual(await room.pause('ZZZZ', true), { ok: false, reason: 'NOT_FOUND' });

  await (await open()).emitWithAck('staff:rooms', { pin: 'wrong-pin-000' });
  await room.reset(code);
  assert.deepEqual(state(), ['RUNNING'], 'a wrong PIN from the same address does not close the console');
  wait(1_000);

  socket.disconnect();
  assert.deepEqual(await room.reset(code), { ok: false, reason: 'OFFLINE' });
  assert.equal(room.getSnapshot().link, 'lost');
  socket.connect();
  await settle();
  assert.deepEqual([room.getSnapshot().link, state()], ['online', ['RUNNING']]);
  assert.equal(server.rooms.size, 1);
});

test('the console says when staff actions are off', async (t) => {
  const { connect } = await setup(t, { staffActions: false });
  const room = createStaffRoom(connect() as GameSocket);
  t.after(room.start());
  await settle();
  await room.unlock(pin);
  assert.deepEqual(room.getSnapshot().view, { step: 'refused', reason: 'STAFF_OFF' });
  room.retry();
  assert.deepEqual(room.getSnapshot().view, { step: 'locked', checking: false, refusal: null });
});
