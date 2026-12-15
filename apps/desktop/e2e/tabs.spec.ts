// Tabs of one device share its database file on OPFS (apps/web/src/db/letGo.ts; Lars, 2026-12-15: a new tab stayed
// on "Laddar…" while another was open). Over https, as a tablet's browser is, so the database is on OPFS.
import { networkInterfaces } from 'node:os';
import { chromium, expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { launch, MUTED, testPort, type Desktop } from './apps.ts';
import { addSongs, createPresentation, createSong, openAdmin, openPresentations, pair, setUpHost, startRow } from './flows.ts';

let host: Desktop | undefined;
let browser: Browser | undefined;
test.afterEach(async () => {
  await browser?.close();
  await host?.app.close();
  host = undefined;
  browser = undefined;
});

const lan = Object.values(networkInterfaces())
  .flat()
  .find((i) => i && i.family === 'IPv4' && !i.internal)?.address;

/** A host on the LAN over https, with a song, and a browser's first tab paired to it, its database on OPFS. */
async function firstTab(): Promise<{ context: BrowserContext; one: Page; url: string }> {
  const tlsPort = testPort();
  host = await launch({ lan: true, env: { GP_TLS: 'self-signed', GP_TLS_PORT: String(tlsPort) } });
  const url = `https://${lan}:${tlsPort}/`;
  await setUpHost(host);
  await createSong(host.page, 'Härlig är jorden', [['Verse 1', 'Härlig är jorden']]);
  browser = await chromium.launch({ args: MUTED });
  const context = await browser.newContext({ ignoreHTTPSErrors: true });
  const one = await context.newPage();
  await one.goto(url);
  await pair(host.page, one, 'Surfplattan');
  await expect(one.getByTestId('status')).toHaveText(/^Synkad$/, { timeout: 10_000 });
  await expect(one.getByTestId('sync-warnings')).toHaveCount(0); // on OPFS, not in memory
  return { context, one, url };
}

/** The tab goes out of sight, as a tab behind another or a minimised window does. */
const hide = (page: Page) =>
  page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { get: () => 'hidden', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });

/** The tab's database worker runs nothing for a minute, as in a tab the browser has suspended in the background. */
async function suspend(page: Page) {
  const worker = page.workers().find((w) => /\/worker-[^/]*\.js$/.test(w.url()));
  void worker!
    .evaluate(() => {
      const until = Date.now() + 60_000;
      while (Date.now() < until);
    })
    .catch(() => undefined);
  await page.waitForTimeout(200); // the worker has begun its minute
}

async function opensSongs(page: Page, url: string) {
  await page.goto(url);
  await openAdmin(page, 'Sånger');
  await expect(page.getByRole('link', { name: 'Ny sång' })).toBeVisible({ timeout: 10_000 });
}

test('a new tab opens while another tab of the device, out of sight and since suspended, synced a change in the background', async () => {
  test.skip(!lan, 'this machine has no LAN address');
  const { context, one, url } = await firstTab();
  await hide(one);
  // Out of sight it still syncs, which takes the file again for that moment.
  await createSong(host!.page, 'Ny sång', [['Verse 1', 'Ny']]);
  await one.waitForTimeout(2_000); // the poke and the pull into the hidden tab

  await suspend(one);
  const two = await context.newPage();

  await opensSongs(two, url);
});

test('a new tab opens and reloads quickly while another tab of the device presents and steps', async () => {
  test.skip(!lan, 'this machine has no LAN address');
  const { context, one, url } = await firstTab();
  await createSong(host!.page, 'Ny sång', [['Verse 1', 'Ett'], ['Verse 2', 'Två']]);
  await createPresentation(host!.page, 'Söndag');
  await addSongs(host!.page, ['Härlig är jorden', 'Ny sång']);
  await openPresentations(one);
  await (await startRow(one, 'Söndag')).click();
  await one.getByRole('button', { name: 'Starta presentation' }).click();
  await expect(one.getByTestId('presentation-bar')).toBeVisible();
  const stepping = { on: true };
  const steps = (async () => {
    for (let n = 0; stepping.on; n++) {
      await one.keyboard.press(n % 6 < 3 ? 'ArrowRight' : 'ArrowLeft');
      await one.waitForTimeout(150); // a quick presenter's pace
    }
  })();
  const two = await context.newPage();

  await opensSongs(two, url);
  for (let i = 0; i < 5; i++) {
    const started = Date.now();
    await two.reload();
    await expect(two.getByTestId('status')).toBeVisible();
    expect(Date.now() - started).toBeLessThan(3_000);
  }
  stepping.on = false;
  await steps;
});
