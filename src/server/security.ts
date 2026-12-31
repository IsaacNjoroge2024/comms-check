import { timingSafeEqual } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import { PROTOCOL_MISMATCH, PROTOCOL_VERSION, type Reason } from '../shared/protocol.ts';
import { createTries } from './limits.ts';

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
  try {
    host = new URL(origin).host;
  } catch {
    /* malformed: refused below */
  }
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

// Per-socket rate limit: a token bucket of 20 messages a second, refilled when a message arrives, so it needs no timer.
export function createRateLimit(now: () => number, perSecond = 20) {
  let tokens = perSecond;
  let last = now();
  return {
    allow: () => {
      const t = now();
      if (t > last) {
        tokens = Math.min(perSecond, tokens + ((t - last) * perSecond) / 1000);
        last = t;
      }
      if (tokens < 1) return false;
      tokens -= 1;
      return true;
    },
  };
}

const PIN_WAIT_MS = 1_000;

// A wrong PIN makes that client wait. The key is its address, so a new connection does not skip the wait.
export function createPinCheck(staffPin: string, now: () => number) {
  const tries = createTries(now, 1, PIN_WAIT_MS);
  return (pin: string, client: string): Reason | null => {
    if (tries.blocked(client)) return 'TRY_LATER';
    if (same(pin, staffPin)) return null;
    tries.fail(client);
    return 'BAD_PIN';
  };
}

const CONTENT_POLICY = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  "font-src 'self'",
  "img-src 'self' data:",
  "connect-src 'self'",
  "form-action 'self'",
  "base-uri 'none'",
  "frame-ancestors 'none'",
].join('; ');

/** The booth uses plain HTTP, where browsers must not be told to insist on HTTPS. */
export const securityHeaders = (https: boolean) => ({
  'Content-Security-Policy': CONTENT_POLICY,
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  ...(https && { 'Strict-Transport-Security': 'max-age=31536000' }),
});
