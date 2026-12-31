import { randomBytes, randomInt } from 'node:crypto';
import type { Reason, StaffRoom } from '../shared/protocol.ts';
import { chatOf, delayPosts, type Bots } from './bots.ts';
import {
  playerPractice, playerView, publicPractice, publicView, resume,
  type Match, type Practice,
} from './engine.ts';
import type { GameServer } from './http.ts';
import type { Leaderboard } from './leaderboard.ts';
import type { createTries } from './limits.ts';
import { log, logLimit } from './log.ts';
import { same } from './security.ts';

export const MAX_ROOMS = 50;
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no 0/O or 1/I/L
const CALLSIGNS = ['Falcon', 'Comet', 'Raven', 'Tiger', 'Nova', 'Orca', 'Lynx', 'Bolt'];

export interface Seat { id: string; token: string; name: string; socketId: string | null; goneAt: number | null }
export interface Room {
  code: string;
  owner: string;
  screenToken: string;
  seats: Seat[];
  match: Match | null;
  practice: Practice | null;
  bots: Bots | null;
  touchedAt: number;
}

export interface Context {
  io: GameServer;
  rooms: Map<string, Room>;
  now: () => number;
  publicUrl: string | null;
  leaderboard: Leaderboard;
  roomsPerClient: number;
  idleRoomMs: number;
  joinTries: ReturnType<typeof createTries>;
  arm: (room: Room) => void;
  publish: (room: Room) => void;
  checkPin: (pin: string, client: string) => Reason | null;
}

export const screenChannel = (code: string) => `screen:${code}`;

// A removed room's code can be drawn again, so compare the room itself, not its code.
export const isLive = (rooms: Map<string, Room>, room: Room) => rooms.get(room.code) === room;

/** Why this client may not open one more room, or null if it may. */
export function refuseRoom({ rooms, roomsPerClient }: Context, client: string): Reason | null {
  const own = Array.from(rooms.values()).filter(({ owner }) => owner === client).length;
  if (rooms.size < MAX_ROOMS && own < roomsPerClient) return null;
  logLimit('rooms');
  return own < roomsPerClient ? 'SERVER_FULL' : 'LIMIT_REACHED';
}

export function createRoom(rooms: Map<string, Room>, at: number, owner: string): Room {
  let code = '';
  do code = Array.from({ length: 4 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join('');
  while (rooms.has(code));
  const room: Room = {
    code,
    owner,
    screenToken: randomBytes(16).toString('hex'),
    seats: [],
    match: null,
    practice: null,
    bots: null,
    touchedAt: at,
  };
  rooms.set(code, room);
  return room;
}

export function createSeat(room: Room): Seat {
  const free = CALLSIGNS.filter((n) => !room.seats.some((s) => s.name === n));
  const seat: Seat = {
    id: randomBytes(6).toString('hex'),
    token: randomBytes(16).toString('hex'),
    name: free[randomInt(free.length)]!,
    socketId: null,
    goneAt: null,
  };
  room.seats.push(seat);
  return seat;
}

export function findScreenRoom(rooms: Map<string, Room>, code: string, screenToken: string) {
  const room = rooms.get(code);
  return room && same(room.screenToken, screenToken) ? room : undefined;
}

export function resumeRoom({ match, seats, bots }: Room, now: number): void {
  if (!match || match.pausedAt === null) return;
  const { pausedAt } = match;
  const pausedMs = Math.max(0, now - pausedAt);
  resume(match, pausedMs);
  // A phone that left during the pause counts as gone from the moment play goes on.
  for (const seat of seats) if (seat.goneAt !== null) seat.goneAt = Math.min(seat.goneAt, pausedAt) + pausedMs;
  if (bots) delayPosts(bots, pausedMs);
}

/** What staff may see: never a token, a clue or an answer. */
export function staffView(room: Room, now: number): StaffRoom {
  const match = room.match && publicView(room.match, now);
  const idle = room.practice ? 'PRACTICE' : 'LOBBY';
  return {
    code: room.code,
    solo: room.bots !== null,
    online: room.seats.filter((s) => s.socketId).length,
    seats: room.seats.length,
    state: !match ? idle : match.paused ? 'PAUSED' : match.phase,
    waveId: match?.waveId ?? null,
    matchMsLeft: match?.matchMsLeft ?? null,
  };
}

export function createPublisher(
  io: GameServer,
  now: () => number,
  rooms: Map<string, Room>,
  leaderboard: Leaderboard,
  afterPublish: (room: Room) => void,
) {
  const pending = new Set<Room>();

  const send = (room: Room) => {
    try {
      const t = now();
      const board = leaderboard.boardFor(room.match, room.bots !== null);
      const lobby = room.seats.map((s) => ({ id: s.id, name: s.name, online: s.socketId !== null }));
      io.to(screenChannel(room.code)).emit('screen', {
        lobby,
        match: room.match && publicView(room.match, t),
        practice: room.practice && publicPractice(room.practice),
        board,
        best: room.match ? null : leaderboard.best(),
      });
      for (const seat of room.seats) {
        if (!seat.socketId) continue;
        io.to(seat.socketId).emit('player', {
          lobby,
          seat: { id: seat.id, name: seat.name },
          match: room.match && playerView(room.match, seat.id, t),
          practice: room.practice && playerPractice(room.practice, seat.id),
          chat: room.bots && chatOf(room.bots, room.match),
          board,
        });
      }
    } catch (error) {
      log('error', 'publish_failed', { room: room.code }, error);
    }
  };

  // Requests made in the same turn are sent once, with the state as it is at the end of the turn.
  return (room: Room) => {
    room.touchedAt = now();
    const best = leaderboard.best();
    leaderboard.boardFor(room.match, room.bots !== null); // save now: a rematch in the same turn replaces the match
    if (pending.size === 0) {
      queueMicrotask(() => {
        const changed = [...pending];
        pending.clear();
        for (const waiting of changed) {
          send(waiting);
          afterPublish(waiting);
        }
      });
    }
    pending.add(room);
    if (leaderboard.best() === best) return;
    for (const other of rooms.values()) if (!other.match) pending.add(other);
  };
}
