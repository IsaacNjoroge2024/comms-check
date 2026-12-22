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

test('a screen and two phones start a match, finish it and make room for the next team', async ({ page, browser }) => {
  await page.goto('/');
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
  await expect(page.getByText(/\d of \d+ waves? solved/)).toBeVisible();

  await nextTeam.click();
  for (const phone of phones) await expect(phone.getByText('The next team is up')).toBeVisible();
  await expect(page.getByText('0 PLAYERS', { exact: true })).toBeVisible();
  await expect(joinLink).toHaveAttribute('href', link);
});
