import { test } from 'node:test';
import assert from 'node:assert/strict';
import { io, type Socket } from 'socket.io-client';
import { startServer } from '../src/server/server.ts';
import { createFakeTime } from './fake-time.ts';

const once = <T = any>(s: Socket, event: string, ok: (v: T) => boolean = () => true) =>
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

test('join, private views, staff PIN, bad input, reconnect', async () => {
  const server = await startServer({ port: 0, staffPin: 'test-pin-4821' });
  const open = async () => {
    const s = io(`http://127.0.0.1:${server.port}`, { transports: ['websocket'], reconnection: false });
    await once(s, 'connect');
    return s;
  };
  const sockets: Socket[] = [];
  try {
    const screen = await open();
    sockets.push(screen);
    const room = await screen.emitWithAck('room:create', {});
    assert.equal(room.ok, true);

    const a = await open();
    const b = await open();
    sockets.push(a, b);
    const joinA = await a.emitWithAck('room:join', { code: room.code });
    await b.emitWithAck('room:join', { code: room.code });

    assert.equal((await a.emitWithAck('staff:reset', { pin: 'wrong-pin-000', code: room.code })).reason, 'BAD_PIN');
    assert.equal((await a.emitWithAck('match:start', { code: room.code, screenToken: 'guess' })).reason, 'NOT_FOUND');
    assert.equal((await screen.emitWithAck('room:create', {})).reason, 'ALREADY_CREATED');
    assert.equal((await a.emitWithAck('match:deploy', { waveId: 1, counter: 'LASER', zone: 'TOWER' })).reason, 'BAD_MESSAGE');

    const viewA = once<any>(a, 'player', (v) => v.match !== null);
    const viewB = once<any>(b, 'player', (v) => v.match !== null);
    const crowd = once<any>(screen, 'screen', (v) => v.match !== null);
    assert.equal((await screen.emitWithAck('match:start', { code: room.code, screenToken: room.screenToken })).ok, true);
    const [va, vb, pub] = await Promise.all([viewA, viewB, crowd]);

    const match = server.rooms.get(room.code)!.match!;
    assert.deepEqual(va.match.fragments, match.wave.fragments[va.seat.id]);
    assert.deepEqual(vb.match.fragments, match.wave.fragments[vb.seat.id]);
    assert.ok(!('fragments' in pub.match));
    for (const payload of [va, vb, pub]) {
      const text = JSON.stringify(payload);
      assert.ok(!text.includes('rngState') && !text.includes('answer') && !text.includes(joinA.token));
    }

    const late = await open();
    sockets.push(late);
    assert.equal((await late.emitWithAck('room:join', { code: room.code })).reason, 'MATCH_IN_PROGRESS');

    // Phone A locks, then returns with its saved token.
    a.disconnect();
    const back = await open();
    sockets.push(back);
    const restored = once<any>(back, 'player', (v) => v.match !== null);
    assert.equal((await back.emitWithAck('room:join', { code: room.code, token: joinA.token })).ok, true);
    const again = await restored;
    assert.equal(again.seat.id, va.seat.id);
    assert.deepEqual(again.match.kit, va.match.kit);

    // A correct deploy over the network.
    const wave = match.wave;
    const seats = [again.seat.id === va.seat.id ? { socket: back, view: again } : null, { socket: b, view: vb }];
    const holder = seats.find((s) => s && match.kits[s.view.seat.id]!.includes(wave.answer.counter))!;
    const reply = await holder!.socket.emitWithAck('match:deploy', { waveId: wave.id, ...wave.answer });
    assert.deepEqual(reply, { ok: true, hit: true });

    // Flooding is throttled.
    const replies = await Promise.all(Array.from({ length: 40 }, () => late.emitWithAck('room:join', { code: 'ZZZZ' })));
    assert.ok(replies.some((r: any) => r.reason === 'SLOW_DOWN'));
  } finally {
    sockets.forEach((s) => s.disconnect());
    await server.close();
  }
});

test('quiet booth screen keeps its room; an abandoned room is removed', async () => {
  const time = createFakeTime();
  const server = await startServer({ port: 0, staffPin: 'test-pin-4821', now: time.now, scheduler: time.scheduler });
  const screen = io(`http://127.0.0.1:${server.port}`, { transports: ['websocket'], reconnection: false });
  const pause = () => new Promise((r) => setTimeout(r, 250));
  try {
    await once(screen, 'connect');
    const room = await screen.emitWithAck('room:create', {});
    time.advance(60 * 60_000);
    await pause();
    assert.ok(server.rooms.has(room.code), 'room survived an idle hour');
    screen.disconnect();
    await pause();
    time.advance(11 * 60_000);
    await pause();
    assert.ok(!server.rooms.has(room.code), 'unwatched room was removed');
  } finally {
    screen.disconnect();
    await server.close();
  }
});

test('a browser page from another site is refused', async () => {
  const server = await startServer({ port: 0, staffPin: 'test-pin-4821' });
  const attempt = (origin: string) =>
    new Promise<string>((resolve) => {
      const s = io(`http://127.0.0.1:${server.port}`, {
        transports: ['websocket'], reconnection: false, extraHeaders: { origin },
      });
      s.on('connect', () => { s.disconnect(); resolve('connected'); });
      s.on('connect_error', () => { s.disconnect(); resolve('refused'); });
    });
  try {
    assert.equal(await attempt('https://evil.example'), 'refused');
    assert.equal(await attempt(`http://127.0.0.1:${server.port}`), 'connected');
  } finally {
    await server.close();
  }
});

test('the next team can join after a match, and walk-aways free their lobby seat', async () => {
  const time = createFakeTime();
  const server = await startServer({ port: 0, staffPin: 'test-pin-4821', now: time.now, scheduler: time.scheduler });
  const sockets: Socket[] = [];
  const open = async () => {
    const s = io(`http://127.0.0.1:${server.port}`, { transports: ['websocket'], reconnection: false });
    sockets.push(s);
    await once(s, 'connect');
    return s;
  };
  const pause = () => new Promise((r) => setTimeout(r, 250));
  try {
    const screen = await open();
    const room = await screen.emitWithAck('room:create', {});
    const auth = { code: room.code, screenToken: room.screenToken };

    // Five people join the lobby and leave: the room must not stay full.
    for (let i = 0; i < 5; i++) await (await open()).emitWithAck('room:join', { code: room.code });
    assert.equal((await (await open()).emitWithAck('room:join', { code: room.code })).reason, 'ROOM_FULL');
    sockets.slice(1).forEach((s) => s.disconnect());
    await pause();
    time.advance(31_000);
    await pause();
    assert.equal(server.rooms.get(room.code)!.seats.length, 0);

    const a = await open();
    const b = await open();
    await a.emitWithAck('room:join', { code: room.code });
    await b.emitWithAck('room:join', { code: room.code });
    await screen.emitWithAck('match:start', auth);
    assert.equal((await screen.emitWithAck('room:next', auth)).reason, 'ALREADY_RUNNING');
    time.advance(80_000);
    await pause();
    assert.equal(server.rooms.get(room.code)!.match!.phase, 'OVER');

    const c = await open();
    assert.equal((await c.emitWithAck('room:join', { code: room.code })).reason, 'WAIT_FOR_NEXT_TEAM');
    const released = once(a, 'released');
    assert.equal((await screen.emitWithAck('room:next', auth)).ok, true);
    await released;
    assert.equal((await c.emitWithAck('room:join', { code: room.code })).ok, true);
  } finally {
    sockets.forEach((s) => s.disconnect());
    await server.close();
  }
});
