import assert from 'node:assert/strict';
import { test } from 'node:test';
import { io, type Socket } from 'socket.io-client';
import { BOTS, chatOf, createBots, nextPostAt, planPosts, postDue } from '../src/server/bots.ts';
import { createMatch, deploy, handOff } from '../src/server/engine.ts';
import { MAX_ROOMS } from '../src/server/rooms.ts';
import { startServer } from '../src/server/server.ts';
import type { PlayerState } from '../src/shared/protocol.ts';
import { createFakeTime } from './fake-time.ts';

const solo = (seed: number) => createMatch(['human', ...Object.keys(BOTS)], seed, 0, ['human']);

test('each bot reads out exactly its own clues, 1.5 to 3 s into every wave', () => {
  for (let seed = 0; seed < 300; seed += 1) {
    const m = solo(seed);
    const bots = createBots();
    for (let wave = 1; wave <= 7; wave += 1) {
      const start = m.wave.startedAt;
      planPosts(bots, m);
      assert.equal(postDue(bots, start + 1_499), false);
      assert.deepEqual(chatOf(bots, m), []);
      postDue(bots, start + 3_000);
      const chat = chatOf(bots, m);
      for (const by of Object.keys(BOTS)) {
        const said = chat.filter((post) => post.by === by).map((post) => post.fragment);
        assert.deepEqual(said, m.wave.fragments[by]);
      }
      assert.equal(nextPostAt(bots), null);
      deploy(m, 'human', { waveId: m.wave.id, ...m.wave.answer }, start + 3_000);
    }
  }
});

test('a new wave, a finished match and a stopped match each drop the posts still waiting', () => {
  const m = solo(5);
  const bots = createBots();
  planPosts(bots, m);
  deploy(m, 'human', { waveId: 1, ...m.wave.answer }, 10);
  postDue(bots, 3_000);
  assert.deepEqual(chatOf(bots, m), [], 'words about an old wave are never shown in the next');
  planPosts(bots, m);
  assert.equal(bots.posted, 0);
  assert.ok(bots.posts.every(({ at }) => at >= 1_510));
  handOff(m, 'human', 20);
  planPosts(bots, m);
  assert.equal(nextPostAt(bots), null);
  planPosts(bots, solo(6));
  planPosts(bots, null);
  assert.equal(nextPostAt(bots), null);
});

const pause = (ms = 60) => new Promise((resolve) => setTimeout(resolve, ms));

async function withServer(run: (harness: Awaited<ReturnType<typeof setup>>) => Promise<void>) {
  const harness = await setup();
  try {
    await run(harness);
  } finally {
    await harness.stop();
  }
}

async function setup() {
  const time = createFakeTime();
  const pin = 'test-pin-4821';
  const server = await startServer({ port: 0, staffPin: pin, now: time.now, scheduler: time.scheduler });
  const sockets: Socket[] = [];
  const open = async () => {
    const socket = io(`http://127.0.0.1:${server.port}`, { transports: ['websocket'], reconnection: false });
    sockets.push(socket);
    await new Promise<void>((resolve) => socket.once('connect', () => resolve()));
    const frames: PlayerState[] = [];
    socket.on('player', (frame) => frames.push(frame));
    return { socket, frames };
  };
  const play = async () => {
    const phone = await open();
    const { ok, code, token } = await phone.socket.emitWithAck('match:solo', {});
    assert.equal(ok, true);
    const room = server.rooms.get(code);
    assert.ok(room?.match && room.bots);
    return { ...phone, code, token, room, match: room.match, id: room.seats[0]?.id ?? '' };
  };
  const stop = async () => {
    for (const socket of sockets) socket.disconnect();
    await server.close();
  };
  return { time, pin, rooms: server.rooms, open, play, stop };
}

test('one message starts a match with every button and two bots that hold none', () =>
  withServer(async ({ play }) => {
    const { id, match, frames, room } = await play();
    await pause();
    assert.deepEqual(match.players, [id, 'bot1', 'bot2']);
    assert.deepEqual([match.kits[id]?.length, match.kits.bot1, match.kits.bot2], [4, [], []]);
    assert.deepEqual(match.callsigns, { [id]: room.seats[0]?.name, bot1: 'Radar', bot2: 'Relay' });
    assert.deepEqual([frames.at(-1)?.chat, frames.at(-1)?.match?.kit.length], [[], 4]);
  }));

test('the bots post on the injected clock, and a solve cancels what they had not said yet', () =>
  withServer(async ({ time, play }) => {
    const { socket, frames, match } = await play();
    time.advance(1_499);
    await pause();
    assert.deepEqual(frames.at(-1)?.chat, []);
    const first = match.wave;
    await socket.emitWithAck('match:deploy', { waveId: 1, ...first.answer });
    assert.equal(time.pending, 1, 'one timer for the room, whatever the bots plan');
    time.advance(1_499);
    await pause();
    assert.deepEqual(frames.at(-1)?.chat, [], 'the posts of wave 1 never arrive');
    time.advance(1_501);
    await pause();
    const said = frames.at(-1)?.chat ?? [];
    const held = [...(match.wave.fragments.bot1 ?? []), ...(match.wave.fragments.bot2 ?? [])];
    assert.equal(frames.at(-1)?.match?.waveId, 2);
    assert.equal(said.length, held.length);
    for (const { by, fragment } of said) {
      assert.ok(match.wave.fragments[by]?.some((clue) => JSON.stringify(clue) === JSON.stringify(fragment)));
    }
    assert.doesNotMatch(JSON.stringify(frames.map((frame) => frame.chat)), /answer|rngState|decoy|jammed/);
  }));

test('when the human is gone for 8 s the match ends, the bots get no button and the room is removed', () =>
  withServer(async ({ time, rooms, open, play }) => {
    const { socket, code, token, match } = await play();
    socket.disconnect();
    await pause();
    time.advance(7_999);
    assert.equal(match.phase, 'RUNNING');
    time.advance(1);
    assert.deepEqual([match.phase, match.results.at(-1)?.outcome], ['OVER', 'ABANDONED']);
    assert.deepEqual([match.kits.bot1, match.kits.bot2], [[], []]);
    const back = await open();
    assert.equal((await back.socket.emitWithAck('room:join', { code, token })).ok, true);
    await pause();
    assert.equal(back.frames.at(-1)?.match?.phase, 'OVER');
    back.socket.disconnect();
    await pause();
    time.advance(30_000);
    assert.equal(rooms.size, 0);
    assert.equal(time.pending, 0, 'no timer outlives the room');
  }));

test('a phone back within 8 s goes on with the same match and what was said', () =>
  withServer(async ({ time, open, play }) => {
    const { socket, code, token, match } = await play();
    time.advance(3_000);
    socket.disconnect();
    await pause();
    time.advance(5_000);
    const back = await open();
    assert.equal((await back.socket.emitWithAck('room:join', { code, token })).ok, true);
    await pause();
    const state = back.frames.at(-1);
    assert.deepEqual([state?.match?.phase, state?.match?.waveId], ['RUNNING', match.wave.id]);
    assert.ok(state?.chat?.length);
  }));

test('a solo room is private: no one else can join it, during or after the match or after a staff reset', () =>
  withServer(async ({ pin, open, play }) => {
    const { code, room } = await play();
    const { socket } = await open();
    const gone = { ok: false, reason: 'NOT_FOUND' };
    assert.deepEqual(await socket.emitWithAck('room:join', { code }), gone);
    assert.deepEqual(await socket.emitWithAck('staff:reset', { pin, code }), { ok: true });
    assert.equal(room.match, null);
    assert.deepEqual(await socket.emitWithAck('room:join', { code }), gone);
    assert.equal(room.seats.length, 1);
  }));

test('a rematch is a new match in the same room, and only once the match is over', () =>
  withServer(async ({ time, rooms, play }) => {
    const { socket, room, match, code, token, frames } = await play();
    assert.deepEqual(await socket.emitWithAck('match:solo', {}), { ok: false, reason: 'ALREADY_RUNNING' });
    time.advance(75_000);
    assert.equal(match.phase, 'OVER');
    assert.equal(time.pending, 0);
    await pause();
    assert.deepEqual(frames.at(-1)?.chat, []);
    assert.deepEqual(await socket.emitWithAck('match:solo', {}), { ok: true, code, token });
    assert.notEqual(room.match, match);
    assert.deepEqual([rooms.size, room.match?.score, room.match?.shields], [1, 0, 3]);
    time.advance(3_000);
    await pause();
    assert.ok(frames.at(-1)?.chat?.length, 'the bots talk again');
  }));

test('a phone in a team room cannot start solo there, its chat is null, and a full server says so', () =>
  withServer(async ({ rooms, open }) => {
    const { socket: screen } = await open();
    const { code } = await screen.emitWithAck('room:create', {});
    const { socket, frames } = await open();
    await socket.emitWithAck('room:join', { code });
    assert.deepEqual(await socket.emitWithAck('match:solo', {}), { ok: false, reason: 'ALREADY_JOINED' });
    await pause();
    assert.equal(frames.at(-1)?.chat, null);
    const room = rooms.get(code);
    assert.ok(room);
    for (let i = rooms.size; i < MAX_ROOMS; i += 1) rooms.set(`#${i}`, { ...room, code: `#${i}` });
    const { socket: late } = await open();
    assert.deepEqual(await late.emitWithAck('match:solo', {}), { ok: false, reason: 'SERVER_FULL' });
  }));
