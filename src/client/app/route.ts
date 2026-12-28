export type Surface = 'screen' | 'phone' | 'staff';

/** `small`: the crowd screen is unreadable on a phone, so a phone at the public address gets the phone page. */
export function surfaceOf(pathname: string, small = false): Surface | null {
  switch (pathname.replace(/\/+$/, '')) {
    case '':
      return small ? 'phone' : 'screen';
    case '/play':
      return 'phone';
    case '/staff':
      return 'staff';
    default:
      return null;
  }
}

export const isSolo = (search: string) => new URLSearchParams(search).has('solo');

export function roomCodeOf(search: string, name: 'room' | 'solo' = 'room') {
  const code = new URLSearchParams(search).get(name)?.trim().toUpperCase() ?? '';
  return /^[A-Z0-9]{4}$/.test(code) ? code : null;
}

const LOOPBACK = /^(?:(?:.+\.)?localhost\.?|127(?:\.\d+){3}|0\.0\.0\.0|\[::1?\])$/;

export interface JoinLink {
  href: string;
  label: string;
  local: boolean;
}

export function joinLink(base: string, code: string): JoinLink {
  const { href, host, hostname, pathname } = new URL(`/play?room=${code}`, base);
  return { href, label: host + pathname, local: LOOPBACK.test(hostname) };
}
