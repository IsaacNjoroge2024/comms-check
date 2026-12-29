import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import type { Socket } from 'socket.io-client';
import {
  REASONS,
  type Ack, type Board, type BoardRow,
  type ChatPost, type ClientToServerEvents, type PlayerMatch, type PlayerPractice, type PlayerState, type PublicMatch,
  type PublicPractice, type ScreenState, type StaffRoom,
  type ServerToClientEvents,
} from '../src/shared/protocol.ts';
import type { WaveResult } from '../src/shared/game.ts';
import { Deploy, Join, Pause, Reset, Watch } from '../src/shared/schemas.ts';

test('every schema that carries a room code upper-cases it', () => {
  assert.equal(Join.parse({ code: 'ab3d' }).code, 'AB3D');
  assert.equal(Watch.parse({ code: 'ab3d', screenToken: 't' }).code, 'AB3D');
  assert.equal(Reset.parse({ code: 'ab3d', pin: 'p' }).code, 'AB3D');
  assert.equal(Pause.parse({ code: 'ab3d', pin: 'p', paused: true }).code, 'AB3D');
  assert.equal(Join.safeParse({ code: 'abc' }).success, false);
});

test('deploy accepts only known counters and zones', () => {
  assert.equal(Deploy.safeParse({ waveId: 1, counter: 'WALL', zone: 'CAVE' }).success, true);
  assert.equal(Deploy.safeParse({ waveId: 1, counter: 'LASER', zone: 'CAVE' }).success, false);
  assert.equal(Deploy.safeParse({ waveId: 1, counter: 'WALL', zone: 'MOON' }).success, false);
  assert.equal(Deploy.safeParse({ waveId: 0, counter: 'WALL', zone: 'CAVE' }).success, false);
});

test('reason codes are unique upper-case words', () => {
  assert.equal(new Set(REASONS).size, REASONS.length);
  for (const reason of REASONS) assert.match(reason, /^[A-Z_]+$/);
});

test('shared files never import server code, and the browser-safe ones never load zod', () => {
  const dir = new URL('../src/shared/', import.meta.url);
  const source = (file: string) => readFileSync(new URL(file, dir), 'utf8');
  const files = readdirSync(dir).filter((file) => file.endsWith('.ts'));
  assert.ok(files.includes('protocol.ts') && files.includes('schemas.ts') && files.includes('game.ts'));
  for (const file of files) assert.doesNotMatch(source(file), /from ['"][^'"]*server/, file);
  for (const file of ['protocol.ts', 'game.ts']) {
    assert.doesNotMatch(source(file), /^import (?!type)[^\n]*from 'zod'/m, file);
  }
});

test('a wrong event name or payload type fails typecheck', () => {
  const check = async (socket: Socket<ServerToClientEvents, ClientToServerEvents>) => {
    // @ts-expect-error unknown event name
    socket.emit('room:joim', { code: 'ABCD' }, () => {});
    // @ts-expect-error LASER is not a counter
    socket.emit('match:deploy', { waveId: 1, counter: 'LASER', zone: 'TOWER' }, () => {});
    // @ts-expect-error screenToken is missing
    socket.emit('match:start', { code: 'ABCD' }, () => {});
    // @ts-expect-error the server never sends this event
    socket.on('scren', () => {});
    socket.on('replaced', () => {});

    const reply = await socket.emitWithAck('room:join', { code: 'ABCD' });
    if (reply.ok) assert.equal(typeof reply.token, 'string');
    else assert.ok(REASONS.includes(reply.reason));
    // @ts-expect-error a token exists only when ok is true
    assert.equal(reply.token, undefined);

    // @ts-expect-error NOPE is not a reason code
    const bad: Ack = { ok: false, reason: 'NOPE' };
    return bad;
  };
  assert.equal(typeof check, 'function');
});

test('no public type has a field that could hold the live answer or the seed', () => {
  type Secret = 'answer' | 'decoyZone' | 'rngState' | 'wave' | 'kits' | 'seed';
  type States = ScreenState | PlayerState | StaffRoom | Board | BoardRow;
  type Views = PublicMatch | PlayerMatch | PublicPractice | PlayerPractice | ChatPost | States;
  type Fields = Views extends infer View ? (View extends unknown ? keyof View : never) : never;
  const clean: [Extract<Fields, Secret>] extends [never] ? true : false = true;
  assert.equal(clean, true);
  const closedOnly: 'answer' extends keyof WaveResult ? true : false = true;
  assert.equal(closedOnly, true);
});
