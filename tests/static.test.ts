import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { get, type IncomingHttpHeaders } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { brotliDecompressSync, gunzipSync } from 'node:zlib';
import { precompress } from '../scripts/precompress.ts';
import { createPages } from '../src/server/pages.ts';
import { startServer } from '../src/server/server.ts';

const staffPin = 'test-pin-4821';

test('the server does not serve the Socket.IO client script', async () => {
  const server = await startServer({ port: 0, staffPin });
  try {
    const response = await fetch(`http://127.0.0.1:${server.port}/socket.io/socket.io.js`);
    assert.notEqual(response.status, 200);
    assert.ok(!(response.headers.get('content-type') ?? '').includes('javascript'));
  } finally {
    await server.close();
  }
});

test('/healthz answers ok and nothing else, before the pages can', async () => {
  const server = await startServer({ port: 0, staffPin, pages: (_req, res) => res.end('a page') });
  try {
    const response = await fetch(`http://127.0.0.1:${server.port}/healthz`);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.equal(await response.text(), 'ok');
  } finally {
    await server.close();
  }
});

const script = 'export const greeting = "hello from the game";\n'.repeat(400);
const page = '<!doctype html><title>Comms Check</title><p>Hello</p>\n'.repeat(40);

function buildFolder() {
  const dir = mkdtempSync(join(tmpdir(), 'comms-pages-'));
  mkdirSync(join(dir, 'assets'));
  writeFileSync(join(dir, 'index.html'), page);
  writeFileSync(join(dir, 'assets', 'app-AbC12345.js'), script);
  writeFileSync(join(dir, 'assets', 'logo-XyZ98765.png'), randomBytes(2_000));
  writeFileSync(join(dir, 'robots.txt'), 'hi');
  return dir;
}

const fetchRaw = (port: number, path: string, headers: Record<string, string> = {}) =>
  new Promise<{ status: number; headers: IncomingHttpHeaders; body: Buffer }>((resolve, reject) => {
    get({ port, path, headers }, (response) => {
      const chunks: Buffer[] = [];
      response.on('data', (chunk: Buffer) => chunks.push(chunk));
      response.on('end', () =>
        resolve({ status: response.statusCode ?? 0, headers: response.headers, body: Buffer.concat(chunks) }),
      );
    }).on('error', reject);
  });

async function withPages(run: (port: number, dir: string) => Promise<void>) {
  const dir = buildFolder();
  precompress(dir);
  const server = await startServer({ port: 0, staffPin, pages: createPages(dir) });
  try {
    await run(server.port, dir);
  } finally {
    await server.close();
    rmSync(dir, { recursive: true, force: true });
  }
}

test('precompress writes smaller brotli and gzip copies of text files and leaves everything else alone', () => {
  const dir = buildFolder();
  try {
    precompress(dir);
    precompress(dir);
    const files = readdirSync(dir, { recursive: true })
      .map((file) => String(file).replaceAll('\\', '/'))
      .sort();
    assert.deepEqual(files, [
      'assets',
      'assets/app-AbC12345.js',
      'assets/app-AbC12345.js.br',
      'assets/app-AbC12345.js.gz',
      'assets/logo-XyZ98765.png',
      'index.html',
      'index.html.br',
      'index.html.gz',
      'robots.txt',
    ]);
    assert.equal(brotliDecompressSync(readFileSync(join(dir, 'assets', 'app-AbC12345.js.br'))).toString(), script);
    assert.equal(gunzipSync(readFileSync(join(dir, 'assets', 'app-AbC12345.js.gz'))).toString(), script);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('hashed assets are cached for a year, and the pages are revalidated every time', () =>
  withPages(async (port) => {
    const asset = await fetchRaw(port, '/assets/app-AbC12345.js');
    assert.equal(asset.status, 200);
    assert.equal(asset.headers['cache-control'], 'public, max-age=31536000, immutable');

    for (const path of ['/', '/play', '/staff', '/assets/', '/assets/not-a-file']) {
      const html = await fetchRaw(port, path);
      assert.equal(html.status, 200, path);
      assert.match(String(html.headers['content-type']), /text\/html/, path);
      assert.equal(html.headers['cache-control'], 'no-cache', path);
      assert.equal(html.body.toString(), page, path);
    }
    const first = await fetchRaw(port, '/');
    assert.ok(first.headers.etag);
    const again = await fetchRaw(port, '/', { 'if-none-match': String(first.headers.etag) });
    assert.equal(again.status, 304);

    assert.equal((await fetchRaw(port, '/assets/missing-AbC12345.js')).status, 404);
  }));

test('browsers get brotli when they accept it, gzip when they do not, and the plain file otherwise', () =>
  withPages(async (port) => {
    const asked = async (acceptEncoding?: string) =>
      fetchRaw(port, '/assets/app-AbC12345.js', acceptEncoding ? { 'accept-encoding': acceptEncoding } : {});

    const brotli = await asked('gzip, deflate, br');
    assert.equal(brotli.headers['content-encoding'], 'br');
    assert.equal(brotliDecompressSync(brotli.body).toString(), script);

    const gzip = await asked('gzip, deflate');
    assert.equal(gzip.headers['content-encoding'], 'gzip');
    assert.equal(gunzipSync(gzip.body).toString(), script);

    const plain = await asked();
    assert.equal(plain.headers['content-encoding'], undefined);
    assert.equal(plain.body.toString(), script);

    const noBrotli = await asked('gzip, br;q=0');
    assert.equal(noBrotli.headers['content-encoding'], 'gzip');
    assert.equal(gunzipSync(noBrotli.body).toString(), script);

    for (const refused of ['gzip;q=0, identity', 'br;q=0.0, gzip;q=0.000']) {
      const reply = await asked(refused);
      assert.equal(reply.headers['content-encoding'], undefined, refused);
      assert.equal(reply.body.toString(), script, refused);
    }

    for (const reply of [brotli, gzip, plain]) assert.match(String(reply.headers.vary), /Accept-Encoding/);
    assert.ok(brotli.body.length < gzip.body.length && gzip.body.length < plain.body.length);
  }));

test('a built file that disappears fails its own request only', () =>
  withPages(async (port, dir) => {
    rmSync(join(dir, 'assets'), { recursive: true });
    await assert.rejects(fetchRaw(port, '/assets/app-AbC12345.js'));
    assert.equal((await fetchRaw(port, '/healthz')).status, 200);
    assert.equal((await fetchRaw(port, '/')).body.toString(), page);
  }));
