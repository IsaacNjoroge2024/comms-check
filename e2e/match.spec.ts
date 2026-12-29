import { type Browser, devices, expect, type Page, test } from '@playwright/test';

async function join(browser: Browser, link: string) {
  const context = await browser.newContext(devices['Pixel 7']);
  const phone = await context.newPage();
  await phone.goto(link);
  await expect(phone.getByText('YOUR CALLSIGN')).toBeVisible();
  return phone;
}

async function guess(phone: Page) {
  const tap = { timeout: 1_000 };
  await phone
    .getByRole('button', { name: /WALL|NET|FLARE|DRONE/ })
    .first()
    .tap(tap);
  await phone.getByRole('button', { name: /BRIDGE/ }).tap(tap);
}

test('practice explains a miss, can be skipped or solved, and leads into a full match', async ({ page, browser }) => {
  await page.goto('/');
  const link = (await page.getByTestId('join-link').getAttribute('href')) ?? '';
  const phones = [await join(browser, link), await join(browser, link)];
  const [first] = phones as [Page, Page];
  await expect(first.getByRole('list', { name: 'How to play' }).getByRole('listitem')).toHaveCount(3);
  const practice = page.getByRole('button', { name: 'Practice' });
  await practice.click();
  for (const phone of phones) await expect(phone.getByText('UNTIMED')).toBeVisible();
  await first.getByRole('button', { name: 'Skip practice' }).tap();
  for (const phone of phones) await expect(phone.getByText('YOUR CALLSIGN')).toBeVisible();

  await practice.click();
  const solved = page.getByText('Press Start for the real match.');
  for (const phone of phones) {
    if (await solved.isVisible()) break;
    const counters = phone.getByRole('button', { name: /WALL|NET|FLARE|DRONE/ });
    await expect(counters.first()).toBeVisible();
    const words = await counters.allInnerTexts();
    for (const word of words) {
      for (const zone of ['BRIDGE', 'TOWER', 'MARKET', 'CAVE']) {
        if (await solved.isVisible()) break;
        await phone.getByRole('button', { name: word }).tap();
        await phone.getByRole('button', { name: zone }).tap();
        await expect(phone.getByText(/MISS|Practice solved/)).toBeVisible();
        if (await phone.getByText('Practice solved').isVisible()) await expect(solved).toBeVisible();
        else await expect(page.getByText(/wrong (zone|counter)/)).toBeVisible();
      }
    }
  }
  await expect(solved).toBeVisible();
  await page.getByRole('button', { name: 'Start' }).click();
  await expect(page.getByTestId('clock')).toContainText(/1:1\d/);
  await expect(page.getByText('3 of 3 shields')).toBeAttached();
  for (const phone of phones) await expect(phone.getByText('WAVE 1')).toBeVisible();
});

test('a screen and two phones start a match, finish it and make room for the next team', async ({ page, browser }) => {
  await page.goto('/');
  const board = (view: Page) => view.getByRole('list', { name: 'Best scores' }).getByRole('listitem');
  await expect(board(page)).toHaveCount(5);
  const joinLink = page.getByTestId('join-link');
  await expect(joinLink).toHaveAttribute('href', /^http:\/\/booth\.test:\d+\/play\?room=[A-Z2-9]{4}$/);
  await expect(page.getByRole('img', { name: /QR code/ })).toBeVisible();
  const start = page.getByRole('button', { name: 'Start' });
  await expect(start).toBeDisabled();

  const link = (await joinLink.getAttribute('href')) ?? '';
  const phones = [await join(browser, link), await join(browser, link)];
  await expect(page.getByText('2 PLAYERS', { exact: true })).toBeVisible();
  await start.click();

  await expect(page.getByTestId('clock')).toContainText(/1:1\d/);
  for (const phone of phones) await expect(phone.getByTestId('clock')).toBeVisible();

  const nextTeam = page.getByRole('button', { name: 'Next team' });
  await expect(async () => {
    if (await nextTeam.isVisible()) return;
    for (const phone of phones) await guess(phone);
    throw new Error('still playing');
  }).toPass({ timeout: 90_000 });
  const result = (await page.getByText(/\d+ of \d+ waves? solved/).textContent()) ?? '';
  const waves = Number(/of (\d+)/.exec(result)?.[1]);
  const rows = page.getByRole('list', { name: 'Waves' }).getByRole('listitem');
  await expect(rows).toHaveCount(waves);
  await expect(rows.last()).toContainText(/ANSWER.*(WALL|NET|FLARE|DRONE)/);
  const last = (await rows.last().textContent()) ?? '';
  for (const phone of phones) {
    await expect(phone.getByRole('list', { name: 'Waves' }).getByRole('listitem')).toHaveCount(waves);
    await expect(phone.getByText(result)).toBeVisible();
  }
  await expect(board(page).filter({ hasText: '(you)' })).toHaveCount(1);
  const scores = await board(page).allTextContents();
  for (const phone of phones) await expect(board(phone)).toHaveText(scores);
  const [stayed, left] = phones as [Page, Page];
  await left.close();
  await expect(rows.last()).toHaveText(last);

  await nextTeam.click();
  await expect(stayed.getByText('The next team is up')).toBeVisible();
  await expect(page.getByText('0 PLAYERS', { exact: true })).toBeVisible();
  await expect(board(page)).toHaveCount(5);
  await expect(joinLink).toHaveAttribute('href', link);
  await join(browser, link);
  await expect(page.getByText('1 PLAYER', { exact: true })).toBeVisible();
});

test('staff pause, resume and reset a match with the keyboard, and the clock goes on where it stopped', async ({
  page,
  browser,
}) => {
  await page.goto('/');
  const link = (await page.getByTestId('join-link').getAttribute('href')) ?? '';
  const code = link.slice(-4);
  const first = await join(browser, link);
  const phones = [first, await join(browser, link)];
  await page.getByRole('button', { name: 'Start' }).click();
  await expect(page.getByTestId('clock')).toContainText(/1:1\d/);

  const staff = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const { keyboard } = staff;
  await staff.goto('/staff');
  await keyboard.press('Tab');
  await keyboard.type('wrong-pin-000');
  await keyboard.press('Enter');
  await expect(staff.getByRole('alert')).toContainText('Wrong PIN');
  await expect(async () => {
    await staff.getByLabel('Staff PIN').fill('e2e-only-pin');
    await keyboard.press('Enter');
    await expect(staff.getByRole('list', { name: 'Rooms' })).toBeVisible({ timeout: 1_000 });
  }).toPass();
  expect(staff.url()).toMatch(/\/staff$/);

  const room = staff.getByRole('listitem').filter({ hasText: code });
  await room.getByRole('button', { name: `Pause room ${code}` }).focus();
  await keyboard.press('Enter');
  await expect(room).toContainText('PAUSED');
  await expect(page.getByRole('heading', { name: 'Paused' })).toBeVisible();
  for (const phone of phones) await expect(phone.getByRole('heading', { name: 'Paused' })).toBeVisible();
  const left = async () => {
    const [, minutes, seconds] = /(\d):(\d\d) left/.exec((await room.textContent()) ?? '') ?? [];
    return Number(minutes) * 60 + Number(seconds);
  };
  const before = await left();
  await first.reload();
  await expect(first.getByRole('heading', { name: 'Paused' })).toBeVisible();
  expect(await left()).toBe(before);

  await expect(room.getByRole('button', { name: `Resume room ${code}` })).toBeFocused();
  await keyboard.press('Enter');
  for (const phone of phones) await expect(phone.getByTestId('clock')).toBeVisible();
  await expect(room).toContainText('RUNNING');
  const after = await left();
  expect(after).toBeLessThanOrEqual(before);
  expect(before - after).toBeLessThanOrEqual(3);

  await keyboard.press('Tab');
  await keyboard.press('Enter');
  await expect(staff.getByRole('dialog')).toContainText(`Reset room ${code}?`);
  await staff.getByRole('dialog').getByRole('button', { name: 'Reset' }).press('Enter');
  await expect(room).toContainText('LOBBY');
  for (const phone of phones) await expect(phone.getByText('YOUR CALLSIGN')).toBeVisible();
  await expect(page.getByText('2 PLAYERS', { exact: true })).toBeVisible();
});

test('a short laptop window gets the crowd screen, a phone on its side the phone page', async ({ browser }) => {
  const laptop = await browser.newPage({ viewport: { width: 1366, height: 400 } });
  await laptop.goto('/');
  await expect(laptop.getByText('On your own?')).toBeVisible();
  const phone = await (await browser.newContext(devices['Pixel 7 landscape'])).newPage();
  await phone.goto('/');
  await expect(phone.getByText('Join a game')).toBeVisible();
});

/** Works out the answer from the words on the phone, as a person would. Null until enough clues have arrived. */
async function readAnswer(phone: Page) {
  const text = (await phone.locator('.cc-clues').allInnerTexts()).join(' ').replace(/\s+/g, ' ');
  const zones = new Map(
    [...text.matchAll(/\b([A-C]) (?:is at the )?(BRIDGE|TOWER|MARKET|CAVE)\b/g)].map((m) => [m[1], m[2]]),
  );
  const shapes = new Map(
    [...text.matchAll(/\b([A-C]) (?:is a )?(CIRCLE|TRIANGLE|BOX|STAR)\b/g)].map((m) => [m[1], m[2]]),
  );
  const rules = new Map(
    [...text.matchAll(/\b(CIRCLE|TRIANGLE|BOX|STAR) (?:needs )?(WALL|NET|FLARE|DRONE)\b/g)].map((m) => [m[1], m[2]]),
  );
  const fake = /\bFAKE (CIRCLE|TRIANGLE|BOX|STAR)\b|\b(CIRCLE|TRIANGLE|BOX|STAR) is fake/.exec(text);
  const real = [...shapes].filter(([, shape]) => shape !== (fake?.[1] ?? fake?.[2]));
  const [id, shape] = real[0] ?? [];
  const zone = zones.get(id);
  const counter = rules.get(shape);
  return real.length === 1 && zone && counter ? { zone, counter } : null;
}

test('one phone starts a solo match in two taps and solves it from what it shows', async ({ browser }) => {
  const context = await browser.newContext(devices['Pixel 7']);
  const phone = await context.newPage();
  await phone.goto('/');
  await phone.getByRole('link', { name: 'Play solo' }).tap();
  await phone.getByRole('button', { name: 'Start' }).tap();
  await expect(phone.getByText('WAVE 1', { exact: true })).toBeVisible();

  const over = phone.getByText('Match over');
  const clues = phone.locator('.cc-clues');
  let refreshed = false;
  await expect(async () => {
    if (await over.isVisible()) return;
    const before = (await clues.textContent({ timeout: 1_000 })) ?? '';
    const answer = await readAnswer(phone);
    if (answer) {
      const tap = { timeout: 1_000 };
      await phone.getByRole('button', { name: answer.counter }).tap(tap);
      await phone.getByRole('button', { name: answer.zone }).tap(tap);
      await expect(clues).not.toHaveText(before, { timeout: 2_000 });
      if (!refreshed) await phone.reload();
      refreshed = true;
    }
    throw new Error('still playing');
  }).toPass({ timeout: 90_000, intervals: [200] });

  const result = (await phone.getByText(/\d+ of \d+ waves solved/).textContent()) ?? '';
  const [solved = 0, waves = 0] = (/(\d+) of (\d+) waves/.exec(result) ?? []).slice(1).map(Number);
  expect(solved, result).toBeGreaterThan(10);
  expect(waves - solved, 'only the wave cut off by the clock may be unsolved').toBeLessThanOrEqual(1);
  await phone.getByRole('button', { name: 'Play again' }).tap();
  await expect(phone.getByText('WAVE 1', { exact: true })).toBeVisible();
});
