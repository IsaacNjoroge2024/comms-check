import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadConfig } from '../src/server/config.ts';

const pin = 'test-pin-4821';

test('settings fall back to the defaults', () => {
  assert.deepEqual(loadConfig({ STAFF_PIN: pin }), {
    STAFF_PIN: pin,
    STAFF_ACTIONS: true,
    PORT: 3000,
    PUBLIC_URL: null,
    DATABASE_PATH: 'data/comms-check.db',
    PAGES_DIR: 'dist',
  });
});

test('settings are read from the environment', () => {
  const PUBLIC_URL = 'http://192.168.1.20:3000';
  const same = { STAFF_PIN: pin, PUBLIC_URL, DATABASE_PATH: '/data/scores.db', PAGES_DIR: 'public' };
  const env = { ...same, STAFF_ACTIONS: 'off', PORT: '8080' };
  const read = { ...same, STAFF_ACTIONS: false, PORT: 8080 };
  assert.deepEqual(loadConfig(env), read);
});

test('STAFF_PIN must be present and 10 to 64 characters', () => {
  assert.throws(() => loadConfig({}), /STAFF_PIN: is required/);
  assert.throws(() => loadConfig({ STAFF_PIN: '' }), /STAFF_PIN: must be at least 10 characters/);
  assert.throws(() => loadConfig({ STAFF_PIN: 'x'.repeat(9) }), /STAFF_PIN: must be at least 10 characters/);
  assert.throws(() => loadConfig({ STAFF_PIN: 'x'.repeat(65) }), /STAFF_PIN: must be at most 64 characters/);
  assert.equal(loadConfig({ STAFF_PIN: 'x'.repeat(10) }).STAFF_PIN.length, 10);
  assert.equal(loadConfig({ STAFF_PIN: 'x'.repeat(64) }).STAFF_PIN.length, 64);
});

test('PORT must be a whole number from 1 to 65535', () => {
  for (const PORT of ['abc', '', '0', '-1', '3000.5', '65536']) {
    assert.throws(() => loadConfig({ STAFF_PIN: pin, PORT }), /PORT: must be a whole number from 1 to 65535/, PORT);
  }
  assert.equal(loadConfig({ STAFF_PIN: pin, PORT: '65535' }).PORT, 65_535);
});

test('PUBLIC_URL is a bare http or https address, and an empty one counts as not set', () => {
  const read = (PUBLIC_URL: string) => loadConfig({ STAFF_PIN: pin, PUBLIC_URL }).PUBLIC_URL;
  assert.equal(read(''), null);
  assert.equal(read('https://play.example/'), 'https://play.example');
  for (const bad of [
    'play.example',
    'localhost:3000',
    'ftp://play.example',
    'http://',
    'https://a.example/x',
    'https://a:b@c.example',
  ]) {
    assert.throws(() => read(bad), /PUBLIC_URL: must be an http or https address/, bad);
  }
});

test('STAFF_ACTIONS is on or off, and anything else stops the server', () => {
  for (const text of ['', 'false', 'OFF', '0']) {
    assert.throws(() => loadConfig({ STAFF_PIN: pin, STAFF_ACTIONS: text }), /STAFF_ACTIONS: must be on or off/, text);
  }
});

test('PAGES_DIR and DATABASE_PATH must not be empty', () => {
  assert.throws(() => loadConfig({ STAFF_PIN: pin, DATABASE_PATH: '' }), /DATABASE_PATH: must not be empty/);
  assert.throws(() => loadConfig({ STAFF_PIN: pin, PAGES_DIR: '' }), /PAGES_DIR: must not be empty/);
});

test('every problem is reported at once, without echoing the PIN', () => {
  const secret = 'y'.repeat(65);
  assert.throws(
    () => loadConfig({ STAFF_PIN: secret, PORT: 'abc' }),
    (error: Error) => /STAFF_PIN/.test(error.message) && /PORT/.test(error.message) && !error.message.includes(secret),
  );
});
