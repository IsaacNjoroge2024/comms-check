export type Surface = 'screen' | 'phone' | 'staff';

export function surfaceOf(pathname: string): Surface | null {
  switch (pathname.replace(/\/+$/, '')) {
    case '':
      return 'screen';
    case '/play':
      return 'phone';
    case '/staff':
      return 'staff';
    default:
      return null;
  }
}

export function roomCodeOf(search: string) {
  const code = new URLSearchParams(search).get('room')?.trim().toUpperCase() ?? '';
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
