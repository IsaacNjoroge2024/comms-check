type Details = Record<string, string | number>;

/** One JSON object per line. Never pass a token, a PIN or an address. */
export function log(level: 'info' | 'warn' | 'error', event: string, details: Details = {}, error?: unknown) {
  const cause = error === undefined ? {} : { error: error instanceof Error ? error.stack : String(error) };
  const line = JSON.stringify({ time: new Date().toISOString(), level, event, ...details, ...cause });
  console[level === 'info' ? 'log' : level](line);
}

const REPEAT_MS = 60_000;
const logged = new Map<string, number>();

/** At most one line a minute for each limit, so an attack cannot fill the log. */
export function logLimit(limit: string) {
  const t = performance.now();
  if (t - (logged.get(limit) ?? -Infinity) < REPEAT_MS) return;
  logged.set(limit, t);
  log('warn', 'limit_reached', { limit });
}
