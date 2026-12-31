import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { loadConfig } from '../src/server/config.ts';

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('every dependency is pinned to an exact version', () => {
  const { dependencies, devDependencies } = JSON.parse(read('package.json'));
  const versions = Object.entries({ ...dependencies, ...devDependencies });
  assert.ok(versions.length > 0, 'no dependencies found');
  for (const [name, version] of versions) assert.match(String(version), /^\d+\.\d+\.\d+$/, name);
});

test('the image uses the Node version in .nvmrc and starts from an empty list of files', () => {
  const bases = read('Dockerfile').match(/^FROM \S+/gm);
  assert.deepEqual(bases, Array(2).fill(`FROM node:${read('.nvmrc').trim()}-slim`));
  assert.equal(read('.dockerignore').split(/\r?\n/)[0], '*');
});

test('Git ignores the database and the files SQLite keeps beside it', () => {
  const ignored = read('.gitignore').split(/\r?\n/);
  assert.ok(ignored.includes('*.db') && ignored.includes('*.db-*'));
});

test('.env.example lists the settings and keeps STAFF_PIN empty', () => {
  const lines = read('.env.example').split(/\r?\n/);
  const pins = lines.filter((line) => line.startsWith('STAFF_PIN='));
  assert.deepEqual(pins, ['STAFF_PIN=']);
  assert.ok(lines.includes('STAFF_ACTIONS=on'));
  assert.ok(lines.includes('PORT=3000'));
  assert.ok(lines.includes('PUBLIC_URL='));
  assert.ok(lines.includes('DATABASE_PATH=data/comms-check.db'));
  const env = Object.fromEntries(lines.filter(Boolean).map((line) => line.split('=')));
  assert.deepEqual(loadConfig({ ...env, STAFF_PIN: 'test-pin-4821' }), loadConfig({ STAFF_PIN: 'test-pin-4821' }));
});
