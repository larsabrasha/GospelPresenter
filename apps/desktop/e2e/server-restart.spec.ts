// The server starts again while someone presents (spec 04 LIVE-R24, issue 71). The host is the server here, a laptop
// presents, a TV shows it as a saved screen (/display) and a phone follows a public output (/watch). Who reaches the
// new server first decides what it knows, so the TV has a network of its own (network.ts) that the test holds back
// until the laptop has reported: by itself the TV is mostly first, and nothing goes wrong (chaos.spec.ts).
import { once } from 'node:events';
import { chromium, expect, test, type Browser, type Page } from '@playwright/test';
import { type Desktop, launch, MUTED, testPort } from './apps.ts';
import { addScreen, addSongs, closeAdmin, createPresentation, createSong, createUser, endPresentation, openAdmin, openPresentations, pair, setUpHost, startRow } from './flows.ts';
import { link, type Link } from './network.ts';

let host: Desktop | undefined;
let laptop: Desktop | undefined;
let browser: Browser | undefined;
let tvNet: Link | undefined;
test.afterEach(async () => {
  await browser?.close();
  await laptop?.app.close();
  await host?.app.close();
  await tvNet?.close();
  host = laptop = browser = tvNet = undefined;
});

// Three starts to set up, up to three restarts, and the waits for the laptop's reconnects after them (LIVE-R51).
test.setTimeout(240_000);

/** How long a device may take to find the server again: its live socket retries after 0, 2, 5, 10 s and then every 30 s. */
const BACK = 45_000;

/** The laptop presents Sång A's first slide on the TV and to the phone. */
async function service(): Promise<{ page: Page; tv: Page; phone: Page; outputs: ReturnType<Page['getByRole']> }> {
  host = await launch({ port: testPort() });
  await setUpHost(host);
  await createUser(host.page, 'Bo', 'bo@kyrkan.se', 'Admin');
  browser = await chromium.launch({ args: MUTED });
  tvNet = await link(host.base);
  const tv = await browser.newPage({ locale: 'sv-SE' });
  await tv.goto(`${tvNet.base}/display`);
  await openAdmin(host.page, 'Utgångar');
  await addScreen(host.page, tv, 'Kyrksal');
  await host.page.getByRole('button', { name: 'Skapa länk' }).click();
  const make = host.page.getByRole('dialog', { name: 'Skapa länk' });
  await make.getByLabel('Namn').fill('Kyrkkaffet');
  await make.getByRole('button', { name: 'Skapa' }).click();
  const made = host.page.getByRole('dialog', { name: 'Kyrkkaffet' });
  const phone = await browser.newPage({ locale: 'sv-SE' });
  await phone.goto(await made.getByLabel('Länk').inputValue());
  await made.getByRole('button', { name: 'Stäng' }).click();
  await closeAdmin(host.page);
  await createSong(host.page, 'Sång A', [['Verse 1', 'Vers ett'], ['Verse 2', 'Vers två'], ['Verse 3', 'Vers tre'], ['Verse 4', 'Vers fyra']]);
  await createPresentation(host.page, 'Söndag');
  await addSongs(host.page, ['Sång A']);

  laptop = await launch({ server: host.base });
  const page = laptop.page;
  await pair(host.page, page, 'Bos dator', 'Bo');
  await expect(page.getByTestId('status')).toHaveText(/^Synkad$/, { timeout: 10_000 });
  await openPresentations(page);
  await (await startRow(page, 'Söndag')).click();
  await page.getByRole('button', { name: 'Starta presentation' }).click();
  await page.getByRole('button', { name: 'Sång A 1' }).click();
  const outputs = page.getByRole('list', { name: 'Utgångar' });
  await outputs.getByLabel('Kyrksal').check();
  await outputs.getByLabel('Kyrkkaffet').check();
  await expect(tv.getByTestId('slide-text')).toHaveText('Vers ett', { timeout: 5_000 });
  await expect(phone.getByTestId('watch-text')).toHaveText('Vers ett', { timeout: 5_000 });
  return { page, tv, phone, outputs };
}

/** The server goes, by a stop or as a crash, and the laptop has noticed. Returns how to start it again on its data. */
async function serverGone(page: Page, how: 'stopped' | 'crashed' = 'stopped') {
  const { app, dataDir, port } = host!;
  if (how === 'crashed') {
    const exited = once(app.process(), 'exit');
    app.process().kill('SIGKILL');
    await exited;
  } else await app.close();
  host = undefined;
  await expect(page.getByTestId('status')).toContainText('Offline', { timeout: 10_000 });
  return async () => {
    host = await launch({ port, dataDir });
  };
}

/** Notes from now on whenever the TV draws no slide: its name, black or a code. Read with `emptied`. */
const watchForEmpty = (tv: Page) =>
  tv.evaluate(() => {
    const seen: string[] = [];
    (globalThis as { gpEmptied?: string[] }).gpEmptied = seen;
    const look = () => {
      const empty = document.querySelector('[data-testid="display-idle"], [data-testid="display-black"], [data-testid="display-pairing"]');
      if (empty) seen.push(empty.getAttribute('data-testid')!);
    };
    new MutationObserver(look).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-testid'] });
    look();
  });
const emptied = (tv: Page) => tv.evaluate(() => (globalThis as { gpEmptied?: string[] }).gpEmptied);

test('the server starts again three times while presenting: a screen keeps its last slide, follows on by itself and is still switched on, though the presenter is back first', async () => {
  const { page, tv, phone, outputs } = await service();
  await watchForEmpty(tv);

  const verses = ['Vers ett', 'Vers två', 'Vers tre', 'Vers fyra'];
  for (const [i, how] of (['stopped', 'crashed', 'stopped'] as const).entries()) {
    tvNet!.cut();
    const start = await serverGone(page, how);
    await page.keyboard.press('PageDown'); // the presenter goes on meanwhile
    await expect(tv.getByTestId('slide-text')).toHaveText(verses[i]!);
    await start();
    // The phone shows the new slide: the laptop has reported to the new server, which has heard nothing from the TV.
    await expect(phone.getByTestId('watch-text')).toHaveText(verses[i + 1]!, { timeout: BACK });
    await expect(outputs.getByLabel('Kyrksal')).toBeChecked();
    await expect(tv.getByTestId('slide-text')).toHaveText(verses[i]!);
    tvNet!.restore();

    await expect(tv.getByTestId('slide-text')).toHaveText(verses[i + 1]!, { timeout: 10_000 });
    await expect(outputs.getByLabel('Kyrksal')).toBeChecked();
  }
  expect(await emptied(tv)).toEqual([]);
});

test('a screen switched off while the server was away does not come back when it starts again, though the screen is back first', async () => {
  const { page, tv, phone, outputs } = await service();
  const start = await serverGone(page);
  await outputs.getByLabel('Kyrksal').uncheck();
  await page.keyboard.press('PageDown');

  await start();

  await expect(phone.getByTestId('watch-text')).toHaveText('Vers två', { timeout: BACK });
  await expect(tv.getByTestId('display-idle')).toContainText('Kyrksal', { timeout: 10_000 });
  await page.keyboard.press('PageDown');
  await expect(phone.getByTestId('watch-text')).toHaveText('Vers tre', { timeout: 5_000 });
  await expect(tv.getByTestId('display-idle')).toContainText('Kyrksal');
  await expect(outputs.getByLabel('Kyrksal')).not.toBeChecked();
});

test('a presentation stopped while the server was away is gone from the screen and the phones once it is back', async () => {
  const { page, tv, phone } = await service();
  const start = await serverGone(page);
  await endPresentation(page);
  await expect(tv.getByTestId('slide-text')).toHaveText('Vers ett'); // no one could tell it yet

  await start();

  // The screen's name when its page is back after the laptop, black when it was first (Display.razor).
  await expect(tv.getByTestId('display-idle').or(tv.getByTestId('display-black'))).toBeVisible({ timeout: BACK });
  await expect(phone.getByTestId('watch-waiting')).toBeVisible({ timeout: BACK });
});
