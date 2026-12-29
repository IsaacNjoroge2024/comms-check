import { useEffect, useState, useSyncExternalStore } from 'react';
import { io } from 'socket.io-client';
import { PROTOCOL_VERSION, type PublicMatch } from '../../shared/protocol.ts';
import { clocksAt } from './clock.ts';
import type { GameSocket, Snapshot } from './link.ts';
import { createPlayerRoom } from './player.ts';
import { createScreenRoom } from './screen.ts';
import { createStaffRoom } from './staff.ts';
import { createRoomStore, createSeatStore } from './storage.ts';

const TICK_MS = 100;
const seats = createSeatStore(() => localStorage);
const screenRoom = createRoomStore(() => sessionStorage);

const WEBSOCKET_FIRST = ['websocket', 'polling'];
const POLLING_FIRST = ['polling', 'websocket'];

function createSocket(): GameSocket {
  const socket: GameSocket = io({
    autoConnect: false,
    auth: { version: PROTOCOL_VERSION },
    ackTimeout: 5_000,
    reconnectionDelay: 500,
    reconnectionDelayMax: 3_000,
    timeout: 5_000,
    transports: WEBSOCKET_FIRST,
  });
  // Polling may reuse a dead connection and hang, so it is only every third try, for networks that block WebSocket.
  let failed = 0;
  let opened = false;
  const fail = () => {
    failed += 1;
    socket.io.opts.transports = failed % 3 === 2 ? POLLING_FIRST : WEBSOCKET_FIRST;
  };
  socket.io.on('open', () => {
    opened = true;
  });
  socket.io.on('error', () => {
    if (!opened) fail();
  });
  // A connection that opens but closes before the game is connected gives no error, only a close.
  socket.io.on('close', () => {
    if (opened && !socket.connected) fail();
    opened = false;
  });
  return socket;
}

interface Room<View> {
  start: () => () => void;
  subscribe: (listener: () => void) => () => void;
  getSnapshot: () => Snapshot<View>;
}

function useRoom<View, R extends Room<View>>(create: () => R & Room<View>) {
  const [room] = useState(create);
  useEffect(() => room.start(), [room]);
  return { room, ...useSyncExternalStore(room.subscribe, room.getSnapshot) };
}

/** Without a code it starts a solo match, and puts that room in the address so a refresh comes back to it. */
export const usePlayerRoom = (code: string | null) =>
  useRoom(() =>
    createPlayerRoom(createSocket(), code, seats, (solo) => history.replaceState(null, '', `/play?solo=${solo}`)),
  );

export const useScreenRoom = () => useRoom(() => createScreenRoom(createSocket(), screenRoom));

export const useStaffRoom = () => useRoom(() => createStaffRoom(createSocket()));

export function useMatchClocks(match: PublicMatch, receivedAt: number) {
  const [now, setNow] = useState(receivedAt);
  const running = match.phase === 'RUNNING';
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => setNow(performance.now()), TICK_MS);
    return () => clearInterval(timer);
  }, [running]);
  return { now, ...clocksAt(match, receivedAt, running ? now : receivedAt) };
}
