import { timingSafeEqual } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import { PROTOCOL_MISMATCH, PROTOCOL_VERSION, type Reason } from '../shared/protocol.ts';

export const same = (a: string, b: string) => {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

// CORS settings do not protect WebSocket connections, so check Origin ourselves.
// Browsers always send it. Tools without it (tests, curl) are not browsers.
export function allowOrigin(req: IncomingMessage, decide: (error: string | null | undefined, ok: boolean) => void) {
  const origin = req.headers.origin;
  if (!origin) return decide(null, true);
  let host = '';
  try { host = new URL(origin).host; } catch { /* malformed: refused below */ }
  decide(null, host === req.headers.host);
}

// A page that sends an old version is refused so it can ask the user to refresh.
export function requireCurrentVersion(
  socket: { handshake: { auth: Record<string, unknown> } },
  next: (error?: Error) => void,
) {
  const { version } = socket.handshake.auth;
  if (version !== undefined && version !== PROTOCOL_VERSION) return next(new Error(PROTOCOL_MISMATCH));
  next();
}

// Simple per-socket rate limit: 20 messages a second.
export function createRateLimit(limit = 20) {
  let budget = limit;
  const refill = setInterval(() => (budget = limit), 1000);
  return { allow: () => budget-- > 0, stop: () => clearInterval(refill) };
}

// A wrong PIN pauses PIN checks for a second.
export function createPinCheck(staffPin: string, now: () => number) {
  let blockedUntil = 0;
  return (pin: string): Reason | null => {
    if (now() < blockedUntil) return 'TRY_LATER';
    if (same(pin, staffPin)) return null;
    blockedUntil = now() + 1_000;
    return 'BAD_PIN';
  };
}
