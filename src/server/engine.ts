// Comms Check game rules. Pure logic: no sockets, no timers, no Date.now().
// The caller passes `now` (ms), which makes every rule testable.
import {
  COUNTERS, SHAPES, ZONES,
  type Counter, type Fragment, type Miss, type PracticeMiss, type Shape, type Signal, type WaveResult, type Zone,
} from '../shared/game.ts';
import type { PlayerMatch, PlayerPractice, PublicMatch, PublicPractice } from '../shared/protocol.ts';

export { COUNTERS, SHAPES, ZONES };
export type { Counter, Fragment, Miss, Shape, Signal, WaveResult, Zone };

export const CONFIG = {
  matchMs: 75_000,
  waveMaxMs: 22_000,
  shields: 3,
  lockoutMs: 2_000,
  decoyFromWave: 3,
  jamFromWave: 5,
};

export interface Wave {
  id: number;
  startedAt: number;
  deadline: number;
  answer: { zone: Zone; counter: Counter };
  decoyZone: Zone | null;
  jammed: string | null;
  fragments: Record<string, Fragment[]>;
}

export interface Match {
  players: string[];
  kits: Record<string, Counter[]>;
  rngState: number;
  phase: 'RUNNING' | 'OVER';
  startedAt: number;
  endsAt: number;
  pausedAt: number | null;
  shields: number;
  score: number;
  lockedUntil: number;
  wave: Wave;
  misses: { by: string; kind: Miss }[];
  results: WaveResult[];
  rejoining: string[];
  callsigns: Record<string, string>;
}

type Table = Pick<Match, 'players' | 'kits' | 'wave'>;

/** One untimed wave. It has no score, shields, clock or results, so none can reach a match. */
export interface Practice extends Table {
  id: string;
  lastMiss: { by: string; kind: PracticeMiss } | null;
  solvedBy: string | null;
  callsigns: Record<string, string>;
}

/** mulberry32: small seeded generator, so a match can be replayed in tests. */
function random(m: { rngState: number }): number {
  m.rngState = (m.rngState + 0x6d2b79f5) >>> 0;
  let t = m.rngState;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

function shuffle<T>(m: { rngState: number }, items: readonly T[]): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random(m) * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

/** Every player gets at least one button. With 5 players one counter has two owners. */
function dealKits(m: { rngState: number }, holders: string[]): Record<string, Counter[]> {
  const kits: Record<string, Counter[]> = Object.fromEntries(holders.map((p) => [p, [] as Counter[]]));
  const order = shuffle(m, holders);
  const counters = shuffle(m, COUNTERS);
  const slots = Math.max(counters.length, order.length);
  for (let i = 0; i < slots; i++) kits[order[i % order.length]!]!.push(counters[i % counters.length]!);
  return kits;
}

function makeWave(m: { rngState: number; players: string[] }, id: number, now: number): Wave {
  const zones = shuffle(m, ZONES);
  const shapes = shuffle(m, SHAPES);
  const counters = shuffle(m, COUNTERS);
  const rule = SHAPES.map((shape, i) => ({ shape, counter: counters[i]! }));
  const decoy = id >= CONFIG.decoyFromWave;
  const realId: Signal = decoy && random(m) < 0.5 ? 'B' : 'A';
  const fakeId: Signal = realId === 'A' ? 'B' : 'A';
  const real = { zone: zones[0]!, shape: shapes[0]! };
  const fake = { zone: zones[1]!, shape: shapes[1]! };
  const ids: Signal[] = decoy ? ['A', 'B'] : ['A'];
  const pick = (s: Signal) => (s === realId ? real : fake);

  const pieces: Fragment[] = [
    { kind: 'WHERE', signals: ids.map((s) => ({ id: s, zone: pick(s).zone })) },
    { kind: 'WHAT', signals: ids.map((s) => ({ id: s, shape: pick(s).shape })) },
  ];
  const rows = shuffle(m, rule);
  if (m.players.length >= 4) {
    pieces.push({ kind: 'RULE', rows: rows.slice(0, 2) }, { kind: 'RULE', rows: rows.slice(2) });
  } else {
    pieces.push({ kind: 'RULE', rows });
  }
  if (decoy) pieces.push({ kind: 'FILTER', fakeShape: fake.shape });

  const jammed =
    id >= CONFIG.jamFromWave && m.players.length >= 3
      ? m.players[Math.floor(random(m) * m.players.length)]!
      : null;
  const readers = shuffle(m, m.players.filter((p) => p !== jammed));
  const fragments: Record<string, Fragment[]> = Object.fromEntries(m.players.map((p) => [p, [] as Fragment[]]));
  shuffle(m, pieces).forEach((piece, i) => fragments[readers[i % readers.length]!]!.push(piece));

  return {
    id,
    startedAt: now,
    deadline: now + CONFIG.waveMaxMs,
    answer: { zone: real.zone, counter: rule.find((r) => r.shape === real.shape)!.counter },
    decoyZone: decoy ? fake.zone : null,
    jammed,
    fragments,
  };
}

/** `buttonHolders` defaults to all players. Solo mode passes only the human. */
export function createMatch(
  players: string[],
  seed: number,
  now: number,
  buttonHolders = players,
  callsigns: Record<string, string> = {},
): Match {
  if (players.length < 2 || players.length > 5) throw new Error('A match needs 2 to 5 seats');
  if (new Set(players).size !== players.length) throw new Error('Player ids must be unique');
  const base = { players: [...players], rngState: seed >>> 0 };
  const kits = dealKits(base, buttonHolders);
  for (const p of players) kits[p] ??= [];
  const wave = makeWave(base, 1, now);
  return {
    ...base,
    kits,
    phase: 'RUNNING',
    startedAt: now,
    endsAt: now + CONFIG.matchMs,
    pausedAt: null,
    shields: CONFIG.shields,
    score: 0,
    lockedUntil: 0,
    wave,
    misses: [],
    results: [],
    rejoining: [],
    callsigns: Object.fromEntries(players.map((p) => [p, callsigns[p] ?? p])),
  };
}

function closeWave(m: Match, outcome: WaveResult['outcome'], at: number, solvedBy: string | null): void {
  m.results.push({
    waveId: m.wave.id,
    outcome,
    tookMs: at - m.wave.startedAt,
    solvedBy,
    misses: m.misses,
    answer: { ...m.wave.answer },
  });
  m.misses = [];
}

/** A returning player takes one button from whoever holds the most; with all kits at one, they share it. */
function dealBack(m: Match, playerId: string): void {
  const size = (p: string) => m.kits[p]?.length ?? 0;
  const donor = m.players.reduce((best, p) => (size(p) > size(best) ? p : best));
  const kit = m.kits[donor] ?? [];
  const counter = kit.length > 1 ? kit.pop() : kit[0];
  m.kits[playerId] = counter ? [counter] : [];
  m.players.push(playerId);
}

function nextWave(m: Match, at: number): void {
  for (const playerId of m.rejoining) dealBack(m, playerId);
  m.rejoining = [];
  m.wave = makeWave(m, m.wave.id + 1, at);
  m.lockedUntil = 0;
}

/** Call often (for example every 100 ms) and before applying any player action. */
export function tick(m: Match, now: number): boolean {
  if (m.pausedAt !== null) return false;
  let changed = false;
  while (m.phase === 'RUNNING') {
    if (m.wave.deadline <= now && m.wave.deadline < m.endsAt) {
      const at = m.wave.deadline;
      closeWave(m, 'EXPIRED', at, null);
      m.shields -= 1;
      if (m.shields <= 0) m.phase = 'OVER';
      else nextWave(m, at);
      changed = true;
    } else if (now >= m.endsAt) {
      closeWave(m, 'TIME_UP', m.endsAt, null);
      m.phase = 'OVER';
      changed = true;
    } else break;
  }
  return changed;
}

export function pause(m: Match, now: number): boolean {
  tick(m, now);
  if (m.phase !== 'RUNNING') return false;
  m.pausedAt ??= now;
  return true;
}

export function resume(m: Match, pausedMs: number): void {
  m.startedAt += pausedMs;
  m.endsAt += pausedMs;
  m.lockedUntil += pausedMs;
  m.wave.startedAt += pausedMs;
  m.wave.deadline += pausedMs;
  m.pausedAt = null;
}

export type DeployReply =
  | { ok: true; hit: boolean }
  | { ok: false; reason: 'OVER' | 'PAUSED' | 'STALE_WAVE' | 'LOCKED' | 'NOT_YOUR_COUNTER' };

export function deploy(
  m: Match,
  playerId: string,
  action: { waveId: number; counter: Counter; zone: Zone },
  now: number,
): { reply: DeployReply; changed: boolean } {
  const ticked = tick(m, now);
  const reply = applyDeploy(m, playerId, action, now);
  return { reply, changed: ticked || reply.ok };
}

function wrongPart({ answer }: Wave, pick: { counter: Counter; zone: Zone }): PracticeMiss | null {
  const zoneOk = pick.zone === answer.zone;
  const counterOk = pick.counter === answer.counter;
  if (zoneOk && counterOk) return null;
  return zoneOk ? 'WRONG_COUNTER' : counterOk ? 'WRONG_ZONE' : 'BOTH_WRONG';
}

function applyDeploy(
  m: Match,
  playerId: string,
  action: { waveId: number; counter: Counter; zone: Zone },
  now: number,
): DeployReply {
  if (m.phase !== 'RUNNING') return { ok: false, reason: 'OVER' };
  if (m.pausedAt !== null) return { ok: false, reason: 'PAUSED' };
  if (action.waveId !== m.wave.id) return { ok: false, reason: 'STALE_WAVE' };
  if (!m.kits[playerId]?.includes(action.counter)) return { ok: false, reason: 'NOT_YOUR_COUNTER' };
  if (now < m.lockedUntil) return { ok: false, reason: 'LOCKED' };

  const wrong = wrongPart(m.wave, action);
  if (!wrong) {
    const tookMs = now - m.wave.startedAt;
    m.score += 1000 + Math.max(0, Math.round((CONFIG.waveMaxMs - tookMs) / 40));
    closeWave(m, 'SOLVED', now, playerId);
    nextWave(m, now);
    return { ok: true, hit: true };
  }

  const kind: Miss = action.zone === m.wave.decoyZone ? 'HIT_DECOY' : wrong;
  m.misses.push({ by: playerId, kind });
  m.shields -= 1;
  m.lockedUntil = now + CONFIG.lockoutMs;
  if (m.shields <= 0) {
    closeWave(m, 'FAILED', now, null);
    m.phase = 'OVER';
  }
  return { ok: true, hit: false };
}

/** Moves a player's buttons and clues to the others. Returns false when too few are left to play the wave. */
export function passOn(m: Table, playerId: string): boolean {
  m.players = m.players.filter((p) => p !== playerId);
  const kit = m.kits[playerId] ?? [];
  const clues = m.wave.fragments[playerId] ?? [];
  m.kits[playerId] = [];
  delete m.wave.fragments[playerId];
  if (m.wave.jammed === playerId) m.wave.jammed = null;
  if (m.players.length < 2 || m.players.every((p) => !m.kits[p]?.length)) return false;
  const fewest = (count: (p: string) => number, pool: string[]) =>
    pool.reduce((best, p) => (count(p) < count(best) ? p : best));
  for (const counter of kit) {
    if (m.players.some((p) => m.kits[p]!.includes(counter))) continue;
    m.kits[fewest((p) => m.kits[p]!.length, m.players)]!.push(counter);
  }
  const readers = m.players.filter((p) => p !== m.wave.jammed);
  for (const clue of clues) {
    m.wave.fragments[fewest((p) => m.wave.fragments[p]!.length, readers)]!.push(clue);
  }
  return true;
}

/** A player has been gone too long. Returns whether anything changed. */
export function handOff(m: Match, playerId: string, now: number): boolean {
  const ticked = tick(m, now);
  if (m.phase !== 'RUNNING' || !(m.players.includes(playerId) || m.rejoining.includes(playerId))) return ticked;
  m.rejoining = m.rejoining.filter((p) => p !== playerId);
  if (!passOn(m, playerId)) {
    closeWave(m, 'ABANDONED', now, null);
    m.phase = 'OVER';
  }
  return true;
}

/** A handed-off player is back. They are dealt in at the next wave, never in the middle of one. */
export function rejoin(m: Match, playerId: string, now: number): boolean {
  tick(m, now);
  const known = Object.hasOwn(m.callsigns, playerId);
  if (m.phase !== 'RUNNING' || !known || m.players.includes(playerId) || m.rejoining.includes(playerId)) return false;
  m.rejoining.push(playerId);
  return true;
}

/** Safe for the crowd screen: contains nothing about the running wave's answer. */
export function publicView(m: Match, at: number): PublicMatch {
  const now = m.pausedAt ?? at;
  return {
    phase: m.phase,
    paused: m.pausedAt !== null,
    waveId: m.wave.id,
    shields: m.shields,
    score: m.score,
    matchMsLeft: Math.max(0, m.endsAt - now),
    waveMsLeft: Math.max(0, Math.min(m.wave.deadline, m.endsAt) - now),
    lockMsLeft: Math.max(0, m.lockedUntil - now),
    lastResult: m.results.at(-1) ?? null,
    debrief: m.phase === 'OVER' ? m.results : null,
    callsigns: m.callsigns,
  };
}

/** The only match data a phone may receive. */
export function playerView(m: Match, playerId: string, now: number): PlayerMatch {
  return {
    ...publicView(m, now),
    you: playerId,
    kit: m.kits[playerId] ?? [],
    jammed: m.wave.jammed === playerId,
    fragments: m.phase === 'RUNNING' ? (m.wave.fragments[playerId] ?? []) : [],
    rejoining: m.phase === 'RUNNING' && m.rejoining.includes(playerId),
  };
}

/** Practice uses the first wave of a match of its own, so it has no fake signal and nobody is jammed. */
export function createPractice(
  id: string,
  players: string[],
  seed: number,
  callsigns: Record<string, string> = {},
): Practice {
  const { kits, wave, ...match } = createMatch(players, seed, 0, players, callsigns);
  return { id, players: match.players, kits, wave, lastMiss: null, solvedBy: null, callsigns: match.callsigns };
}

export function tryPractice(p: Practice, playerId: string, pick: { counter: Counter; zone: Zone }): DeployReply {
  if (p.solvedBy) return { ok: false, reason: 'STALE_WAVE' };
  if (!p.kits[playerId]?.includes(pick.counter)) return { ok: false, reason: 'NOT_YOUR_COUNTER' };
  const wrong = wrongPart(p.wave, pick);
  if (wrong) p.lastMiss = { by: playerId, kind: wrong };
  else p.solvedBy = playerId;
  return { ok: true, hit: !wrong };
}

export function publicPractice({ id, lastMiss, solvedBy, callsigns }: Practice): PublicPractice {
  return { id, lastMiss, solvedBy, callsigns };
}

/** Null for a seat that is not in the practice: it joined late, or was away too long. It waits in the lobby. */
export function playerPractice(p: Practice, playerId: string): PlayerPractice | null {
  if (!p.players.includes(playerId)) return null;
  return { ...publicPractice(p), kit: p.kits[playerId] ?? [], fragments: p.wave.fragments[playerId] ?? [] };
}
