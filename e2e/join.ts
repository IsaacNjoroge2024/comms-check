import { type Browser, devices, expect } from '@playwright/test';

export async function join(browser: Browser, link: string) {
  const context = await browser.newContext(devices['Pixel 7']);
  const phone = await context.newPage();
  await phone.goto(link);
  await expect(phone.getByText('YOUR CALLSIGN')).toBeVisible();
  return phone;
}
