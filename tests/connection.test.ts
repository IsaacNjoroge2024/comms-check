import assert from 'node:assert/strict';
import { test } from 'node:test';
import { io } from 'socket.io-client';
import type { GameSocket } from '../src/client/room/link.ts';
import { createPlayerRoom } from '../src/client/room/player.ts';
import { createScreenRoom } from '../src/client/room/screen.ts';
import { createRoomStore, createSeatStore, type KeyValue } from '../src/client/room/storage.ts';
import { createTransport, type GameSocket as GameSocketOnServer, listen } from '../src/server/http.ts';
import { startServer } from '../src/server/server.ts';
import { PROTOCOL_VERSION } from '../src/shared/protocol.ts';

const staffPin = 'test-pin-4821';

function memory(): KeyValue & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key),
  };
}

const blocked = (): KeyValue => {
  throw new Error('storage is blocked');
};

interface Observable<S> {
  getSnapshot: () => S;
  subscribe: (listener: () => void) => () => void;
}

function until<S>(room: Observable<S>, ok: (snapshot: S) => boolean, what: string) {
  return new Promise<S>((resolve, reject) => {
    const check = () => {
      const snapshot = room.getSnapshot();
      if (!ok(snapshot)) return;
      clearTimeout(timer);
      off();
      resolve(snapshot);
    };
    const timer = setTimeout(() => {
      off();
      reject(new Error(`timeout waiting for ${what}: ${JSON.stringify(room.getSnapshot())}`));
    }, 5_000);
    const off = room.subscribe(check);
    check();
  });
}

async function setup() {
  const server = await startServer({ port: 0, staffPin });
  const stops: (() => void)[] = [];
  const socket = (version = PROTOCOL_VERSION): GameSocket =>
    io(`http://127.0.0.1:${server.port}`, {
      forceNew: true,
      autoConnect: false,
      auth: { version },
      ackTimeout: 1_000,
      reconnectionDelay: 50,
      reconnectionDelayMax: 100,
    });

  const screen = (store = createRoomStore(memory), version?: number) => {
    const connection = socket(version);
    const room = createScreenRoom(connection, store);
    const stop = room.start();
    stops.push(stop);
    return { room, stop, socket: connection };
  };
  const phone = (code: string, store = createSeatStore(memory), version?: number) => {
    const connection = socket(version);
    const room = createPlayerRoom(connection, code, store);
    const stop = room.start();
    stops.push(stop);
    return { room, stop, socket: connection };
  };
  const openScreen = async (store?: ReturnType<typeof createRoomStore>) => {
    const opened = screen(store);
    const { view } = await until(opened.room, (s) => s.link === 'online' && s.view.step === 'open', 'an open room');
    assert.ok(view.step === 'open');
    return { ...opened, code: view.code };
  };
  const seat = async (code: string, store?: ReturnType<typeof createSeatStore>) => {
    const opened = phone(code, store);
    const { view } = await until(opened.room, (s) => s.link === 'online' && s.view.step === 'seated', 'a seat');
    assert.ok(view.step === 'seated');
    return { ...opened, id: view.state.seat.id };
  };
  const stop = async () => {
    for (const end of stops) end();
    await server.close();
  };
  return { server, screen, phone, openScreen, seat, stop };
}

async function withServer(run: (harness: Awaited<ReturnType<typeof setup>>) => Promise<void>) {
  const harness = await setup();
  try {
    await run(harness);
  } finally {
    await harness.stop();
  }
}

test('refreshing the phone in the lobby gives back the same seat', () =>
  withServer(async ({ server, openScreen, seat }) => {
    const { code } = await openScreen();
    const kept = memory();
    const store = createSeatStore(() => kept);
    const before = await seat(code, store);
    assert.equal(kept.data.size, 1);
    before.stop();
    const after = await seat(code, store);
    assert.equal(after.id, before.id);
    assert.equal(server.rooms.get(code)?.seats.length, 1);
  }));

test('refreshing the screen in the lobby shows the same room and its players', () =>
  withServer(async ({ server, openScreen, seat }) => {
    const kept = memory();
    const store = createRoomStore(() => kept);
    const before = await openScreen(store);
    await seat(before.code);
    before.stop();
    const after = await openScreen(store);
    assert.equal(after.code, before.code);
    assert.equal(server.rooms.size, 1);
    const { view } = after.room.getSnapshot();
    assert.ok(view.step === 'open' && view.state.lobby.length === 1);
  }));

test('a dropped connection rejoins and re-watches by itself, even when storage is blocked', () =>
  withServer(async ({ server, openScreen, seat }) => {
    const screen = await openScreen(createRoomStore(blocked));
    const phone = await seat(screen.code, createSeatStore(blocked));
    for (const { room, socket } of [screen, phone]) {
      const lost = until<{ link: string }>(room, (s) => s.link === 'lost', 'the lost state');
      socket.io.engine.close();
      await lost;
      await until<{ link: string }>(room, (s) => s.link === 'online', 'the connection to return');
    }
    const seats = server.rooms.get(screen.code)?.seats;
    assert.deepEqual(
      seats?.map((s) => [s.id, s.socketId]),
      [[phone.id, phone.socket.id]],
    );
    assert.equal(server.rooms.size, 1);
  }));

async function withFaultyServer(onConnection: (socket: GameSocketOnServer, count: number) => void) {
  const { http, io: transport } = createTransport();
  let count = 0;
  transport.on('connection', (socket) => {
    count += 1;
    onConnection(socket, count);
  });
  const port = await listen(http, 0);
  const socket: GameSocket = io(`http://127.0.0.1:${port}`, { forceNew: true, autoConnect: false, ackTimeout: 200 });
  const room = createPlayerRoom(socket, 'ABCD', createSeatStore(memory));
  const stop = room.start();
  try {
    await until(room, (s) => s.link === 'online', 'a joined phone');
    return count;
  } finally {
    stop();
    await transport.close();
  }
}

test('a disconnect made by the server is followed by a manual reconnect', async () => {
  const connections = await withFaultyServer((socket, count) => {
    if (count === 1) socket.disconnect();
    else socket.on('room:join', (_data, ack) => ack({ ok: true, token: 't' }));
  });
  assert.equal(connections, 2);
});

test('a join whose answer never comes is tried again on a new connection', async () => {
  const connections = await withFaultyServer((socket, count) => {
    if (count > 1) socket.on('room:join', (_data, ack) => ack({ ok: true, token: 't' }));
  });
  assert.equal(connections, 2);
});

test('a screen whose room is gone opens a new one', () =>
  withServer(async ({ server, openScreen }) => {
    const kept = memory();
    const store = createRoomStore(() => kept);
    const before = await openScreen(store);
    before.stop();
    server.rooms.delete(before.code);
    const after = await openScreen(store);
    assert.notEqual(after.code, before.code);
    assert.equal(store.read()?.code, after.code);
  }));

test('a connected screen that learns on Start that its room is gone opens a new one', () =>
  withServer(async ({ server, openScreen }) => {
    const screen = await openScreen();
    server.rooms.delete(screen.code);
    assert.deepEqual(await screen.room.startMatch(), { ok: false, reason: 'NOT_FOUND' });
    const fresh = await until(
      screen.room,
      ({ view }) => view.step === 'open' && view.code !== screen.code,
      'a new room',
    );
    assert.equal(fresh.link, 'online');
  }));

test('Next team releases the phone: the token goes and it does not come back by itself', () =>
  withServer(async ({ server, openScreen, seat }) => {
    const screen = await openScreen();
    const kept = memory();
    const phone = await seat(
      screen.code,
      createSeatStore(() => kept),
    );
    assert.deepEqual(await screen.room.nextTeam(), { ok: true });
    await until(phone.room, (s) => s.view.step === 'released', 'released');
    assert.equal(kept.data.size, 0);
    await new Promise((resolve) => setTimeout(resolve, 1_300));
    assert.equal(phone.room.getSnapshot().view.step, 'released');
    assert.equal(phone.socket.active, false);
    assert.equal(server.rooms.get(screen.code)?.seats.length, 0);
  }));

test('a phone that missed Next team takes no seat, even after a reload, until the player asks', () =>
  withServer(async ({ server, openScreen, seat, phone }) => {
    const screen = await openScreen();
    const kept = memory();
    const store = createSeatStore(() => kept);
    const away = await seat(screen.code, store);
    const live = server.rooms.get(screen.code);
    assert.ok(live);
    live.seats = [];
    away.socket.io.engine.close();
    const gone = { step: 'refused', reason: 'SEAT_GONE' };
    assert.deepEqual((await until(away.room, (s) => s.view.step === 'refused', 'a refusal')).view, gone);
    away.stop();

    const reloaded = phone(screen.code, store);
    assert.deepEqual((await until(reloaded.room, (s) => s.view.step === 'refused', 'a refusal')).view, gone);
    assert.equal(live.seats.length, 0, 'no seat was made for the old phone');

    reloaded.room.retry();
    await until(reloaded.room, (s) => s.view.step === 'seated' && s.link === 'online', 'a new seat');
    assert.equal(live.seats.length, 1);
    assert.deepEqual([...kept.data.values()], [live.seats[0]?.token]);
  }));

test('asking for a new seat keeps a seat that another tab has already taken', () =>
  withServer(async ({ server, openScreen, seat, phone }) => {
    const { code } = await openScreen();
    const kept = memory();
    const store = createSeatStore(() => kept);
    store.write(code, 'old-token');
    const stale = phone(code, store);
    await until(stale.room, (s) => s.view.step === 'refused', 'a refusal');
    store.clear(code);
    const other = await seat(code, store);
    stale.room.retry();
    await until(stale.room, (s) => s.view.step === 'seated', 'the shared seat');
    await until(other.room, (s) => s.view.step === 'replaced', 'the other tab replaced');
    assert.equal(server.rooms.get(code)?.seats.length, 1);
  }));

test('a second tab replaces the first, which stays away until it is asked back', () =>
  withServer(async ({ server, openScreen, seat }) => {
    const { code } = await openScreen();
    const kept = memory();
    const store = createSeatStore(() => kept);
    const first = await seat(code, store);
    const second = await seat(code, store);
    assert.equal(second.id, first.id);
    await until(first.room, (s) => s.view.step === 'replaced', 'replaced');
    await new Promise((resolve) => setTimeout(resolve, 1_300));
    assert.equal(first.room.getSnapshot().view.step, 'replaced');
    assert.equal(second.room.getSnapshot().link, 'online');
    assert.equal(kept.data.size, 1);

    const links: string[] = [];
    const off = first.room.subscribe(() => links.push(first.room.getSnapshot().link));
    first.room.retry();
    await until(first.room, (s) => s.view.step === 'seated' && s.link === 'online', 'the seat back');
    off();
    assert.ok(!links.includes('lost'), 'taking the seat back never looks like a lost connection');
    await until(second.room, (s) => s.view.step === 'replaced', 'the second tab replaced');
    assert.equal(server.rooms.get(code)?.seats.length, 1);
  }));

test('a refused phone can try again on the same page', () =>
  withServer(async ({ server, openScreen, seat, phone }) => {
    const screen = await openScreen();
    await seat(screen.code);
    await seat(screen.code);
    assert.equal((await screen.room.startMatch()).ok, true);
    const late = phone(screen.code);
    const refused = await until(late.room, (s) => s.view.step === 'refused', 'a refusal');
    assert.deepEqual(refused.view, { step: 'refused', reason: 'MATCH_IN_PROGRESS' });
    const live = server.rooms.get(screen.code);
    assert.ok(live);
    live.match = null;
    late.room.retry();
    assert.equal(late.room.getSnapshot().view.step, 'joining');
    await until(late.room, (s) => s.view.step === 'seated', 'a seat');
  }));

test('a code with no room is refused and its old token is dropped', () =>
  withServer(async ({ phone }) => {
    const kept = memory();
    const store = createSeatStore(() => kept);
    store.write('ZZZZ', 'old-token');
    const { room } = phone('ZZZZ', store);
    const { view } = await until(room, (s) => s.view.step === 'refused', 'a refusal');
    assert.deepEqual(view, { step: 'refused', reason: 'NOT_FOUND' });
    assert.equal(kept.data.size, 0);
  }));

test('saved data the server cannot read is dropped instead of being sent again', () =>
  withServer(async ({ openScreen, phone }) => {
    const rooms = createRoomStore(memory);
    const { code } = await openScreen({ ...rooms, read: () => ({ code: 'TOO-LONG', screenToken: 't' }) });
    const kept = memory();
    const store = createSeatStore(() => kept);
    store.write(code, 'x'.repeat(65));
    const { room } = phone(code, store);
    const { view } = await until(room, (s) => s.view.step === 'refused', 'a refusal');
    assert.deepEqual(view, { step: 'refused', reason: 'BAD_MESSAGE' });
    assert.equal(kept.data.size, 0);
    room.retry();
    await until(room, (s) => s.view.step === 'seated', 'a seat');
  }));

test('an old page is told to refresh and stops trying', () =>
  withServer(async ({ screen, phone }) => {
    for (const { room, socket } of [screen(undefined, 0), phone('ABCD', undefined, 0)]) {
      await until<{ view: { step: string } }>(room, (s) => s.view.step === 'outdated', 'outdated');
      assert.equal(socket.active, false);
    }
  }));

test('nothing is sent while offline, so a late tap cannot land in a later wave', () =>
  withServer(async ({ openScreen, seat }) => {
    const screen = await openScreen();
    const phone = await seat(screen.code);
    phone.socket.io.engine.close();
    await until(phone.room, (s) => s.link === 'lost', 'the lost state');
    const offline = { ok: false, reason: 'OFFLINE' };
    assert.deepEqual(await phone.room.deploy({ waveId: 1, counter: 'WALL', zone: 'CAVE' }), offline);
    assert.equal(phone.socket.sendBuffer.length, 0);
    await until(phone.room, (s) => s.link === 'online', 'the connection to return');
    assert.deepEqual(await phone.room.deploy({ waveId: 1, counter: 'WALL', zone: 'CAVE' }), {
      ok: false,
      reason: 'NO_MATCH',
    });
  }));

test('start, stop, start (React strict mode) leaves one seat, one room and one set of listeners', () =>
  withServer(async ({ server, screen, phone }) => {
    const { room, stop, socket } = screen();
    stop();
    const stopAgain = room.start();
    const open = await until(room, (s) => s.link === 'online' && s.view.step === 'open', 'an open room');
    assert.ok(open.view.step === 'open');
    const player = phone(open.view.code);
    player.stop();
    const stopPlayer = player.room.start();
    await until(player.room, (s) => s.link === 'online' && s.view.step === 'seated', 'a seat');
    assert.equal(server.rooms.size, 1);
    assert.equal(server.rooms.get(open.view.code)?.seats.length, 1);
    for (const event of ['connect', 'disconnect', 'connect_error'] as const) {
      assert.equal(socket.listeners(event).length, 1, event);
    }
    stopAgain();
    stopPlayer();
    assert.equal(socket.listeners('screen').length, 0);
    assert.equal(player.socket.listeners('player').length, 0);
    assert.equal(socket.active, false);
  }));
