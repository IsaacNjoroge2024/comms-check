import { type Browser, devices, expect, type Page, test } from '@playwright/test';
import { join } from './join.ts';

/** Counts the audio contexts, notes every tone and every vibration. */
const LISTEN = `
  window.heard = { contexts: 0, tones: [], buzzes: [] };
  const Context = AudioContext;
  AudioContext = class extends Context {
    constructor() {
      super();
      heard.contexts += 1;
    }
  };
  const Tone = OscillatorNode;
  OscillatorNode = class extends Tone {
    constructor(audio, options) {
      super(audio, options);
      heard.tones.push(options.frequency);
    }
  };
  navigator.vibrate = (pattern) => heard.buzzes.push(pattern) > 0;
`;
const heard = (page: Page) => page.evaluate<{ contexts: number; tones: number[]; buzzes: number[][] }>('window.heard');
const button = (page: Page, name: string) => page.getByRole('button', { name });
const START_OF_WAVE = 440;

async function startMatch(page: Page, browser: Browser) {
  const problems: string[] = [];
  page.on('console', (message) => {
    if (/AudioContext|autoplay/i.test(message.text())) problems.push(message.text());
  });
  await page.addInitScript(LISTEN);
  await page.goto('/');
  const link = (await page.getByTestId('join-link').getAttribute('href')) ?? '';
  const phones = [await join(browser, link), await join(browser, link)] as const;
  await expect(button(page, 'Tap for sound')).toBeVisible();
  expect((await heard(page)).contexts).toBe(0);
  return { phones, problems };
}

test('the screen is silent until a click, plays the match, and remembers mute after a refresh', async ({
  page,
  browser,
}) => {
  const { problems } = await startMatch(page, browser);
  await button(page, 'Start').click();
  await expect(button(page, 'Sound on')).toBeVisible();
  await expect.poll(async () => (await heard(page)).tones).toEqual([START_OF_WAVE]);

  await page.reload();
  await expect(button(page, 'Tap for sound')).toBeVisible();
  await button(page, 'Tap for sound').click();
  await expect(button(page, 'Sound on')).toBeVisible();
  await button(page, 'Sound on').click();
  await expect(button(page, 'Sound off')).toBeVisible();
  await page.reload();
  await expect(button(page, 'Sound off')).toBeVisible();
  await page.getByText('COMMS CHECK', { exact: true }).click();
  expect(await heard(page)).toEqual({ contexts: 0, tones: [], buzzes: [] });
  expect(problems).toEqual([]);
});

test('a solo phone starts silent, can turn sound on, and remembers that vibration is off', async ({ browser }) => {
  const context = await browser.newContext(devices['Pixel 7']);
  await context.addInitScript(LISTEN);
  const phone = await context.newPage();
  await phone.goto('/play?solo');
  await expect(button(phone, 'Sound off')).toBeVisible();
  await button(phone, 'Vibration on').tap();
  await expect(button(phone, 'Vibration off')).toBeVisible();
  await phone.reload();
  await expect(button(phone, 'Vibration off')).toBeVisible();
  await button(phone, 'Start').tap();
  await expect(phone.getByText('WAVE 1', { exact: true })).toBeVisible();
  expect(await heard(phone)).toEqual({ contexts: 0, tones: [], buzzes: [] });

  await phone.goto('/play?solo');
  await button(phone, 'Vibration off').tap();
  await button(phone, 'Sound off').tap();
  await expect(button(phone, 'Sound on')).toBeVisible();
  await button(phone, 'Start').tap();
  await expect.poll(async () => (await heard(phone)).tones).toEqual([START_OF_WAVE]);
  expect((await heard(phone)).buzzes).toEqual([[40], [40]]);
});

test('without Web Audio the button goes away and the match runs', async ({ page, browser }) => {
  await startMatch(page, browser);
  await page.evaluate('delete window.AudioContext');
  await button(page, 'Start').click();
  await expect(page.getByTestId('clock')).toBeVisible();
  await expect(page.getByRole('button', { name: /sound/i })).toHaveCount(0);
});

test('a phone with solo sound on still makes no sound in a team match, only vibration', async ({ page, browser }) => {
  const context = await browser.newContext(devices['Pixel 7']);
  await context.addInitScript(LISTEN);
  const phone = await context.newPage();
  await phone.goto('/play?solo');
  await button(phone, 'Sound off').tap();
  await expect(button(phone, 'Sound on')).toBeVisible();

  await page.goto('/');
  const link = (await page.getByTestId('join-link').getAttribute('href')) ?? '';
  // The same address as before: the browser keeps the switch per address.
  const { pathname, search } = new URL(link);
  await phone.goto(pathname + search);
  await phone.getByText('YOUR CALLSIGN').tap();
  await join(browser, link);
  await button(page, 'Start').click();
  await expect.poll(async () => (await heard(phone)).buzzes).toEqual([[40]]);
  expect(await heard(phone)).toMatchObject({ contexts: 0, tones: [] });
});

test('a gliding note sets its pitch at the moment it starts', async ({ page }) => {
  await page.addInitScript(`
    window.glides = [];
    const { setValueAtTime, exponentialRampToValueAtTime } = AudioParam.prototype;
    const starts = new Map();
    AudioParam.prototype.setValueAtTime = function (value, at) {
      starts.set(this, [value, at]);
      return setValueAtTime.call(this, value, at);
    };
    AudioParam.prototype.exponentialRampToValueAtTime = function (value, end) {
      const [hz, at] = starts.get(this) ?? [];
      glides.push({ hz, long: Math.round((end - at) * 1000) });
      return exponentialRampToValueAtTime.call(this, value, end);
    };
  `);
  await page.goto('/play?solo');
  await button(page, 'Sound off').click();
  await expect(button(page, 'Sound on')).toBeVisible();
  await button(page, 'Start').click();
  await expect.poll(() => page.evaluate('window.glides')).toEqual([{ hz: START_OF_WAVE, long: 160 }]);
});
