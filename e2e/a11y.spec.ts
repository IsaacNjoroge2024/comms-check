import { AxeBuilder } from '@axe-core/playwright';
import { type Browser, expect, type Locator, type Page, test } from '@playwright/test';
import { readAnswer } from './answer.ts';
import { join } from './join.ts';

const STAFF_PIN = 'e2e-only-pin';

test.beforeEach(({ page }) => page.emulateMedia({ reducedMotion: 'reduce' }));

async function check(page: Page, state: string) {
  const { violations } = await new AxeBuilder({ page }).analyze();
  const found = violations.map(({ id, nodes }) => `${id}: ${nodes.map(({ html }) => html).join(' ')}`);
  expect(found, state).toEqual([]);
}

async function tabTo(page: Page, name: string) {
  const target = page.getByRole('button', { name, exact: true });
  await expect(target).toBeEnabled();
  for (let i = 0; i < 60; i++) {
    await page.keyboard.press('Tab');
    if ((await target.and(page.locator(':focus')).count()) > 0) return;
  }
  throw new Error(`Tab does not reach ${name}`);
}

async function press(page: Page, name: string) {
  await tabTo(page, name);
  await page.keyboard.press('Enter');
}

// A wrong PIN in another test blocks staff from this address for a moment.
async function enterUntil(page: Page, result: Locator) {
  await expect(async () => {
    if (!(await result.isVisible())) await page.keyboard.press('Enter');
    await expect(result).toBeVisible({ timeout: 3_000 });
  }).toPass();
}

const LISTEN = `
  window.said = [];
  const words = new Map();
  const read = () => {
    for (const region of document.querySelectorAll('[role="status"]')) {
      const copy = region.cloneNode(true);
      for (const hidden of copy.querySelectorAll('[aria-hidden="true"]')) hidden.remove();
      const text = copy.textContent;
      if (text && words.get(region) !== text) said.push(text);
      words.set(region, text);
    }
  };
  read();
  said.length = 0;
  new MutationObserver(read).observe(document.body, { subtree: true, childList: true, characterData: true });
`;

async function openBooth(page: Page, browser: Browser) {
  await page.goto('/');
  const link = (await page.getByTestId('join-link').getAttribute('href')) ?? '';
  const phones = [await join(browser, link), await join(browser, link)] as const;
  for (const phone of phones) await phone.emulateMedia({ reducedMotion: 'reduce' });
  await expect(page.getByText('2 PLAYERS')).toBeVisible();
  return { code: link.slice(-4), phones };
}

async function fire(phone: Page, zone: number) {
  await phone.locator('.cc-counter:enabled').first().click();
  await phone.locator('.cc-zone').nth(zone).click();
}

async function answerOf(phones: readonly Page[]) {
  const answer = await readAnswer(...phones);
  if (!answer) throw new Error('The clues give no answer');
  return answer;
}

async function playToTheEnd(page: Page, phones: readonly Page[]) {
  const next = page.getByRole('button', { name: 'Next team' });
  for (let i = 0; !(await next.isVisible()); i++) {
    const phone = phones[i % phones.length];
    if (phone && (await phone.locator('.cc-counter:enabled').count()) > 0) await fire(phone, i % 4).catch(() => {});
    await page.waitForTimeout(500);
  }
}

test('pages without a room pass the accessibility checks', async ({ page }) => {
  await page.goto('/play');
  await expect(page.getByText('You need to speak and hear your team.')).toBeVisible();
  await check(page, 'join');
  await page.goto('/play?room=ZZZZ');
  await expect(page.getByText('Room not found')).toBeVisible();
  await check(page, 'room not found');
  await page.goto('/play?solo');
  await check(page, 'solo');
  await page.getByRole('button', { name: 'Start' }).click();
  await expect(page.getByText('WAVE 1', { exact: true })).toBeVisible();
  await check(page, 'solo match');
  await page.goto('/nothing');
  await expect(page.getByText('Page not found')).toBeVisible();
  await check(page, 'page not found');
});

test('the screen and staff pages work with a keyboard alone, and every state passes the checks', async ({
  page,
  browser,
}) => {
  await page.goto('/');
  await expect(page.getByText('ROOM CODE')).toBeVisible();
  await check(page, 'empty lobby');
  const { code, phones } = await openBooth(page, browser);
  const [phone] = phones;
  await expect(page.getByText('You need to speak and hear your team.')).toBeVisible();
  await check(page, 'lobby');
  await check(phone, 'phone lobby');

  const staff = await (await browser.newContext({ reducedMotion: 'reduce' })).newPage();
  await staff.goto('/staff');
  await expect(staff).toHaveTitle('Staff - Comms Check');
  await check(staff, 'PIN form');
  await staff.keyboard.press('Tab');
  await staff.keyboard.type(STAFF_PIN);
  await enterUntil(staff, staff.getByRole('list', { name: 'Rooms' }));
  await check(staff, 'rooms');

  await press(page, 'Practice');
  await expect(phone.getByText('PRACTICE', { exact: true })).toBeVisible();
  await check(page, 'practice');
  await check(phone, 'phone practice');

  await press(page, 'Start');
  await expect(page.getByText('WAVE 1', { exact: true })).toBeVisible();
  await check(page, 'match');
  await check(phone, 'phone match');

  await tabTo(staff, `Pause room ${code}`);
  await enterUntil(staff, staff.getByRole('button', { name: `Resume room ${code}` }));
  await expect(page.getByText('The host paused the game.')).toBeVisible();
  await check(page, 'paused');
  await check(phone, 'phone paused');
  await enterUntil(staff, staff.getByRole('button', { name: `Pause room ${code}` }));
  await expect(page.getByText('The host paused the game.')).toBeHidden();

  await playToTheEnd(page, phones);
  await check(page, 'debrief');
  await check(phone, 'phone debrief');

  await press(staff, `Reset room ${code}`);
  await expect(staff.getByRole('dialog')).toBeVisible();
  await check(staff, 'reset dialog');
  await staff.keyboard.press('Escape');
  await expect(staff.getByRole('button', { name: `Reset room ${code}` })).toBeFocused();

  await press(page, 'Next team');
  await expect(page.getByText('ROOM CODE')).toBeVisible();
});

test('a wrong try is announced once, and the wave is not repeated after it', async ({ page, browser }) => {
  const { phones } = await openBooth(page, browser);
  const [phone] = phones;
  await page.getByRole('button', { name: 'Start' }).click();
  for (const each of [page, phone]) {
    await expect(each.getByText('WAVE 1', { exact: true })).toBeVisible();
    await each.evaluate(LISTEN);
  }
  const said = (each: Page) => each.evaluate<string[]>('window.said');

  const { counter, zone } = await answerOf(phones);
  for (const each of phones) {
    const button = each.getByRole('button', { name: counter });
    if ((await button.count()) === 0) continue;
    await button.click();
    await each.getByRole('button', { name: zone }).click();
    break;
  }
  await expect.poll(() => said(phone)).toEqual(['Wave 1 solved. Wave 2']);
  await expect.poll(() => said(page)).toEqual([expect.stringMatching(/^LAST WAVE/)]);
  for (const each of [page, phone]) await each.evaluate('said.length = 0');

  const next = await answerOf(phones);
  await phone.locator('.cc-counter').first().click();
  await phone.getByRole('button', { name: next.zone === 'CAVE' ? 'TOWER' : 'CAVE' }).click();
  await expect(page.getByText('LOCKED OUT')).toBeVisible();
  await expect(page.getByText('LOCKED OUT')).toBeHidden();
  await expect(phone.locator('.cc-lock')).toBeHidden();
  expect(await said(phone)).toEqual(['Shield lost. Locked.']);
  expect(await said(page)).toEqual(['LOCKED OUT']);
});

test('a phone on its side keeps the clues beside the buttons', async ({ page }) => {
  await page.setViewportSize({ width: 740, height: 360 });
  await page.goto('/play?solo');
  await page.getByRole('button', { name: 'Start' }).click();
  await expect(page.getByText('WAVE 1', { exact: true })).toBeVisible();
  const clues = await page.locator('.cc-clues').boundingBox();
  const counters = await page.locator('.cc-counters').boundingBox();
  expect(clues?.height).toBeGreaterThan(250);
  expect((clues?.x ?? 0) + (clues?.width ?? 0)).toBeLessThanOrEqual(counters?.x ?? 0);
  await expect(page.locator('.cc-zone').last()).toBeInViewport({ ratio: 1 });
});
