// Writes .br and .gz copies of the built text files, so the server never compresses per request.
import { readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { brotliCompressSync, constants, gzipSync } from 'node:zlib';

const TEXT = /\.(html|js|css|svg|json|txt|map)$/;

export function precompress(dir: string) {
  for (const entry of readdirSync(dir, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile() || !TEXT.test(entry.name)) continue;
    const file = join(entry.parentPath, entry.name);
    const source = readFileSync(file);
    const copies = {
      '.br': brotliCompressSync(source, { params: { [constants.BROTLI_PARAM_QUALITY]: constants.BROTLI_MAX_QUALITY } }),
      '.gz': gzipSync(source, { level: constants.Z_BEST_COMPRESSION }),
    };
    for (const [extension, packed] of Object.entries(copies)) {
      if (packed.length < source.length) writeFileSync(file + extension, packed);
      else rmSync(file + extension, { force: true });
    }
  }
}

if (import.meta.main) precompress(process.argv[2] ?? 'dist');
