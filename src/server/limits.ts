import type { IncomingMessage } from 'node:http';
import { isIP, isIPv4, SocketAddress } from 'node:net';

/** What one address may use at once. Infinity turns a limit off. */
export interface Limits {
  connections: number;
  rooms: number;
  failedJoins: number;
}

export const NO_LIMITS: Limits = { connections: Infinity, rooms: Infinity, failedJoins: Infinity };

// One IPv6 customer owns a whole /64, so its first four groups count as one address.
export function clientOf(address: string) {
  if (!isIP(address) || isIPv4(address)) return address;
  // Node writes every form of an IPv4 address inside IPv6 as ::ffff:1.2.3.4.
  const plain = new SocketAddress({ address, family: 'ipv6' }).address.replace(/^::ffff:(?=\d+\.)/, '');
  if (isIPv4(plain)) return plain;
  const [left = '', right] = plain.split('::').map((part) => (part ? part.split(':') : []));
  const zeros = right ? Array(8 - left.length - right.length).fill('0') : [];
  return [...left, ...zeros, ...(right ?? [])].slice(0, 4).join(':');
}

/** Uses the header only when one is set. The last entry is the one the proxy itself added. */
export function createClientOf(header: string | null) {
  return (req: IncomingMessage) => {
    const sent = header && req.headers[header];
    const last = typeof sent === 'string' ? (sent.split(',').at(-1) ?? '').trim() : '';
    return clientOf(isIP(last) ? last : (req.socket.remoteAddress ?? ''));
  };
}

/** After `max` failures a client waits until `waitMs` after its first one. Addresses are forgotten after that. */
export function createTries(now: () => number, max: number, waitMs: number) {
  const failed = new Map<string, { count: number; until: number }>();
  const find = (client: string) => {
    const t = now();
    for (const [other, { until }] of failed) if (until <= t) failed.delete(other);
    return failed.get(client);
  };
  return {
    blocked: (client: string) => (find(client)?.count ?? 0) >= max,
    fail(client: string) {
      const tries = find(client);
      if (tries) tries.count += 1;
      else failed.set(client, { count: 1, until: now() + waitMs });
    },
  };
}
