import assert from 'node:assert/strict';
import { test } from 'node:test';
import { io, type Socket } from 'socket.io-client';
import { CONFIG, createMatch, deploy, handOff, type Match, publicView, tick } from '../src/server/engine.ts';
import { startServer } from '../src/server/server.ts';
import { type WaveResult, ZONES } from '../src/shared/game.ts';
import type { ScreenState } from '../src/shared/protocol.ts';
import { createFakeTime } from './fake-time.ts';

const owner = (m: Match) => m.players.find((p) => m.kits[p]?.includes(m.wave.answer.counter)) ?? '';
const solve = (m: Match, now: number) => deploy(m, owner(m), { waveId: m.wave.id, ...m.wave.answer }, now);
const miss = (m: Match, now: number) => {
  const zone = ZONES.find((z) => z !== m.wave.answer.zone) ?? 'CAVE';
  deploy(m, owner(m), { waveId: m.wave.id, counter: m.wave.answer.counter, zone }, now);
};

test('a debrief can show every outcome, and its score and picks follow from the wave results', () => {
  const endings: [WaveResult['outcome'], (m: Match) => void][] = [
    [
      'TIME_UP',
      (m) => {
        for (let at = 10_000; at < CONFIG.matchMs; at += 10_000) solve(m, at);
        tick(m, CONFIG.matchMs);
      },
    ],
    ['EXPIRED', (m) => void tick(m, CONFIG.matchMs)],
    [
      'FAILED',
      (m) => {
        for (const at of [3_000, 6_000, 9_000]) miss(m, at);
      },
    ],
    [
      'ABANDONED',
      (m) => {
        for (const p of [...m.players]) handOff(m, p, 9_000);
      },
    ],
  ];
  const seen = new Set<string>();
  for (const [ending, play] of endings) {
    const m = createMatch(['p1', 'p2', 'p3'], 7, 0);
    solve(m, 1_000);
    play(m);
    const { debrief, score, phase } = publicView(m, CONFIG.matchMs);
    assert.ok(debrief);
    assert.equal(phase, 'OVER', ending);
    assert.equal(debrief.at(-1)?.outcome, ending);
    for (const { outcome } of debrief) seen.add(outcome);
    const solved = debrief.filter(({ outcome }) => outcome === 'SOLVED');
    const points = solved.map(({ tookMs }) => 1000 + Math.max(0, Math.round((CONFIG.waveMaxMs - tookMs) / 40)));
    assert.equal(
      score,
      points.reduce((sum, value) => sum + value, 0),
      ending,
    );
    assert.ok(debrief.flatMap(({ misses }) => misses).length <= CONFIG.shields, 'the screen has room for every pick');
  }
  assert.deepEqual([...seen].sort(), ['ABANDONED', 'EXPIRED', 'FAILED', 'SOLVED', 'TIME_UP']);
});

test('names stay in the debrief after every player has left, and Next team opens the same room again', async () => {
  const time = createFakeTime();
  const server = await startServer({ port: 0, staffPin: 'test-pin-4821', now: time.now, scheduler: time.scheduler });
  const sockets: Socket[] = [];
  const pause = () => new Promise((resolve) => setTimeout(resolve, 80));
  const open = async () => {
    const socket = io(`http://127.0.0.1:${server.port}`, { transports: ['websocket'], reconnection: false });
    sockets.push(socket);
    await new Promise<void>((resolve) => socket.once('connect', () => resolve()));
    return socket;
  };
  try {
    const screen = await open();
    const frames: ScreenState[] = [];
    screen.on('screen', (frame) => frames.push(frame));
    const { code, screenToken } = await screen.emitWithAck('room:create', {});
    const phones = [await open(), await open()];
    for (const phone of phones) await phone.emitWithAck('room:join', { code });
    await screen.emitWithAck('match:start', { code, screenToken });
    const room = server.rooms.get(code);
    assert.ok(room?.match);
    const names = Object.fromEntries(room.seats.map(({ id, name }) => [id, name]));
    miss(room.match, time.now());
    time.advance(CONFIG.matchMs);
    for (const phone of phones) phone.disconnect();
    await pause();
    time.advance(60_000);
    await pause();
    const last = frames.at(-1);
    assert.deepEqual([last?.lobby, last?.match?.phase], [[], 'OVER']);
    assert.deepEqual(last?.match?.callsigns, names);
    const by = last?.match?.debrief?.[0]?.misses[0]?.by ?? '';
    assert.ok(names[by], 'the wrong pick still has a name');

    const late = await open();
    assert.equal((await late.emitWithAck('room:join', { code })).reason, 'WAIT_FOR_NEXT_TEAM');
    assert.deepEqual(await screen.emitWithAck('room:next', { code, screenToken }), { ok: true });
    assert.equal((await late.emitWithAck('room:join', { code })).ok, true);
    await pause();
    assert.deepEqual([frames.at(-1)?.match, frames.at(-1)?.lobby.length], [null, 1]);
  } finally {
    for (const socket of sockets) socket.disconnect();
    await server.close();
  }
});
