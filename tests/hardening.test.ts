import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { io, type Socket } from 'socket.io-client';
import { type Limits, NO_LIMITS, clientOf } from '../src/server/limits.ts';
import { startServer } from '../src/server/server.ts';
import { REASONS } from '../src/shared/protocol.ts';
import { createFakeTime } from './fake-time.ts';

const staffPin = 'test-pin-4821';
const HEADER = 'cf-connecting-ip';
const pause = (ms = 150) => new Promise((resolve) => setTimeout(resolve, ms));

type Options = Partial<Parameters<typeof startServer>[0]> & { only?: Partial<Limits> };

async function setup(t: TestContext, { only, ...options }: Options = {}) {
  t.mock.method(console, 'warn', () => {});
  const server = await startServer({ port: 0, staffPin, limits: { ...NO_LIMITS, ...only }, ...options });
  const sockets: Socket[] = [];
  const url = `http://127.0.0.1:${server.port}`;
  const open = (headers: Record<string, string> = {}, transport: 'websocket' | 'polling' = 'websocket') => {
    const socket = io(url, { transports: [transport], forceNew: true, reconnection: false, extraHeaders: headers });
    sockets.push(socket);
    return new Promise<{ socket: Socket; error: string | null }>((resolve) => {
      socket.once('connect', () => resolve({ socket, error: null }));
      socket.once('connect_error', ({ message }) => resolve({ socket, error: message }));
    });
  };
  t.after(async () => {
    for (const socket of sockets) socket.disconnect();
    await server.close();
  });
  return { server, open, url };
}

test('an IPv4 address counts as itself and an IPv6 one as its /64', () => {
  assert.equal(clientOf('203.0.113.9'), '203.0.113.9');
  for (const same of ['::ffff:203.0.113.9', '::FFFF:cb00:7109', '0:0:0:0:0:ffff:cb00:7109']) {
    assert.equal(clientOf(same), '203.0.113.9', same);
  }
  assert.equal(clientOf('::ffff:c633:6407'), '198.51.100.7');
  assert.equal(clientOf('fe80::1%12'), 'fe80:0:0:0');
  assert.equal(clientOf(''), '');
  assert.equal(clientOf('2001:db8:1:2:aaaa::1'), clientOf('2001:0db8:0001:0002:bbbb:cccc:0:2'));
  assert.notEqual(clientOf('2001:db8:1:2::1'), clientOf('2001:db8:1:3::1'));
  assert.equal(clientOf('2001:db8::1'), '2001:db8:0:0');
  assert.equal(clientOf('::1'), '0:0:0:0');
});

test('one address opening many connections is limited while a team elsewhere still plays', async (t) => {
  const { server, open } = await setup(t, { clientIpHeader: HEADER, only: { connections: 8 } });
  const flood = await Promise.all(Array.from({ length: 150 }, () => open({ [HEADER]: '203.0.113.9' })));
  const inside = flood.filter(({ error }) => !error).length;
  assert.equal(inside, 8);
  assert.ok(
    flood.some(({ error }) => error === 'LIMIT_REACHED'),
    'some are told why',
  );
  const [screen, one, two] = await Promise.all([1, 2, 3].map(() => open({ [HEADER]: '198.51.100.7' })));
  assert.ok(screen && one && two);
  const { code, screenToken } = await screen.socket.emitWithAck('room:create', {});
  for (const { socket } of [one, two]) assert.equal((await socket.emitWithAck('room:join', { code })).ok, true);
  assert.deepEqual(await screen.socket.emitWithAck('match:start', { code, screenToken }), { ok: true });
  assert.equal(server.rooms.get(code)?.match?.phase, 'RUNNING');
  flood.find(({ error }) => !error)?.socket.disconnect();
  await pause();
  assert.equal((await open({ [HEADER]: '203.0.113.9' })).error, null, 'a closed connection frees its place');
});

test('no more than 400 connections are open in total, whatever their addresses', async (t) => {
  const { open } = await setup(t, { clientIpHeader: HEADER });
  const all: Awaited<ReturnType<typeof open>>[] = [];
  // In groups, because Windows itself refuses more than about 200 at the same moment.
  for (let group = 0; group < 9; group++) {
    all.push(...(await Promise.all(Array.from({ length: 50 }, (_, i) => open({ [HEADER]: `10.0.${group}.${i}` })))));
  }
  assert.equal(all.filter(({ socket }) => socket.connected).length, 400);
});

test('a forged header changes nothing unless the setting names it, and only the last entry of a list counts', async (t) => {
  const direct = await setup(t, { only: { connections: 1 } });
  assert.equal((await direct.open({ [HEADER]: '203.0.113.1' })).error, null);
  assert.equal(
    (await direct.open({ [HEADER]: '203.0.113.2', 'x-forwarded-for': '203.0.113.3' })).error,
    'LIMIT_REACHED',
  );
  const proxied = await setup(t, { clientIpHeader: 'x-forwarded-for', only: { connections: 1 } });
  assert.equal((await proxied.open({ 'x-forwarded-for': '1.1.1.1, 203.0.113.9' })).error, null);
  assert.equal((await proxied.open({ 'x-forwarded-for': '2.2.2.2, 203.0.113.9' })).error, 'LIMIT_REACHED');
  assert.equal((await proxied.open({ 'x-forwarded-for': 'not an address' })).error, null, 'counted by the connection');
  assert.equal((await proxied.open({})).error, 'LIMIT_REACHED', 'together with those that send nothing');
});

test('one address cannot fill every room, with screens or solo games', async (t) => {
  const { open } = await setup(t, { clientIpHeader: HEADER, only: { rooms: 3 } });
  const replies = [];
  for (const event of ['room:create', 'match:solo', 'room:create', 'match:solo', 'room:create']) {
    replies.push(await (await open({ [HEADER]: '203.0.113.9' })).socket.emitWithAck(event, {}));
  }
  assert.deepEqual(
    replies.map(({ ok, reason }) => reason ?? ok),
    [true, true, true, 'LIMIT_REACHED', 'LIMIT_REACHED'],
  );
  const other = await open({ [HEADER]: '198.51.100.7' });
  assert.equal((await other.socket.emitWithAck('room:create', {})).ok, true);
});

test('guessing room codes stops after a few, also with an invented token, but a seated phone gets back in', async (t) => {
  let clock = 1_000;
  const { open } = await setup(t, { now: () => clock, only: { failedJoins: 3 } });
  const { socket: screen } = await open();
  const { code } = await screen.emitWithAck('room:create', {});
  const { socket: phone } = await open();
  const { token } = await phone.emitWithAck('room:join', { code });
  const { socket: guesser } = await open();
  for (let i = 0; i < 3; i++)
    assert.equal((await guesser.emitWithAck('room:join', { code: 'ZZZZ' })).reason, 'NOT_FOUND');
  for (const guess of [{ code }, { code, token: 'x' }, { code: 'ZZZZ' }, { code: 'ZZZZ', token: 'x' }]) {
    assert.deepEqual(await guesser.emitWithAck('room:join', guess), { ok: false, reason: 'TRY_LATER' });
  }
  phone.disconnect();
  const { socket: back } = await open();
  assert.equal((await back.emitWithAck('room:join', { code, token })).ok, true);
  clock += 60_000;
  assert.equal((await guesser.emitWithAck('room:join', { code })).ok, true);
});

test('behind a proxy a wrong PIN makes only that visitor wait, and a forged header does not skip it', async (t) => {
  const { open } = await setup(t, { clientIpHeader: HEADER, now: () => 1_000 });
  const ask = async (address: string, pin: string, forged = '') =>
    (await (await open({ [HEADER]: address, 'x-forwarded-for': forged })).socket.emitWithAck('staff:rooms', { pin }))
      .reason;
  assert.equal(await ask('203.0.113.9', 'wrong-pin-000'), 'BAD_PIN');
  assert.equal(await ask('203.0.113.9', staffPin, '198.51.100.7'), 'TRY_LATER');
  assert.equal(await ask('198.51.100.7', staffPin), undefined);
});

test('a connection watches one room: the newest', async (t) => {
  const { server, open } = await setup(t);
  const auth = [];
  for (let i = 0; i < 2; i++) {
    const { code, screenToken } = await (await open()).socket.emitWithAck('room:create', {});
    auth.push({ code, screenToken });
  }
  const { socket } = await open();
  let states = 0;
  socket.on('screen', () => void states++);
  for (const each of auth) assert.equal((await socket.emitWithAck('room:watch', each)).ok, true);
  await pause();
  states = 0;
  await (await open()).socket.emitWithAck('room:join', { code: auth[0]?.code });
  await pause();
  assert.equal(states, 0, 'nothing from the first room');
  await (await open()).socket.emitWithAck('room:join', { code: auth[1]?.code });
  await pause();
  assert.equal(states, 1);
  assert.equal(server.rooms.size, 2);
});

test('without WebSocket a refused page and a closed room are explained too', async (t) => {
  const time = createFakeTime();
  const { open } = await setup(t, {
    now: time.now,
    scheduler: time.scheduler,
    idleRoomMs: 60_000,
    only: { connections: 1 },
  });
  const { socket: screen } = await open({}, 'polling');
  await screen.emitWithAck('room:create', {});
  assert.equal((await open({}, 'polling')).error, 'LIMIT_REACHED');
  const told = new Promise((resolve) => screen.once('expired', () => resolve(true)));
  time.advance(60_000);
  assert.equal(await told, true);
});

test('a room that is opened and never used closes too', async (t) => {
  const time = createFakeTime();
  const { server, open } = await setup(t, { now: time.now, scheduler: time.scheduler, idleRoomMs: 3_600_000 });
  await (await open()).socket.emitWithAck('room:create', {});
  time.advance(3_600_000);
  assert.equal(server.rooms.size, 0);
});

test('a watched room where nothing happens closes after the set time and tells everyone', async (t) => {
  const time = createFakeTime();
  const { server, open } = await setup(t, { now: time.now, scheduler: time.scheduler, idleRoomMs: 3_600_000 });
  const { socket: screen } = await open();
  const { code } = await screen.emitWithAck('room:create', {});
  const { socket: phone } = await open();
  await phone.emitWithAck('room:join', { code });
  await pause();
  const told: string[] = [];
  screen.on('expired', () => told.push('screen'));
  phone.on('expired', () => told.push('phone'));
  time.advance(3_599_999);
  assert.ok(server.rooms.has(code));
  time.advance(1);
  assert.ok(!server.rooms.has(code));
  await pause();
  assert.deepEqual(told.sort(), ['phone', 'screen']);
  assert.deepEqual([screen.connected, phone.connected], [false, false]);
  assert.equal(time.pending, 0);
});

test('every answer carries the security headers, and HTTPS is only demanded on an https address', async (t) => {
  for (const [publicUrl, hsts] of [
    ['https://play.example', 'max-age=31536000'],
    ['http://192.168.1.20:3000', null],
    [null, null],
  ] as const) {
    const { url } = await setup(t, { publicUrl });
    for (const path of [
      '/healthz',
      '/nothing',
      '/socket.io/?EIO=4&transport=polling',
      '/socket.io/?EIO=4&transport=bad',
    ]) {
      const { headers } = await fetch(url + path);
      assert.match(headers.get('content-security-policy') ?? '', /frame-ancestors 'none'/, path);
      assert.equal(headers.get('x-content-type-options'), 'nosniff', path);
      assert.equal(headers.get('referrer-policy'), 'no-referrer', path);
      assert.equal(headers.get('strict-transport-security'), hsts, path);
    }
  }
});

const EVENTS = [
  'room:create',
  'room:watch',
  'room:join',
  'room:next',
  'match:practice',
  'practice:deploy',
  'practice:skip',
  'match:start',
  'match:solo',
  'match:deploy',
  'staff:rooms',
  'staff:pause',
  'staff:reset',
];

function createRandom(seed: number) {
  let state = seed;
  return (max: number) => {
    state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0;
    return Math.floor((state / 2 ** 32) * max); // the low bits of this generator repeat
  };
}

test('no malformed message crashes a handler or gets an unknown answer', async (t) => {
  const errors = t.mock.method(console, 'error', () => {});
  let clock = 1_000;
  const { server, open } = await setup(t, { now: () => (clock += 100) });
  const { socket: screen } = await open();
  const { code, screenToken } = await screen.emitWithAck('room:create', {});
  const seats = [await open(), await open()];
  for (const { socket } of seats) await socket.emitWithAck('room:join', { code });
  await screen.emitWithAck('match:start', { code, screenToken });
  const pick = createRandom(21);
  const junk = [
    null,
    undefined,
    0,
    -1,
    1.5,
    1e308,
    NaN,
    '',
    'ZZZZ',
    '\u0000\u0000\u0000\u0000',
    'ßßßß',
    '💥💥',
    'x'.repeat(200),
    true,
    [],
    {},
    [[]],
    '__proto__',
    { __proto__: null },
    Buffer.from('abcd'),
    new Date().toISOString(),
    { length: 4 },
    code,
    screenToken,
    staffPin,
    1,
    'WALL',
    'CAVE',
  ];
  const valid = {
    code,
    screenToken,
    token: 'x',
    pin: staffPin,
    paused: false,
    waveId: 1,
    counter: 'WALL',
    zone: 'CAVE',
    practiceId: 'x',
  };
  const fields: [string, unknown][] = [...Object.entries(valid), ['__proto__', {}], ['constructor', 1]];
  const any = () => junk[pick(junk.length)];
  const message = () => {
    if (pick(4) === 0) return any();
    const made: [string, unknown][] = [];
    for (const [key, value] of fields) if (pick(5)) made.push([key, pick(3) ? value : any()]);
    return Object.fromEntries(made);
  };
  const { socket } = await open();
  const known = new Set<string>(REASONS);
  const seen = new Set<string>();
  for (let i = 0; i < 4_000; i++) {
    const event = EVENTS[pick(EVENTS.length)] ?? '';
    const from = pick(3) ? socket : (seats[pick(2)]?.socket ?? socket);
    if (!from.connected) continue;
    if (pick(20) === 0) from.emit(event, message(), message());
    const reply = await from.timeout(2_000).emitWithAck(event, message());
    assert.ok(reply.ok === true || known.has(reply.reason), `${event}: ${JSON.stringify(reply)}`);
    seen.add(`${event} ${reply.reason ?? 'ok'}`);
    assert.notEqual(reply.reason, 'SERVER_ERROR', event);
  }
  assert.equal(errors.mock.callCount(), 0);
  for (const event of EVENTS) {
    const past = [...seen].some((line) => line.startsWith(`${event} `) && !/BAD_MESSAGE|SLOW_DOWN/.test(line));
    assert.ok(past, `${event} never got past its schema`);
    assert.ok(event === 'room:create' || event === 'match:solo' || seen.has(`${event} BAD_MESSAGE`), event);
  }
  assert.equal(({} as Record<string, unknown>).code, undefined);
  assert.ok(server.rooms.size > 0);
});
