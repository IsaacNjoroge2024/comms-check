import { type Browser, expect, type Page, test } from '@playwright/test';
import { io } from 'socket.io-client';
import { join } from './join.ts';

const PIXI = /mapScene|WebGLRenderer|WebGPURenderer|browserAll/;

async function startMatch(page: Page, browser: Browser) {
  await page.goto('/');
  const link = (await page.getByTestId('join-link').getAttribute('href')) ?? '';
  const phones = [await join(browser, link), await join(browser, link)] as const;
  await page.getByRole('button', { name: 'Start' }).click();
  await expect(page.getByTestId('clock')).toBeVisible();
  return { link, phones };
}

const icons = (page: Page) => page.locator('.cc-crowd__map .cc-zone__icon');
const canvas = (page: Page) => page.locator('canvas');

test('the match has one animated map with its names in HTML, and phones never download PixiJS', async ({
  page,
  browser,
}) => {
  await page.goto('/');
  const link = (await page.getByTestId('join-link').getAttribute('href')) ?? '';
  const phone = await join(browser, link);
  const loaded: string[] = [];
  phone.on('request', (request) => loaded.push(request.url()));
  await phone.reload();
  await join(browser, link);
  await page.getByRole('button', { name: 'Start' }).click();
  await expect(phone.getByTestId('clock')).toBeVisible();
  await expect(canvas(page)).toHaveCount(1);
  for (const zone of ['BRIDGE', 'TOWER', 'MARKET', 'CAVE']) {
    const name = page.getByText(zone, { exact: true });
    await expect(name).toBeVisible();
    expect(Math.round((await name.boundingBox())?.height ?? 0)).toBeGreaterThanOrEqual(64);
  }
  await phone.context().close();
  await expect(page.getByText('MATCH OVER')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole('button', { name: 'Next team' })).toBeVisible();
  await expect(canvas(page)).toHaveCount(0);
  expect(loaded.length).toBeGreaterThan(0);
  expect(loaded.filter((url) => PIXI.test(url))).toEqual([]);
});

test('without WebGL the SVG map stays', async ({ page, browser }) => {
  await page.addInitScript(`
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
      return type.startsWith('webgl') ? null : original.call(this, type, ...rest);
    };
  `);
  const failed = page.waitForEvent('console', (message) => message.text().startsWith('The animated map is off'));
  await startMatch(page, browser);
  await failed;
  await expect(icons(page).first()).toBeVisible();
  await expect(canvas(page)).toHaveCount(0);
});

test('with reduced motion the still SVG map stays and PixiJS is not loaded', async ({ page, browser }) => {
  const loaded: string[] = [];
  page.on('request', (request) => loaded.push(request.url()));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await startMatch(page, browser);
  await expect(icons(page)).toHaveCount(4);
  await expect(icons(page).first()).toBeVisible();
  expect(loaded.filter((url) => PIXI.test(url))).toEqual([]);
});

test('when the graphics card drops the map, the SVG map comes back', async ({ page, browser }) => {
  await startMatch(page, browser);
  await expect(canvas(page)).toHaveCount(1);
  await expect(icons(page).first()).toBeHidden();
  await canvas(page).evaluate((node) => node.dispatchEvent(new Event('webglcontextlost')));
  await expect(icons(page).first()).toBeVisible();
  await expect(canvas(page)).toHaveCount(0);
});

/** Notes in every frame how solid the animated map is inside CAVE, and whether the SVG icons show. */
const RECORD = `
  const original = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (type, options) {
    return original.call(this, type, type.startsWith('webgl') ? { ...options, preserveDrawingBuffer: true } : options);
  };
  window.mapFrames = [];
  const small = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  small.globalCompositeOperation = 'copy';
  const sample = () => {
    requestAnimationFrame(sample);
    const icon = document.querySelector('.cc-crowd__map .cc-zone__icon');
    if (!icon) return;
    const map = document.querySelector('canvas');
    if (map) small.drawImage(map, 0, 0, 96, 76);
    const solid = map ? small.getImageData(52, 66, 1, 1).data[3] : 0;
    window.mapFrames.push({ solid, icons: getComputedStyle(icon).visibility === 'visible' });
  };
  requestAnimationFrame(sample);
`;

const recorded = (page: Page) => page.evaluate<{ solid: number; icons: boolean }[]>('window.mapFrames');

/** Frames in which the animated map shows and CAVE, the last zone to light up, is still dark. */
const darkFrames = async (page: Page) =>
  (await recorded(page)).filter(({ solid, icons }) => !icons && solid <= 128).length;

async function mapSteady(page: Page) {
  const steady = async () => (await recorded(page)).slice(-20).filter(({ solid }) => solid > 250).length;
  await expect.poll(steady, { timeout: 20_000 }).toBe(20);
}

test('at the start the map never flashes fully lit before its zones light up in turn', async ({ page, browser }) => {
  await page.addInitScript(RECORD);
  await startMatch(page, browser);
  await mapSteady(page);
  const solid = (await recorded(page)).map((frame) => frame.solid);
  const lit = solid.findIndex((value) => value > 128);
  expect(Math.min(...solid.slice(lit))).toBeGreaterThan(128);
  expect(await darkFrames(page)).toBeGreaterThan(0);
});

test('a pause in the first seconds does not play the start again', async ({ page, browser }) => {
  await page.addInitScript(RECORD);
  const { link } = await startMatch(page, browser);
  // The staff page lists a new match up to 2 s late, too late for this test.
  const staff = io(new URL(link).origin.replace('booth.test', 'localhost'));
  const pause = (paused: boolean) =>
    staff.timeout(5_000).emitWithAck('staff:pause', { pin: 'e2e-only-pin', code: link.slice(-4), paused });
  expect(await pause(true)).toEqual({ ok: true });
  await expect(page.getByText('The host paused the game.')).toBeVisible();
  await page.evaluate('window.mapFrames = []');
  expect(await pause(false)).toEqual({ ok: true });
  staff.close();
  await expect(page.getByTestId('clock')).toHaveText(/1:1[45]/);
  await mapSteady(page);
  expect(await darkFrames(page)).toBe(0);
});

test('a last shield lost to a wrong try shows the result, not the lockout', async ({ page, browser }) => {
  const { phones } = await startMatch(page, browser);
  await page.evaluate(`
    window.news = [];
    const note = () => {
      const frame = document.querySelector('.cc-crowd');
      if (frame?.textContent.includes('MATCH OVER')) window.news.push(frame.querySelector('.cc-crowd__news').textContent);
      requestAnimationFrame(note);
    };
    note();
  `);
  const next = page.getByRole('button', { name: 'Next team' });
  const [phone] = phones;
  for (let i = 0; !(await next.isVisible()); i++) {
    const zone = ['BRIDGE', 'TOWER', 'MARKET', 'CAVE'][i % 4] ?? '';
    await phone
      .getByRole('button', { name: /WALL|NET|FLARE|DRONE/ })
      .first()
      .click({ timeout: 500 })
      .catch(() => {});
    await phone
      .getByRole('button', { name: zone })
      .click({ timeout: 500 })
      .catch(() => {});
    await page.waitForTimeout(300);
  }
  const news = await page.evaluate<string[]>('window.news');
  expect(news.length).toBeGreaterThan(0);
  expect(news.filter((text) => text.includes('LOCKED OUT'))).toEqual([]);
  expect(news.at(-1)).toContain('FAILED');
});

test('the two maps swap in one frame, never both and never neither', async ({ page, browser }) => {
  await page.addInitScript(RECORD);
  await startMatch(page, browser);
  await mapSteady(page);
  await page.evaluate('window.mapFrames = []');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(icons(page).first()).toBeVisible();
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await mapSteady(page);
  const frames = await recorded(page);
  expect(frames.filter(({ solid, icons }) => solid > 128 === icons)).toEqual([]);
});
