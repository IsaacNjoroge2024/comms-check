import type { IncomingMessage, ServerResponse } from 'node:http';
import sirv from 'sirv';

// Vite puts a hash in the name of everything in /assets/, so those files never change.
const IMMUTABLE = 'public, max-age=31536000, immutable';
const HASHED = /^\/assets\/.+\.\w+$/;
const REFUSED = /[^,]*;\s*q=0(?:\.0{0,3})?\s*(?=,|$)/gi;

export function createPages(dir: string) {
  const pages = sirv(dir, {
    single: true, // /play and /staff get index.html
    etag: true,
    brotli: true,
    gzip: true,
    setHeaders: (res, pathname) => res.setHeader('Cache-Control', HASHED.test(pathname) ? IMMUTABLE : 'no-cache'),
  });
  return (req: IncomingMessage, res: ServerResponse) => {
    const accepted = req.headers['accept-encoding'];
    if (accepted) req.headers['accept-encoding'] = accepted.replace(REFUSED, '');
    // A rebuild can delete a file sirv still lists. Unhandled, its read error would stop the server.
    res.on('pipe', (file) => file.on('error', () => res.destroy()));
    pages(req, res);
  };
}
