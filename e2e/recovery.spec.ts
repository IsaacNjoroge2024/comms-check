import { devices, expect, test } from '@playwright/test';
import { join } from './join.ts';
import { silentNetwork } from './silent-network.ts';

test('a phone whose network goes silent is back in its match soon after the network is', async ({
  page,
  browser,
  baseURL,
}) => {
  await page.goto('/');
  const code = ((await page.getByTestId('join-link').getAttribute('href')) ?? '').slice(-4);
  const network = await silentNetwork(Number(new URL(baseURL ?? '').port));
  try {
    const phone = await join(browser, `${network.url}/play?room=${code}`);
    // Two more players, so the match goes on if the server drops this phone before it is back.
    await join(browser, `${baseURL}/play?room=${code}`);
    await join(browser, `${baseURL}/play?room=${code}`);
    await page.getByRole('button', { name: 'Start' }).click();
    await expect(phone.getByTestId('clock')).toBeVisible();

    network.drop();
    const lost = phone.getByText('Reconnecting...');
    await expect(lost).toBeVisible({ timeout: 12_000 });
    network.restore();
    await expect(lost).toBeHidden({ timeout: 12_000 });
    await expect(phone.getByTestId('clock')).toBeVisible();
    await expect(page.getByTestId('clock')).toBeVisible();
  } finally {
    network.close();
  }
});

test('a phone that cannot open a WebSocket still gets in', async ({ page, browser }) => {
  await page.goto('/');
  const link = (await page.getByTestId('join-link').getAttribute('href')) ?? '';
  const phone = await (await browser.newContext(devices['Pixel 7'])).newPage();
  await phone.routeWebSocket(/socket\.io/, (socket) => socket.close());
  await phone.goto(link);
  await expect(phone.getByText('YOUR CALLSIGN')).toBeVisible({ timeout: 25_000 });
});

test('a phone whose WebSocket closes right after the handshake still gets in', async ({ page, browser }) => {
  await page.goto('/');
  const link = (await page.getByTestId('join-link').getAttribute('href')) ?? '';
  const phone = await (await browser.newContext(devices['Pixel 7'])).newPage();
  await phone.routeWebSocket(/socket\.io/, (socket) => {
    if (socket.url().includes('sid=')) return void socket.close();
    socket.connectToServer().onMessage((handshake) => {
      socket.send(handshake);
      void socket.close();
    });
  });
  await phone.goto(link);
  await expect(phone.getByText('YOUR CALLSIGN')).toBeVisible({ timeout: 25_000 });
});

test('a page whose script does not arrive says what to do', async ({ page }) => {
  await page.route(/\/assets\/.*\.js$/, (route) => route.abort());
  await page.goto('/play');
  await expect(page.getByText('refresh the page')).toBeVisible();
});

test('the crowd screen asks to stay awake, and asks again after it was hidden', async ({ page }) => {
  await page.addInitScript(`
    window.requests = 0;
    navigator.wakeLock.request = async () => {
      window.requests += 1;
      return { release: async () => {} };
    };
  `);
  await page.goto('/');
  const requests = () => page.evaluate<number>('window.requests');
  await expect.poll(requests).toBeGreaterThan(0);
  const before = await requests();
  await page.evaluate("document.dispatchEvent(new Event('visibilitychange'))");
  await expect.poll(requests).toBeGreaterThan(before);
});

test('a match cut short says why, on the screen and on the phone that stayed', async ({ page, browser }) => {
  await page.goto('/');
  const link = (await page.getByTestId('join-link').getAttribute('href')) ?? '';
  const stayed = await join(browser, link);
  const left = await join(browser, link);
  await page.getByRole('button', { name: 'Start' }).click();
  await expect(stayed.getByTestId('clock')).toBeVisible();
  await left.close();
  for (const view of [page, stayed]) {
    await expect(view.getByText('Fewer than two players were still playing.')).toBeVisible({ timeout: 15_000 });
  }
});

test('a screen that loses the network while it replaces its room says so, then opens one', async ({ page }) => {
  await page.addInitScript(() => {
    sessionStorage.setItem('comms-check:screen', JSON.stringify({ code: 'ZZZZ', screenToken: '0'.repeat(32) }));
  });
  let down = true;
  await page.routeWebSocket(/socket\.io/, (screen) => {
    const server = screen.connectToServer();
    screen.onMessage((message) => {
      if (down && String(message).includes('room:create')) void screen.close();
      else server.send(message);
    });
  });
  await page.goto('/');
  await expect(page.getByText('Starting a new room...')).toBeVisible();
  await expect(page.getByText('Check the network. Trying again...')).toBeVisible();
  down = false;
  await expect(page.getByTestId('join-link')).toBeVisible({ timeout: 10_000 });
});
