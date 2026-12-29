import assert from 'node:assert/strict';
import { test } from 'node:test';
import { io, type Socket } from 'socket.io-client';
import { startServer } from '../src/server/server.ts';
import { COUNTERS } from '../src/shared/game.ts';
import { createFakeTime } from './fake-time.ts';

const MATCH_MS = 75_000;
const DROP_AFTER_MS = 8_000;

async function setup() {
  const time = createFakeTime();
  const server = await startServer({ port: 0, staffPin: 'test-pin-4821', now: time.now, scheduler: time.scheduler });
  const sockets: Socket[] = [];
  const open = async () => {
    const socket = io(`http://127.0.0.1:${server.port}`, { transports: ['websocket'], reconnection: false });
    sockets.push(socket);
    await new Promise<void>((resolve) => socket.once('connect', () => resolve()));
    return socket;
  };
  const screen = await open();
  const { code, screenToken } = await screen.emitWithAck('room:create', {});
  const room = server.rooms.get(code);
  assert.ok(room);
  const join = async (token?: string) => {
    const socket = await open();
    const reply = await socket.emitWithAck('room:join', token ? { code, token } : { code });
    assert.equal(reply.ok, true);
    return { socket, token: reply.token as string };
  };
  const press = async (event: 'match:start' | 'room:next') => {
    assert.equal((await screen.emitWithAck(event, { code, screenToken })).ok, true);
  };
  const leave = async (phones: { socket: Socket }[]) => {
    const gone = () => room.seats.filter((seat) => seat.goneAt !== null).length;
    const before = gone();
    for (const { socket } of phones) socket.disconnect();
    while (gone() < before + phones.length) await new Promise((resolve) => setTimeout(resolve, 5));
  };
  const stop = async () => {
    for (const socket of sockets) socket.disconnect();
    await server.close();
  };
  return { time, server, room, join, press, leave, stop };
}

test('ten matches in a row leave nothing behind', async () => {
  const { time, server, room, join, press, stop } = await setup();
  try {
    for (let played = 1; played <= 10; played++) {
      await join();
      await join();
      await press('match:start');
      time.advance(MATCH_MS);
      assert.equal(room.match?.phase, 'OVER');
      await press('room:next');
      assert.deepEqual([room.seats.length, room.match, room.practice], [0, null, null]);
      assert.deepEqual([server.rooms.size, time.pending], [1, 0], `after match ${played}`);
    }
  } finally {
    await stop();
  }
});

test('two players who drop at once lose nothing for the team, and both are dealt back in', async () => {
  const { time, room, join, press, leave, stop } = await setup();
  try {
    const phones = [await join(), await join(), await join(), await join()];
    await press('match:start');
    const { match } = room;
    assert.ok(match);
    const pair = phones.slice(0, 2);
    await leave(pair);
    time.advance(DROP_AFTER_MS);
    assert.equal(match.phase, 'RUNNING');
    assert.equal(match.players.length, 2);
    assert.deepEqual(new Set(match.players.flatMap((id) => match.kits[id])), new Set(COUNTERS));

    for (const { token } of pair) await join(token);
    assert.equal(match.rejoining.length, 2);
    time.advance(match.wave.deadline - time.now());
    assert.equal(match.players.length, 4);
    for (const id of match.players) assert.ok(match.kits[id]?.length, `${id} has a button`);
  } finally {
    await stop();
  }
});

test('when everyone drops the match ends, and those who return see the result', async () => {
  const { time, room, join, press, leave, stop } = await setup();
  try {
    const phones = [await join(), await join(), await join()];
    await press('match:start');
    await leave(phones);
    time.advance(DROP_AFTER_MS);
    assert.equal(room.match?.phase, 'OVER');
    assert.equal(room.match.results.at(-1)?.outcome, 'ABANDONED');
    await join(phones[0]?.token);
    assert.equal(room.seats[0]?.goneAt, null);
  } finally {
    await stop();
  }
});
