import assert from 'node:assert/strict';
import type { IncomingMessage } from 'node:http';
import { test, type TestContext } from 'node:test';
import { allowOrigin, createPinCheck, createRateLimit } from '../src/server/security.ts';

test('behind an HTTPS proxy only the page on the same host may connect', () => {
  const allowed = (origin: string | undefined) => {
    let answer: boolean | undefined;
    const request = { headers: { host: 'demo.example', origin } } as IncomingMessage;
    allowOrigin(request, (_error, ok) => {
      answer = ok;
    });
    return answer;
  };
  assert.equal(allowed('https://demo.example'), true);
  assert.equal(allowed(undefined), true, 'tools that are not browsers send no Origin');
  for (const origin of [
    'https://other.example',
    'https://demo.example.other.example',
    'https://demo.example:8443',
    'null',
  ])
    assert.equal(allowed(origin), false, origin);
});

test('a wrong PIN makes only that client wait, for one second, even if its next try is right', () => {
  let clock = 5_000;
  const check = createPinCheck('test-pin-4821', () => clock);
  assert.equal(check('wrong', '10.0.0.1'), 'BAD_PIN');
  assert.equal(check('test-pin-4821', '10.0.0.1'), 'TRY_LATER');
  assert.equal(check('test-pin-4821', '10.0.0.2'), null, 'staff on another device are not locked out');
  clock += 999;
  assert.equal(check('test-pin-4821', '10.0.0.1'), 'TRY_LATER', 'trying early does not make the wait longer');
  clock += 1;
  assert.equal(check('test-pin-4821', '10.0.0.1'), null);
});

test('the rate limit allows a burst, then refills with time, and starts no timer', (t: TestContext) => {
  const intervals = t.mock.method(globalThis, 'setInterval');
  let clock = 10_000;
  const limit = createRateLimit(() => clock, 20);
  const burst = Array.from({ length: 25 }, () => limit.allow());
  assert.equal(burst.filter(Boolean).length, 20, 'a full bucket allows 20');
  assert.equal(limit.allow(), false);

  clock += 50;
  assert.equal(limit.allow(), true, '20 a second is one every 50 ms');
  assert.equal(limit.allow(), false);

  clock += 60_000;
  assert.equal(
    Array.from({ length: 25 }, () => limit.allow()).filter(Boolean).length,
    20,
    'a long wait never banks more than 20',
  );

  clock -= 5_000;
  assert.equal(limit.allow(), false, 'a clock that goes backwards refills nothing');
  clock += 5_000;
  assert.equal(limit.allow(), false, 'coming back to the old time credits nothing');
  clock += 50;
  assert.equal(limit.allow(), true, 'and refilling carries on from there');
  assert.equal(intervals.mock.callCount(), 0);
});
