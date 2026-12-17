import type { IncomingMessage, ServerResponse } from 'node:http';
import sirv from 'sirv';

// Vite puts a hash in the name of everything in /assets/, so those files never change.
const IMMUTABLE = 'public, max-age=31536000, immutable';
const HASHED = /^\/assets\/.+\.\w+$/;

export function createPages(dir: string) {
  const pages = sirv(dir, {
    single: true, // /play and /staff get index.html
    etag: true,
    brotli: true,
    gzip: true,
    setHeaders: (res, pathname) => res.setHeader('Cache-Control', HASHED.test(pathname) ? IMMUTABLE : 'no-cache'),
  });
  return (req: IncomingMessage, res: ServerResponse) => pages(req, res);
}
