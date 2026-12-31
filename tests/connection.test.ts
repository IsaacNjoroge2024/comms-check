import assert from 'node:assert/strict';
import { connect } from 'node:net';
import { test } from 'node:test';
import { io } from 'socket.io-client';
import type { GameSocket } from '../src/client/room/link.ts';
import { createPlayerRoom } from '../src/client/room/player.ts';
import { createScreenRoom } from '../src/client/room/screen.ts';
import { createRoomStore, createSeatStore, type KeyValue } from '../src/client/room/storage.ts';
import { FRESH_TURN } from '../src/client/room/turn.ts';
import { createTransport, type GameSocket as GameSocketOnServer, listen } from '../src/server/http.ts';
import { NO_LIMITS } from '../src/server/limits.ts';
import { startServer } from '../src/server/server.ts';
import { ZONES, type Zone } from '../src/shared/game.ts';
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

type ServerOptions = Partial<Parameters<typeof startServer>[0]>;

async function setup(options: ServerOptions = {}) {
  const server = await startServer({ port: 0, staffPin, ...options });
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
  const phone = (code: string | null, store = createSeatStore(memory), version?: number) => {
    const connection = socket(version);
    const solo: string[] = [];
    const room = createPlayerRoom(connection, code, store, (opened) => solo.push(opened));
    const stop = room.start();
    stops.push(stop);
    return { room, stop, socket: connection, solo };
  };
  const openScreen = async (store?: ReturnType<typeof createRoomStore>) => {
    const opened = screen(store);
    const { view } = await until(opened.room, (s) => s.link === 'online' && s.view.step === 'open', 'an open room');
    assert.ok(view.step === 'open');
    return { ...opened, code: view.code };
  };
  const seat = async (code: string | null, store?: ReturnType<typeof createSeatStore>) => {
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

async function withServer(
  run: (harness: Awaited<ReturnType<typeof setup>>) => Promise<void>,
  options: ServerOptions = {},
) {
  const harness = await setup(options);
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

test('the screen is told the public address when it opens a room, after a refresh and after a drop', () =>
  withServer(
    async ({ openScreen }) => {
      const kept = memory();
      const store = createRoomStore(() => kept);
      const address = ({ room }: Awaited<ReturnType<typeof openScreen>>) => {
        const { view } = room.getSnapshot();
        return view.step === 'open' && view.publicUrl;
      };
      const before = await openScreen(store);
      assert.equal(address(before), 'http://192.168.1.20:3000');
      before.stop();
      const after = await openScreen(store);
      assert.equal(after.code, before.code);
      assert.equal(address(after), 'http://192.168.1.20:3000');
      const lost = until<{ link: string }>(after.room, (s) => s.link === 'lost', 'the lost state');
      after.socket.io.engine.close();
      await lost;
      await until<{ link: string }>(after.room, (s) => s.link === 'online', 'the connection to return');
      assert.equal(address(after), 'http://192.168.1.20:3000');
    },
    { publicUrl: 'http://192.168.1.20:3000' },
  ));

test('a server that stops tells the screen and the phone, and the notice ends when they are back', async () => {
  const harness = await setup();
  let next: Awaited<ReturnType<typeof startServer>> | undefined;
  try {
    const screen = await harness.openScreen();
    const phone = await harness.seat(screen.code);
    const stopped = [screen.room, phone.room].map((room) =>
      until<{ link: string; restarting: boolean }>(room, (s) => s.link === 'lost' && s.restarting, 'the notice'),
    );
    await harness.server.close();
    await Promise.all(stopped);
    next = await startServer({ port: harness.server.port, staffPin });
    const back = await until(screen.room, (s) => s.link === 'online', 'the screen to return');
    assert.equal(back.restarting, false);
    assert.ok(back.view.step === 'open' && back.view.code !== screen.code);
    const refused = await until(phone.room, (s) => s.link === 'online', 'the phone to return');
    assert.equal(refused.restarting, false);
    assert.deepEqual(refused.view, { step: 'refused', reason: 'NOT_FOUND' });
  } finally {
    await harness.stop();
    await next?.close();
  }
});

test('a client that never answers cannot hold up a stop', async () => {
  const server = await startServer({ port: 0, staffPin });
  const silent = connect(server.port, '127.0.0.1');
  try {
    silent.write(
      [
        'GET /socket.io/?EIO=4&transport=websocket HTTP/1.1',
        'Host: test',
        'Connection: Upgrade',
        'Upgrade: websocket',
        'Sec-WebSocket-Version: 13',
        'Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==',
        '\r\n',
      ].join('\r\n'),
    );
    await new Promise((resolve) => silent.once('data', resolve));
    silent.pause();
    const started = performance.now();
    await server.close();
    assert.ok(performance.now() - started < 5_000);
  } finally {
    silent.destroy();
  }
});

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

async function withFaultyServer(
  onConnection: (socket: GameSocketOnServer, count: number) => void,
  code: string | null = 'ABCD',
) {
  const { http, io: transport } = createTransport();
  let count = 0;
  transport.on('connection', (socket) => {
    count += 1;
    onConnection(socket, count);
  });
  const port = await listen(http, 0);
  const socket: GameSocket = io(`http://127.0.0.1:${port}`, { forceNew: true, autoConnect: false, ackTimeout: 200 });
  const room = createPlayerRoom(socket, code, createSeatStore(memory));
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

test('a room that closed after a quiet time stays closed until somebody asks for a new one', () =>
  withServer(
    async ({ server, openScreen, seat }) => {
      const [room, seats] = [memory(), memory()];
      const screen = await openScreen(createRoomStore(() => room));
      const phone = await seat(
        screen.code,
        createSeatStore(() => seats),
      );
      await until(screen.room, (s) => s.view.step === 'expired', 'the closed screen');
      await until(phone.room, (s) => s.view.step === 'refused' && s.view.reason === 'NOT_FOUND', 'the closed phone');
      assert.deepEqual([room.data.size, seats.data.size], [0, 0]);
      await new Promise((resolve) => setTimeout(resolve, 1_300));
      assert.equal(server.rooms.size, 0);
      assert.deepEqual([screen.socket.active, phone.socket.active], [false, false]);
      screen.room.retry();
      const { view } = await until(screen.room, (s) => s.link === 'online' && s.view.step === 'open', 'a new room');
      assert.ok(view.step === 'open' && view.code !== screen.code);
    },
    { idleRoomMs: 400 },
  ));

test('a page above the connection limit says so, and gets in when asked again after one has closed', () =>
  withServer(
    async ({ openScreen, screen }) => {
      const first = await openScreen();
      const second = screen();
      const refused = await until(second.room, (s) => s.view.step === 'refused', 'a refusal');
      assert.ok(refused.view.step === 'refused' && refused.view.reason === 'LIMIT_REACHED');
      await new Promise((resolve) => setTimeout(resolve, 1_300));
      assert.equal(second.room.getSnapshot().view.step, 'refused');
      first.stop();
      await new Promise((resolve) => setTimeout(resolve, 100));
      second.room.retry();
      await until(second.room, (s) => s.link === 'online' && s.view.step === 'open', 'an open room');
    },
    { limits: { ...NO_LIMITS, connections: 1 } },
  ));

test('a phone that lost its connection gets back by itself when its address has a free place again', () =>
  withServer(
    async ({ openScreen, seat, screen }) => {
      const { code } = await openScreen();
      const phone = await seat(code);
      phone.socket.disconnect();
      await new Promise((resolve) => setTimeout(resolve, 100));
      const other = screen();
      await until(other.room, (s) => s.link === 'online' && s.view.step === 'open', 'the last place taken');
      const refusals: string[] = [];
      phone.socket.on('connect_error', ({ message }) => refusals.push(message));
      phone.socket.connect();
      await until({ ...phone.room, getSnapshot: () => refusals }, () => refusals.length > 0, 'a refusal');
      assert.equal(phone.room.getSnapshot().link, 'lost');
      assert.equal(phone.room.getSnapshot().view.step, 'seated');
      other.stop();
      const back = await until(phone.room, (s) => s.link === 'online' && s.view.step === 'seated', 'the seat again');
      assert.ok(back.view.step === 'seated' && back.view.state.seat.id === phone.id);
      assert.deepEqual([...new Set(refusals)], ['LIMIT_REACHED']);
    },
    { limits: { ...NO_LIMITS, connections: 2 } },
  ));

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

type Harness = Awaited<ReturnType<typeof setup>>;

async function startMatch({ server, openScreen, seat }: Harness) {
  const screen = await openScreen();
  const phones = [await seat(screen.code), await seat(screen.code)];
  assert.equal((await screen.room.startMatch()).ok, true);
  const playing = async (phone: (typeof phones)[number]) => {
    const { view } = await until(phone.room, ({ view }) => view.step === 'seated' && !!view.state.match, 'the match');
    assert.ok(view.step === 'seated' && view.state.match);
    return { ...view, match: view.state.match };
  };
  const live = server.rooms.get(screen.code)?.match;
  assert.ok(live);
  const { answer } = live.wave;
  const owner = phones.find((phone) => live.kits[phone.id]?.includes(answer.counter));
  assert.ok(owner);
  await Promise.all(phones.map(playing));
  const turnOf = (phone: (typeof phones)[number]) => {
    const { view } = phone.room.getSnapshot();
    assert.ok(view.step === 'seated');
    return view.turn;
  };
  const [first, second] = phones as [(typeof phones)[number], (typeof phones)[number]];
  return { live, answer, owner, other: owner === first ? second : first, playing, turnOf };
}

const elsewhere = (zone: Zone) => ZONES.find((other) => other !== zone) ?? zone;

test('a double tap sends one deploy, and a hit clears the turn for the next wave', () =>
  withServer(async (harness) => {
    const { live, answer, owner, other, turnOf } = await startMatch(harness);
    let sent = 0;
    owner.socket.onAnyOutgoing((event) => {
      if (event === 'match:deploy') sent += 1;
    });
    await owner.room.fire(answer.zone);
    assert.equal(sent, 0, 'a zone tap without a counter sends nothing');
    owner.room.pick(answer.counter);
    const taps = [owner.room.fire(answer.zone), owner.room.fire(answer.zone)];
    assert.equal(turnOf(owner).sending, answer.zone);
    owner.room.pick(answer.counter);
    taps.push(owner.room.fire(answer.zone));
    await Promise.all(taps);
    assert.equal(sent, 1);
    assert.equal(live.results.length, 1);
    await until(owner.room, ({ view }) => view.step === 'seated' && view.state.match?.waveId === 2, 'wave 2');
    assert.deepEqual(
      { ...turnOf(owner), notice: turnOf(owner).notice?.word, result: turnOf(owner).result?.hit },
      { picked: null, sending: null, refusal: null, notice: 'SOLVED', result: true },
    );
    await until(other.room, ({ view }) => view.step === 'seated' && view.turn.notice?.word === 'SOLVED', 'the news');
  }));

test('a miss locks every phone, says a shield is lost and drops every pick', () =>
  withServer(async (harness) => {
    const { answer, owner, other, live, playing, turnOf } = await startMatch(harness);
    const spare = live.kits[other.id]?.[0];
    assert.ok(spare);
    other.room.pick(spare);
    owner.room.pick(answer.counter);
    await owner.room.fire(elsewhere(answer.zone));
    assert.equal(turnOf(owner).result?.hit, false);
    for (const phone of [owner, other]) {
      await until(phone.room, ({ view }) => view.step === 'seated' && view.state.match?.shields === 2, 'a lost shield');
      const { match, turn } = await playing(phone);
      assert.ok(match.lockMsLeft > 0);
      assert.equal(turn.picked, null);
      assert.deepEqual([turn.notice?.label, turn.notice?.word], ['SHIELD', 'LOST']);
    }
  }));

test('a tap that arrives after the wave has changed is refused in words, and the next pick clears them', () =>
  withServer(async (harness) => {
    const { live, answer, owner, turnOf } = await startMatch(harness);
    owner.room.pick(answer.counter);
    live.wave.id += 1;
    await owner.room.fire(answer.zone);
    assert.equal(turnOf(owner).refusal, 'STALE_WAVE');
    assert.equal(live.shields, 3);
    owner.room.pick(answer.counter);
    assert.equal(turnOf(owner).refusal, null);
    owner.room.pick(answer.counter);
    assert.equal(turnOf(owner).picked, null, 'a second tap on the counter cancels it');
  }));

test('a tap while offline is refused, and coming back clears the refusal', () =>
  withServer(async (harness) => {
    const { answer, owner, turnOf } = await startMatch(harness);
    owner.room.pick(answer.counter);
    const lost = until(owner.room, (s) => s.link === 'lost', 'the lost state');
    owner.socket.io.engine.close();
    await lost;
    await owner.room.fire(answer.zone);
    assert.deepEqual([turnOf(owner).sending, turnOf(owner).refusal], [null, 'OFFLINE']);
    await until(
      owner.room,
      ({ link, view }) => link === 'online' && view.step === 'seated' && view.turn.refusal === null,
      'the connection to return and the refusal to clear',
    );
  }));

test('start, stop, start (React strict mode) leaves one seat, one room and one set of listeners', () =>
  withServer(async ({ server, screen, phone }) => {
    const { room, stop, socket } = screen();
    assert.equal(socket.active, false, 'the first start is stopped before it connects');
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

async function startPractice({ server, openScreen, seat }: Harness) {
  const screen = await openScreen();
  const phones = [await seat(screen.code), await seat(screen.code)];
  assert.equal((await screen.room.startPractice()).ok, true);
  const room = server.rooms.get(screen.code);
  assert.ok(room?.practice);
  const live = room.practice;
  const { answer } = live.wave;
  const owner = phones.find((phone) => live.kits[phone.id]?.includes(answer.counter));
  assert.ok(owner);
  for (const phone of phones) {
    await until(phone.room, ({ view }) => view.step === 'seated' && !!view.state.practice, 'practice');
  }
  const seated = () => {
    const { view } = owner.room.getSnapshot();
    assert.ok(view.step === 'seated');
    return view;
  };
  return { screen, room, phones, live, answer, owner, seated };
}

test('a practice miss is explained on the phone and the screen, and the next try can solve it', () =>
  withServer(async (harness) => {
    const { screen, answer, owner, seated } = await startPractice(harness);
    owner.room.pick(answer.counter);
    await owner.room.fire(elsewhere(answer.zone));
    assert.equal(seated().turn.result?.hit, false);
    const miss = { by: owner.id, kind: 'WRONG_ZONE' };
    await until(owner.room, ({ view }) => view.step === 'seated' && !!view.state.practice?.lastMiss, 'the reason');
    assert.deepEqual(seated().state.practice?.lastMiss, miss);
    await until(screen.room, ({ view }) => view.step === 'open' && !!view.state.practice?.lastMiss, 'the reason');
    owner.room.pick(answer.counter);
    assert.equal(seated().turn.result, null, 'the next pick clears the MISS mark');
    await owner.room.fire(answer.zone);
    await until(
      screen.room,
      ({ view }) => view.step === 'open' && view.state.practice?.solvedBy === owner.id,
      'solved',
    );
  }));

test('a tap just after a teammate solves practice shows no warning', () =>
  withServer(async (harness) => {
    const { phones, live, answer, owner } = await startPractice(harness);
    const other = phones.find((phone) => phone !== owner);
    const counter = live.kits[other?.id ?? '']?.[0];
    assert.ok(other && counter);
    owner.room.pick(answer.counter);
    await owner.room.fire(answer.zone);
    await until(other.room, ({ view }) => view.step === 'seated' && !!view.state.practice?.solvedBy, 'solved');
    other.room.pick(counter);
    await other.room.fire(answer.zone);
    const { view } = other.room.getSnapshot();
    assert.ok(view.step === 'seated');
    assert.equal(view.turn.refusal, null);
  }));

test('a practice tap that is still travelling when the match starts changes nothing there', () =>
  withServer(async (harness) => {
    const { screen, room, answer, owner, seated } = await startPractice(harness);
    owner.room.pick(answer.counter);
    const starting = screen.room.startMatch();
    const tap = owner.room.fire(answer.zone);
    await Promise.all([starting, tap]);
    await until(owner.room, ({ view }) => view.step === 'seated' && !!view.state.match, 'the match');
    assert.deepEqual([room.match?.shields, room.match?.score, room.match?.misses], [3, 0, []]);
    assert.deepEqual(seated().turn, FRESH_TURN);
  }));

test('a Skip and a tap held up by the network until the next practice change nothing there', () =>
  withServer(async (harness) => {
    const { screen, room, phones, answer, owner, seated } = await startPractice(harness);
    const other = phones.find((phone) => phone !== owner);
    assert.ok(other);
    let release = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    const emit = owner.socket.emitWithAck.bind(owner.socket) as (...args: unknown[]) => Promise<unknown>;
    Object.assign(owner.socket, { emitWithAck: (...args: unknown[]) => held.then(() => emit(...args)) });
    owner.room.pick(answer.counter);
    const late = [owner.room.fire(answer.zone), owner.room.skipPractice()];

    await other.room.skipPractice();
    await until(owner.room, ({ view }) => view.step === 'seated' && !view.state.practice, 'the lobby');
    assert.equal((await screen.room.startPractice()).ok, true);
    const next = room.practice;
    assert.ok(next);
    await until(owner.room, ({ view }) => view.step === 'seated' && !!view.state.practice, 'the next practice');
    release();
    await Promise.all(late);
    assert.equal(room.practice, next);
    assert.deepEqual([next.lastMiss, next.solvedBy], [null, null]);
    assert.deepEqual(seated().turn, FRESH_TURN);
  }));

test('either phone can skip practice, both at once is fine, and everyone is back in the lobby', () =>
  withServer(async (harness) => {
    const { room, phones } = await startPractice(harness);
    await Promise.all(phones.map((phone) => phone.room.skipPractice()));
    assert.equal(room.practice, null);
    for (const phone of phones) {
      const { view } = await until(phone.room, (s) => s.view.step === 'seated' && !s.view.state.practice, 'the lobby');
      assert.ok(view.step === 'seated');
      assert.deepEqual([view.state.match, view.turn.refusal], [null, null]);
    }
  }));

test('a solo phone opens its own room, comes back to it after a refresh, and can play again there', () =>
  withServer(async ({ server, seat }) => {
    const kept = memory();
    const store = createSeatStore(() => kept);
    const before = await seat(null, store);
    const [code = ''] = before.solo;
    const match = server.rooms.get(code)?.match;
    assert.ok(match);
    before.stop();
    const after = await seat(code, store);
    assert.equal(after.id, before.id);
    assert.equal(server.rooms.size, 1);
    await after.room.playAgain();
    const { view } = after.room.getSnapshot();
    assert.ok(view.step === 'seated');
    assert.equal(view.turn.refusal, 'ALREADY_RUNNING');
    match.phase = 'OVER';
    await after.room.playAgain();
    assert.notEqual(server.rooms.get(code)?.match, match);
    assert.equal(server.rooms.size, 1);
    server.rooms.clear();
    await after.room.playAgain();
    const moved = after.solo.at(-1) ?? '';
    assert.notEqual(moved, code);
    after.stop();
    assert.ok((await seat(moved, store)).id, 'a refresh finds the new room');
  }));

test('a solo phone that lost the reply to Start asks again and gets a match', async () => {
  let asked = 0;
  const connections = await withFaultyServer((socket, count) => {
    socket.on('match:solo', (_data, ack) => {
      asked += 1;
      if (count > 1) ack({ ok: true, code: 'K7QM', token: 't' });
    });
  }, null);
  assert.deepEqual([connections, asked], [2, 2]);
});

test('a solo phone whose room is gone is told, and does not get a seat elsewhere', () =>
  withServer(async ({ server, seat, phone }) => {
    const kept = memory();
    const store = createSeatStore(() => kept);
    const before = await seat(null, store);
    before.stop();
    server.rooms.clear();
    const [code = ''] = before.solo;
    const { room } = phone(code, store);
    const { view } = await until(room, (s) => s.view.step === 'refused', 'the refusal');
    assert.ok(view.step === 'refused');
    assert.equal(view.reason, 'NOT_FOUND');
    assert.equal(kept.data.size, 0);
  }));
