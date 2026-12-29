import assert from 'node:assert/strict';
import { test } from 'node:test';
import { io, type Socket } from 'socket.io-client';
import { PROTOCOL_MISMATCH, PROTOCOL_VERSION } from '../src/shared/protocol.ts';
import { startServer } from '../src/server/server.ts';

const staffPin = 'test-pin-4821';

const connect = (port: number, auth?: Record<string, unknown>) =>
  io(`http://127.0.0.1:${port}`, { transports: ['websocket'], reconnection: false, auth });

const open = async (port: number) => {
  const socket = connect(port);
  await new Promise<void>((resolve) => socket.once('connect', () => resolve()));
  return socket;
};

test('a room code in lower case works on every handler', async () => {
  const server = await startServer({ port: 0, staffPin });
  const sockets: Socket[] = [];
  try {
    const screen = await open(server.port);
    const a = await open(server.port);
    const b = await open(server.port);
    sockets.push(screen, a, b);
    const { code, screenToken } = await screen.emitWithAck('room:create', {});
    const lower = code.toLowerCase();
    const auth = { code: lower, screenToken };

    assert.equal((await a.emitWithAck('room:join', { code: lower })).ok, true);
    assert.equal((await b.emitWithAck('room:join', { code: lower })).ok, true);
    assert.equal((await screen.emitWithAck('room:watch', auth)).ok, true);
    assert.equal((await screen.emitWithAck('match:start', auth)).ok, true);
    assert.equal((await screen.emitWithAck('room:next', auth)).reason, 'ALREADY_RUNNING');
    assert.equal((await screen.emitWithAck('staff:reset', { pin: staffPin, code: lower })).ok, true);
    assert.equal(server.rooms.get(code)?.match, null);
    assert.equal((await screen.emitWithAck('room:next', auth)).ok, true);
  } finally {
    for (const socket of sockets) socket.disconnect();
    await server.close();
  }
});

test('a token the room no longer knows gets SEAT_GONE and no seat, and the same phone can then ask for one', async () => {
  const server = await startServer({ port: 0, staffPin });
  const sockets: Socket[] = [];
  try {
    const screen = await open(server.port);
    const phone = await open(server.port);
    sockets.push(screen, phone);
    const { code } = await screen.emitWithAck('room:create', {});
    const refused = await phone.emitWithAck('room:join', { code, token: 'from-the-last-team' });
    assert.deepEqual(refused, { ok: false, reason: 'SEAT_GONE' });
    assert.equal(server.rooms.get(code)?.seats.length, 0);
    assert.equal((await phone.emitWithAck('room:join', { code })).ok, true);
    assert.equal(server.rooms.get(code)?.seats.length, 1);
  } finally {
    for (const socket of sockets) socket.disconnect();
    await server.close();
  }
});

test('every event answers a malformed message with BAD_MESSAGE', async () => {
  const server = await startServer({ port: 0, staffPin });
  const socket = await open(server.port);
  try {
    const events = [
      'room:create', 'room:watch', 'room:join', 'match:practice', 'practice:deploy', 'practice:skip',
      'match:start', 'match:solo', 'match:deploy', 'room:next', 'staff:rooms', 'staff:pause', 'staff:reset',
    ];
    for (const event of events) {
      const reply = await socket.emitWithAck(event, 'not an object');
      assert.deepEqual(reply, { ok: false, reason: 'BAD_MESSAGE' }, event);
    }
  } finally {
    socket.disconnect();
    await server.close();
  }
});

test('a page with an old protocol version is refused so it can ask for a refresh', async () => {
  const server = await startServer({ port: 0, staffPin });
  const attempt = (auth?: Record<string, unknown>) =>
    new Promise<string>((resolve) => {
      const socket = connect(server.port, auth);
      socket.on('connect', () => { socket.disconnect(); resolve('connected'); });
      socket.on('connect_error', (error) => { socket.disconnect(); resolve(error.message); });
    });
  try {
    assert.equal(await attempt({ version: PROTOCOL_VERSION }), 'connected');
    assert.equal(await attempt(), 'connected');
    assert.equal(await attempt({ version: PROTOCOL_VERSION + 1 }), PROTOCOL_MISMATCH);
    assert.equal(await attempt({ version: String(PROTOCOL_VERSION) }), PROTOCOL_MISMATCH);
  } finally {
    await server.close();
  }
});

test('the server refuses to start with a PIN the staff handler could not accept', async () => {
  await assert.rejects(startServer({ port: 0, staffPin: 'x'.repeat(9) }), /10 to 64 characters/);
  await assert.rejects(startServer({ port: 0, staffPin: 'x'.repeat(65) }), /10 to 64 characters/);
});
