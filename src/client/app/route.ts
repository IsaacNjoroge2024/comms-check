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
