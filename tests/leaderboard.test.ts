import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { mock, test, type TestContext } from 'node:test';
import { io, type Socket } from 'socket.io-client';
import { CONFIG, createMatch, handOff, type Match, tick } from '../src/server/engine.ts';
import { openLeaderboard } from '../src/server/leaderboard.ts';
import { startServer } from '../src/server/server.ts';
import { ZONES } from '../src/shared/game.ts';
import type { PlayerState, ScreenState } from '../src/shared/protocol.ts';
import { createFakeTime } from './fake-time.ts';

const DAY = Date.parse('2027-01-02T03:04:05Z');
const memory = () => openLeaderboard(':memory:', () => DAY);

function finished(size: number, score: number): Match {
  const m = createMatch(Array.from({ length: size }, (_, i) => `p${i}`), 7, 0);
  tick(m, CONFIG.matchMs);
  m.score = score;
  return m;
}

function tempFile(t: TestContext) {
  const dir = mkdtempSync(join(tmpdir(), 'scores-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return join(dir, 'new-folder', 'scores.db');
}

const rowsIn = (path: string) => {
  const db = new DatabaseSync(path);
  const rows = db.prepare('SELECT * FROM results ORDER BY id').all().map((row) => ({ ...row }));
  db.close();
  return rows;
};

test('a finished match is saved once, however often it is shown', (t) => {
  const path = tempFile(t);
  const board = openLeaderboard(path, () => DAY);
  const match = finished(3, 2_500);
  const first = board.boardFor(match, false);
  assert.equal(board.boardFor(match, false), first);
  board.close();
  board.close();
  const [row, ...others] = rowsIn(path);
  assert.deepEqual(others, []);
  const { match_id, team_name, ...rest } = row ?? {};
  assert.match(String(match_id), /^[0-9a-f-]{36}$/);
  assert.match(String(team_name), /^[A-Z][a-z]+ [A-Z][a-z]+$/);
  assert.deepEqual(rest, {
    id: 1, team_size: 3, mode: 'team', score: 2_500, waves: match.results.length, played_at: '2027-01-02T03:04:05.000Z',
  });
  assert.deepEqual(first, { teamSize: 3, rows: [{ place: 1, team: team_name, score: 2_500, you: true }] });
});

test('running and abandoned matches, and rooms without a match, are never saved', (t) => {
  const path = tempFile(t);
  const board = openLeaderboard(path, () => DAY);
  const running = createMatch(['a', 'b'], 7, 0);
  const abandoned = createMatch(['a', 'b'], 7, 0);
  handOff(abandoned, 'a', 1_000);
  assert.equal(abandoned.phase, 'OVER');
  for (const match of [null, running, abandoned]) assert.equal(board.boardFor(match, false), null);
  board.close();
  assert.deepEqual(rowsIn(path), []);
});

test('a table is ordered by score, an earlier result wins a tie, and a low result keeps its own row', () => {
  const board = memory();
  for (const score of [300, 500, 100, 400, 500]) board.boardFor(finished(2, score), false);
  const high = board.boardFor(finished(2, 450), false);
  assert.deepEqual(high?.rows.map(({ score, you }) => [score, you]), [
    [500, false], [500, false], [450, true], [400, false], [300, false],
  ]);
  const tied = board.boardFor(finished(2, 500), false);
  assert.deepEqual(tied?.rows.map(({ place, you }) => [place, you]), [
    [1, false], [2, false], [3, true], [4, false], [5, false],
  ]);
  const low = board.boardFor(finished(2, 0), false);
  assert.deepEqual(low?.rows.map(({ place, score, you }) => [place, score, you]), [
    [1, 500, false], [2, 500, false], [3, 500, false], [4, 450, false], [8, 0, true],
  ]);
  assert.equal(board.boardFor(finished(2, 0), false)?.rows.at(-1)?.place, 9);
  board.close();
});

test('every team size and solo has its own table, and a score of 0 is never the best one', () => {
  const board = memory();
  for (const size of [2, 3, 4, 5]) board.boardFor(finished(size, size * 100), false);
  board.boardFor(finished(3, 9_000), true);
  assert.deepEqual(board.best()?.map(({ teamSize, rows }) => [teamSize, rows[0]?.score]), [
    [2, 200], [3, 300], [4, 400], [5, 500], [1, 9_000],
  ]);
  board.close();
  const empty = memory();
  empty.boardFor(finished(2, 0), false);
  assert.deepEqual(empty.best()?.map(({ rows }) => rows), [[], [], [], [], []]);
  empty.close();
});

test('a player who left still counts for the team size', () => {
  const board = memory();
  const match = createMatch(['a', 'b', 'c'], 7, 0);
  handOff(match, 'a', 1_000);
  tick(match, CONFIG.matchMs);
  assert.equal(board.boardFor(match, false)?.teamSize, 3);
  board.close();
});

async function play(databasePath: string, players = 2) {
  const time = createFakeTime();
  const server = await startServer({
    port: 0, staffPin: 'test-pin-4821', now: time.now, scheduler: time.scheduler, databasePath,
  });
  const sockets: Socket[] = [];
  const open = async () => {
    const socket = io(`http://127.0.0.1:${server.port}`, { transports: ['websocket'], reconnection: false });
    sockets.push(socket);
    await new Promise<void>((resolve) => socket.once('connect', () => resolve()));
    return socket;
  };
  const screens: ScreenState[] = [];
  const phones: PlayerState[] = [];
  const screen = await open();
  screen.on('screen', (state) => screens.push(state));
  const created = await screen.emitWithAck('room:create', {});
  const { code, screenToken } = created;
  for (let i = 0; i < players; i++) {
    const phone = await open();
    phone.on('player', (state) => phones.push(state));
    await phone.emitWithAck('room:join', { code });
  }
  const seen = async <T>(states: T[], fits: (state: T) => boolean) => {
    for (let i = 0; i < 200; i++) {
      const last = states.at(-1);
      if (last && fits(last)) return last;
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    throw new Error('the expected state never arrived');
  };
  const send = (event: string) => screen.emitWithAck(event, { code, screenToken });
  const close = async () => {
    for (const socket of sockets) socket.disconnect();
    await server.close();
  };
  return { time, server, room: server.rooms.get(code), created, screens, phones, open, seen, send, close };
}

test('scores reach the lobby and the debrief, and are still there after a restart', async (t) => {
  const path = tempFile(t);
  const first = await play(path);
  assert.deepEqual(first.created.best.map((b: { rows: unknown[] }) => b.rows.length), [0, 0, 0, 0, 0]);
  await first.send('match:start');
  const running = await first.seen(first.screens, ({ match }) => match?.phase === 'RUNNING');
  assert.deepEqual([running.board, running.best], [null, null]);
  assert.ok(first.room?.match);
  first.room.match.score = 4_200;
  first.time.advance(CONFIG.matchMs);
  const over = await first.seen(first.screens, ({ match }) => match?.phase === 'OVER');
  const team = over.board?.rows[0]?.team;
  assert.deepEqual(over.board, { teamSize: 2, rows: [{ place: 1, team, score: 4_200, you: true }] });
  const phone = await first.seen(first.phones, ({ match }) => match?.phase === 'OVER');
  assert.deepEqual(phone.board, over.board);
  await first.send('room:next');
  const lobby = await first.seen(first.screens, ({ match }) => match === null);
  assert.deepEqual([lobby.board, lobby.best?.[0]?.rows[0]?.team], [null, team]);
  await first.close();

  const second = await play(path);
  assert.deepEqual(second.created.best[0].rows, [{ place: 1, team, score: 4_200, you: false }]);
  await second.close();
  assert.equal(rowsIn(path).length, 1);
});

test('practice and a match that staff reset are not saved, and a solo match goes to its own table', async (t) => {
  const path = tempFile(t);
  const game = await play(path);
  await game.send('match:practice');
  await game.seen(game.screens, ({ practice }) => practice !== null);
  await game.send('match:start');
  await game.seen(game.screens, ({ match }) => match !== null);
  const staff = await game.open();
  const reset = { pin: 'test-pin-4821', code: game.room?.code };
  assert.deepEqual(await staff.emitWithAck('staff:reset', reset), { ok: true });
  await game.seen(game.screens, ({ match }) => match === null);
  game.time.advance(CONFIG.matchMs);
  assert.deepEqual(rowsIn(path), []);

  const human = await game.open();
  const states: PlayerState[] = [];
  human.on('player', (state) => states.push(state));
  await human.emitWithAck('match:solo', {});
  game.time.advance(CONFIG.matchMs);
  const over = await game.seen(states, ({ match }) => match?.phase === 'OVER');
  assert.equal(over.board?.teamSize, 1);
  assert.deepEqual(rowsIn(path).map(({ mode, team_size }) => [mode, team_size]), [['solo', 1]]);
  await game.close();
});

test('a rematch asked for in the same turn as the last tap does not lose the result', async () => {
  const game = await play(':memory:');
  const human = await game.open();
  const { code } = await human.emitWithAck('match:solo', {});
  const match = game.server.rooms.get(code)?.match;
  assert.ok(match);
  Object.assign(match, { shields: 1, score: 1_550 });
  const { id: waveId, answer } = match.wave;
  const zone = ZONES.find((other) => other !== answer.zone);
  const lastTap = human.emitWithAck('match:deploy', { waveId, counter: answer.counter, zone });
  const [tap, rematch] = await Promise.all([lastTap, human.emitWithAck('match:solo', {})]);
  assert.deepEqual([tap.ok, rematch.ok, match.phase], [true, true, 'OVER']);
  const { best } = await (await game.open()).emitWithAck('room:create', {});
  assert.equal(best.at(-1).rows[0]?.score, 1_550);
  await game.close();
});

test('a new best score reaches a lobby that is already open, and a lower one sends nothing there', async () => {
  const game = await play(':memory:');
  const other = await game.open();
  const states: ScreenState[] = [];
  other.on('screen', (state) => states.push(state));
  const { code } = await other.emitWithAck('room:create', {});
  const touched = game.server.rooms.get(code)?.touchedAt;
  for (const score of [4_200, 300]) {
    await game.send('match:start');
    assert.ok(game.room?.match);
    game.room.match.score = score;
    game.time.advance(CONFIG.matchMs);
    await game.seen(game.screens, ({ match }) => match?.phase === 'OVER');
    await game.seen(states, ({ best }) => best?.[0]?.rows[0]?.score === 4_200);
  }
  await other.emitWithAck('room:create', {});
  assert.equal(states.length, 1);
  assert.equal(game.server.rooms.get(code)?.touchedAt, touched);
  await game.close();
});

test('a database that opens but cannot be used is closed again', (t) => {
  const errors = mock.method(console, 'error', () => {});
  const closed = mock.method(DatabaseSync.prototype, 'close');
  t.after(() => mock.restoreAll());
  const path = join(tempFile(t), '..', '..', 'other.db');
  const db = new DatabaseSync(path);
  db.exec('CREATE TABLE results (x TEXT)');
  db.close();
  closed.mock.resetCalls();
  assert.equal(openLeaderboard(path, () => DAY).best(), null);
  assert.equal(errors.mock.callCount(), 1);
  assert.equal(closed.mock.callCount(), 1);
});

test('a match finishes without a leaderboard when the database cannot open or stops working', async (t) => {
  const errors = mock.method(console, 'error', () => {});
  t.after(() => errors.mock.restore());
  const path = tempFile(t);
  const breakIt = () => {
    const db = new DatabaseSync(path);
    db.exec('DROP TABLE results');
    db.close();
  };
  for (const [file, before, failure] of [
    [tmpdir(), () => {}, /leaderboard_off/],
    [path, breakIt, /result_not_saved/],
  ] as const) {
    errors.mock.resetCalls();
    const game = await play(file);
    before();
    await game.send('match:start');
    game.time.advance(CONFIG.matchMs);
    const over = await game.seen(game.screens, ({ match }) => match?.phase === 'OVER');
    assert.ok(over.match?.debrief?.length);
    assert.equal(over.board, null);
    assert.equal(errors.mock.callCount(), 1);
    assert.match(String(errors.mock.calls[0]?.arguments[0]), failure);
    assert.deepEqual(await game.send('room:next'), { ok: true });
    await game.close();
  }
});
