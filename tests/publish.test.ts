import assert from 'node:assert/strict';
import { test } from 'node:test';
import { io, type Socket } from 'socket.io-client';
import { COUNTERS, ZONES, playerView, publicView } from '../src/server/engine.ts';
import { startServer } from '../src/server/server.ts';

const staffPin = 'test-pin-4821';
const pause = (ms = 250) => new Promise((resolve) => setTimeout(resolve, ms));

type Harness = Awaited<ReturnType<typeof setup>>;

async function setup(options: { now?: () => number } = {}) {
  const server = await startServer({ port: 0, staffPin, ...options });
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

function listen(socket: Socket) {
  const frames: unknown[] = [];
  socket.on('screen', (frame) => frames.push(frame));
  socket.on('player', (frame) => frames.push(frame));
  return frames;
}

async function startedRoom({ server, open }: Harness, count: number) {
  const screen = await open();
  const room = await screen.emitWithAck('room:create', {});
  const phones: { socket: Socket; token: string; id: string }[] = [];
  for (let i = 0; i < count; i++) {
    const socket = await open();
    const { token } = await socket.emitWithAck('room:join', { code: room.code });
    const seat = server.rooms.get(room.code)?.seats.find((s) => s.token === token);
    assert.ok(seat);
    phones.push({ socket, token, id: seat.id });
  }
  const auth = { code: room.code, screenToken: room.screenToken };
  assert.equal((await screen.emitWithAck('match:start', auth)).ok, true);
  await pause();
  const match = server.rooms.get(room.code)?.match;
  assert.ok(match);
  return { screen, room, auth, phones, match };
}

test('a refused tap that changes nothing sends no broadcast', async () => {
  const harness = await setup();
  try {
    const { screen, phones, match } = await startedRoom(harness, 2);
    const [a, b] = phones;
    assert.ok(a && b);
    const frames = [screen, a.socket, b.socket].map(listen);
    const notMine = COUNTERS.find((c) => !match.kits[a.id]?.includes(c));
    assert.ok(notMine);
    for (let i = 0; i < 5; i++) {
      const stale: unknown = await a.socket.emitWithAck('match:deploy', { waveId: 99, counter: 'WALL', zone: 'TOWER' });
      assert.deepEqual(stale, { ok: false, reason: 'STALE_WAVE' });
      const refused: unknown = await a.socket.emitWithAck('match:deploy', {
        waveId: 1,
        counter: notMine,
        zone: 'TOWER',
      });
      assert.deepEqual(refused, { ok: false, reason: 'NOT_YOUR_COUNTER' });
    }
    await pause();
    assert.deepEqual(
      frames.map((f) => f.length),
      [0, 0, 0],
      'ten refused taps, no broadcast',
    );
  } finally {
    await harness.stop();
  }
});

test('a tap that changes the match is broadcast once to everyone', async () => {
  const harness = await setup();
  try {
    const { screen, phones, match } = await startedRoom(harness, 2);
    const holder = phones.find((p) => match.kits[p.id]?.includes(match.wave.answer.counter));
    assert.ok(holder);
    const frames = [screen, ...phones.map((p) => p.socket)].map(listen);
    const zone = ZONES.find((z) => z !== match.wave.answer.zone);
    assert.ok(zone);
    const reply = await holder.socket.emitWithAck('match:deploy', {
      waveId: 1,
      counter: match.wave.answer.counter,
      zone,
    });
    assert.deepEqual(reply, { ok: true, hit: false });
    await pause();
    assert.deepEqual(
      frames.map((f) => f.length),
      [1, 1, 1],
    );
  } finally {
    await harness.stop();
  }
});

test('a refused tap that made the clock move the match on is still broadcast', async () => {
  let clock = 1_000;
  const harness = await setup({ now: () => clock });
  try {
    const { screen, phones, room } = await startedRoom(harness, 2);
    const [a] = phones;
    assert.ok(a);
    const frames = [screen, ...phones.map((p) => p.socket)].map(listen);
    clock += 22_001;
    const reply = await a.socket.emitWithAck('match:deploy', { waveId: 1, counter: 'WALL', zone: 'TOWER' });
    assert.deepEqual(reply, { ok: false, reason: 'STALE_WAVE' });
    await pause();
    assert.equal(harness.server.rooms.get(room.code)?.match?.wave.id, 2, 'the wave expired');
    assert.deepEqual(
      frames.map((f) => f.length),
      [1, 1, 1],
    );
  } finally {
    await harness.stop();
  }
});

test('when the screen clears the room for the next team it gets one update, not one per phone', async () => {
  const harness = await setup();
  try {
    const screen = await harness.open();
    const room = await screen.emitWithAck('room:create', {});
    for (let i = 0; i < 3; i++) await (await harness.open()).emitWithAck('room:join', { code: room.code });
    await pause();
    const frames = listen(screen);
    const cleared = await screen.emitWithAck('room:next', { code: room.code, screenToken: room.screenToken });
    assert.equal(cleared.ok, true);
    await pause();
    assert.equal(frames.length, 1);
  } finally {
    await harness.stop();
  }
});

test('a second tab taking over a seat never shows the seat as offline', async () => {
  const harness = await setup();
  try {
    const screen = await harness.open();
    const room = await screen.emitWithAck('room:create', {});
    const first = await harness.open();
    const { token } = await first.emitWithAck('room:join', { code: room.code });
    await pause();
    const frames = listen(screen);
    const second = await harness.open();
    assert.equal((await second.emitWithAck('room:join', { code: room.code, token })).ok, true);
    await pause();
    assert.equal(frames.length, 1);
    assert.deepEqual(
      (frames[0] as { lobby: { online: boolean }[] }).lobby.map((s) => s.online),
      [true],
    );
  } finally {
    await harness.stop();
  }
});

test("whatever the mix of taps, joins and drops, every client ends with the server's current state", async () => {
  const now = () => 5_000;
  const harness = await setup({ now });
  try {
    const { screen, room, phones, match } = await startedRoom(harness, 3);
    const [a, b, c] = phones;
    assert.ok(a && b && c);
    const last = new Map<Socket, unknown>();
    const track = (socket: Socket, event: 'screen' | 'player') => socket.on(event, (frame) => last.set(socket, frame));
    track(screen, 'screen');
    for (const phone of phones) track(phone.socket, 'player');

    const holder = phones.find((p) => match.kits[p.id]?.includes(match.wave.answer.counter));
    const wrong = ZONES.find((z) => z !== match.wave.answer.zone);
    assert.ok(holder && wrong);
    const tap = { waveId: 1, counter: match.wave.answer.counter, zone: wrong };
    await Promise.all([
      holder.socket.emitWithAck('match:deploy', tap),
      holder.socket.emitWithAck('match:deploy', tap),
      a.socket.emitWithAck('match:deploy', { waveId: 99, counter: 'WALL', zone: 'TOWER' }),
      b.socket.emitWithAck('match:deploy', tap),
    ]);
    c.socket.disconnect();
    const back = await harness.open();
    track(back, 'player');
    await back.emitWithAck('room:join', { code: room.code, token: c.token });
    await pause();

    const stored = harness.server.rooms.get(room.code);
    assert.ok(stored?.match);
    const current = stored.match;
    const lobby = stored.seats.map((s) => ({ id: s.id, name: s.name, online: s.socketId !== null }));
    const wire = (value: unknown) => JSON.parse(JSON.stringify(value));
    const crowd = { lobby, match: publicView(current, now()), practice: null, board: null, best: null };
    assert.deepEqual(last.get(screen), wire(crowd));
    for (const [socket, id] of [
      [a.socket, a.id],
      [b.socket, b.id],
      [back, c.id],
    ] as const) {
      const name: string | undefined = stored.seats.find((s) => s.id === id)?.name;
      const match = playerView(current, id, now());
      const expected: unknown = { lobby, seat: { id, name }, match, practice: null, chat: null, board: null };
      assert.deepEqual(last.get(socket), wire(expected), name);
    }
  } finally {
    await harness.stop();
  }
});
