import { randomInt, randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { Board } from '../shared/protocol.ts';
import type { Match } from './engine.ts';
import { log } from './log.ts';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS results (
  id INTEGER PRIMARY KEY,
  match_id TEXT NOT NULL UNIQUE,
  team_name TEXT NOT NULL,
  team_size INTEGER NOT NULL,
  mode TEXT NOT NULL CHECK (mode IN ('team','solo')),
  score INTEGER NOT NULL,
  waves INTEGER NOT NULL,
  played_at TEXT NOT NULL
) STRICT;
CREATE INDEX IF NOT EXISTS top ON results (mode, team_size, score DESC);
`;

const TEAM_SIZES = [2, 3, 4, 5, 1]; // 1 is solo
const TOP_ROWS = 5;
const BUSY_WAIT_MS = 250;

const FIRST = [
  'Amber', 'Brave', 'Bright', 'Calm', 'Clever', 'Cosmic', 'Golden', 'Happy', 'Jolly', 'Lucky',
  'Mighty', 'Neon', 'Quick', 'Rapid', 'Silver', 'Solar', 'Steady', 'Swift', 'Turbo', 'Vivid',
] as const;
const SECOND = [
  'Badgers', 'Beacons', 'Beavers', 'Dolphins', 'Foxes', 'Geckos', 'Herons', 'Koalas', 'Lanterns', 'Magpies',
  'Meteors', 'Otters', 'Owls', 'Pandas', 'Parrots', 'Penguins', 'Puffins', 'Rockets', 'Signals', 'Turtles',
] as const;

const teamName = () => `${FIRST[randomInt(FIRST.length)]} ${SECOND[randomInt(SECOND.length)]}`;

export interface Leaderboard {
  /** Saves a finished match the first time it is asked about it. Null if there is nothing to show. */
  boardFor(match: Match | null, solo: boolean): Board | null;
  best(): Board[] | null;
  close(): void;
}

const NO_LEADERBOARD: Leaderboard = { boardFor: () => null, best: () => null, close: () => {} };

/** Never throws: without a working database the game runs without a leaderboard. */
export function openLeaderboard(path: string, now: () => number): Leaderboard {
  let db: DatabaseSync | undefined;
  try {
    mkdirSync(dirname(path), { recursive: true });
    db = new DatabaseSync(path, { timeout: BUSY_WAIT_MS });
    return createLeaderboard(db, now);
  } catch (error) {
    db?.close();
    log('error', 'leaderboard_off', { path }, error);
    return NO_LEADERBOARD;
  }
}

function createLeaderboard(db: DatabaseSync, now: () => number): Leaderboard {
  db.exec('PRAGMA journal_mode = WAL');
  db.exec(SCHEMA);
  const insert = db.prepare(`
    INSERT INTO results (match_id, team_name, team_size, mode, score, waves, played_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  const selectTop = db.prepare(`
    SELECT id, team_name, score FROM results
    WHERE mode = ? AND team_size = ? AND score > 0
    ORDER BY score DESC, id LIMIT ?
  `);
  const countAhead = db.prepare(`
    SELECT COUNT(*) AS ahead FROM results
    WHERE mode = ? AND team_size = ? AND (score > ? OR (score = ? AND id < ?))
  `);

  const modeOf = (teamSize: number) => (teamSize === 1 ? 'solo' : 'team');

  const top = (teamSize: number, limit: number, mine?: number | bigint) =>
    selectTop.all(modeOf(teamSize), teamSize, limit).map(({ id, team_name, score }, i) => ({
      place: i + 1,
      team: String(team_name),
      score: Number(score),
      you: id === mine,
    }));

  const readBest = () => TEAM_SIZES.map((teamSize) => ({ teamSize, rows: top(teamSize, 1) }));

  function save({ callsigns, score, results }: Match, solo: boolean): Board {
    const teamSize = solo ? 1 : Object.keys(callsigns).length;
    const mode = modeOf(teamSize);
    const team = teamName();
    const playedAt = new Date(now()).toISOString();
    const { lastInsertRowid: id } = insert.run(randomUUID(), team, teamSize, mode, score, results.length, playedAt);
    const rows = top(teamSize, TOP_ROWS, id);
    if (rows[0]?.you) best = readBest();
    if (rows.some(({ you }) => you)) return { teamSize, rows };
    const place = Number(countAhead.get(mode, teamSize, score, score, id)?.ahead) + 1;
    return { teamSize, rows: [...rows.slice(0, TOP_ROWS - 1), { place, team, score, you: true }] };
  }

  let best = readBest();
  const boards = new WeakMap<Match, Board | null>();

  return {
    boardFor(match, solo) {
      if (match?.phase !== 'OVER' || match.results.at(-1)?.outcome === 'ABANDONED') return null;
      const known = boards.get(match);
      if (known !== undefined) return known;
      boards.set(match, null);
      try {
        boards.set(match, save(match, solo));
      } catch (error) {
        log('error', 'result_not_saved', {}, error);
      }
      return boards.get(match) ?? null;
    },
    best: () => best,
    close() {
      if (db.isOpen) db.close();
    },
  };
}
