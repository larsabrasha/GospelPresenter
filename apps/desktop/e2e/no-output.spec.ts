// "Ingen utgång är på" under the live picture (issue 74, LIVE-R74): said in the window that presents while the picture
// shows nowhere, and never for a moment as a presentation starts or ends or the output is another.
import { chromium, expect, test, type Browser, type Page } from '@playwright/test';
import { type Desktop, launch, MUTED } from './apps.ts';
import { addScreen, addSongs, allowRemote, createPresentation, createSong, endPresentation, fromInfo, openAdmin, openPresentations, pair, setUpHost, startRow } from './flows.ts';

let host: Desktop | undefined;
let browser: Browser | undefined;
test.afterEach(async () => {
  await browser?.close();
  await host?.app.close();
  host = undefined;
  browser = undefined;
});

const TEXT = 'Ingen utgång är på';
const line = (page: Page) => page.getByText(TEXT, { exact: true });
const outputWindow = (page: Page) => page.getByRole('checkbox', { name: 'Utgångsfönster' });
/** The screen on a phone's Visning, green while an output shows the picture. */
const visningIcon = (page: Page) => page.getByRole('button', { name: 'Visning' }).locator('svg');
const start = (page: Page) => page.getByRole('button', { name: 'Starta presentation' }).click();

/** Longer than the page waits before it says it (SETTLED_MS in NoOutputLine.tsx): said by then, or not at all. */
const wouldHaveSaidIt = (page: Page) => page.waitForTimeout(2_500); // that something does not come has no event to wait for

/** Counts, from now on, the times the line is put on the page. */
async function countLines(page: Page): Promise<() => Promise<number>> {
  await page.evaluate((text) => {
    const w = window as unknown as { gpLines: number };
    w.gpLines = 0;
    let there = document.body.textContent.includes(text);
    new MutationObserver(() => {
      const now = document.body.textContent.includes(text);
      if (now && !there) w.gpLines++;
      there = now;
    }).observe(document.body, { subtree: true, childList: true, characterData: true });
  }, TEXT);
  return () => page.evaluate(() => (window as unknown as { gpLines: number }).gpLines);
}

/** A host with Söndag, one song in it, open and not started; with `screen`, a TV too, the saved screen Skärmen. */
async function prepared({ screen = false } = {}): Promise<{ page: Page; tv: Page | null }> {
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  let tv: Page | null = null;
  if (screen) {
    browser = await chromium.launch({ args: MUTED });
    tv = await browser.newPage({ locale: 'sv-SE' });
    await tv.goto(`${host.base}/display`);
    await openAdmin(page, 'Utgångar');
    await addScreen(page, tv, 'Skärmen');
    await page.goBack();
    await page.goBack();
  }
  await createSong(page, 'Sång A', [['Verse 1', 'A ett']]);
  await createPresentation(page, 'Söndag');
  await addSongs(page, ['Sång A']);
  return { page, tv };
}

test('with every output off the line stands under the live picture; an output switched on takes it away, off brings it back', async () => {
  const { page } = await prepared();

  await start(page);
  await page.getByRole('button', { name: 'Sång A 1' }).click();
  await expect(page.getByRole('button', { name: 'Sång A 1' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('status').filter({ hasText: TEXT })).toBeVisible();
  const picture = (await page.getByTestId('live-panel').locator('[data-live-picture]').boundingBox())!;
  expect((await line(page).boundingBox())!.y).toBeGreaterThanOrEqual(picture.y + picture.height);

  const [output] = await Promise.all([host!.app.waitForEvent('window'), outputWindow(page).check()]);
  await expect(line(page)).toHaveCount(0);
  await expect(output.getByTestId('slide-text')).toHaveText('A ett');

  await outputWindow(page).uncheck();
  await expect(line(page)).toBeVisible();
});

test('the line never comes as the output is another, nor as the presentation ends or starts with one on', async () => {
  const { page } = await prepared({ screen: true });
  const screen = page.getByRole('list', { name: 'Utgångar' }).getByLabel('Skärmen');
  await start(page);
  await outputWindow(page).check();
  await expect(line(page)).toHaveCount(0);
  const lines = await countLines(page);

  await outputWindow(page).uncheck();
  await screen.check();
  await endPresentation(page);
  await expect(page.getByTestId('live-panel')).toHaveCount(0);
  await start(page);
  await expect(screen).toBeChecked();
  await wouldHaveSaidIt(page);

  expect(await lines()).toBe(0);
});

test('a public output alone counts as one: whoever follows sees the picture', async () => {
  const { page } = await prepared();
  await openAdmin(page, 'Utgångar');
  await page.getByRole('button', { name: 'Skapa länk' }).click();
  await page.getByRole('dialog', { name: 'Skapa länk' }).getByLabel('Namn').fill('Foajén');
  await page.getByRole('dialog', { name: 'Skapa länk' }).getByRole('button', { name: 'Skapa' }).click();
  await page.getByRole('dialog', { name: 'Foajén' }).getByRole('button', { name: 'Stäng' }).click();
  await page.goBack();
  await page.goBack();
  await start(page);
  await expect(line(page)).toBeVisible();

  await page.getByRole('list', { name: 'Utgångar' }).getByLabel('Foajén').check();

  await expect(line(page)).toHaveCount(0);
});

test('a chosen screen without contact has its own Offline, and not the line too, nor a green Visning on a phone', async () => {
  const { page, tv } = await prepared({ screen: true });
  const screen = page.getByRole('list', { name: 'Utgångar' }).getByRole('listitem').filter({ hasText: 'Skärmen' });
  await start(page);
  await screen.getByRole('checkbox').check();
  const chosen = (await page.evaluate(() => sessionStorage.getItem('gp.outputs')))!;
  await tv!.close();
  await expect(line(page)).toBeVisible({ timeout: 20_000 }); // the screen gone for its 15 s is switched off

  // Chosen though not online, as when the page was reloaded while the screen was away.
  await page.evaluate((x) => sessionStorage.setItem('gp.outputs', x), chosen);
  await page.reload();
  await expect(screen.getByText('Offline')).toHaveClass(/text-orange/);
  await wouldHaveSaidIt(page);
  await expect(line(page)).toHaveCount(0);

  // On a phone Offline is first in Visning's sheet: its button does not promise a picture meanwhile.
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByTestId('phone-live-picture')).toBeVisible();
  await wouldHaveSaidIt(page);
  await expect(line(page)).toHaveCount(0);
  await expect(visningIcon(page)).not.toHaveClass(/text-green-500/);
});

test('on a phone the line stands under the picture and moves nothing as it comes', async () => {
  const { page } = await prepared();
  await page.setViewportSize({ width: 390, height: 844 });
  await start(page);
  const picture = page.getByTestId('phone-live-picture');
  const item = page.getByTestId('live-order').getByRole('button', { name: 'Sång A', exact: true });
  await item.evaluate(() => Promise.all(document.getAnimations().filter((a) => a.effect?.getComputedTiming().iterations !== Infinity).map((a) => a.finished)));
  await expect(line(page)).toHaveCount(0);
  const before = (await item.boundingBox())!;

  await expect(line(page)).toBeVisible();

  expect(await item.boundingBox()).toEqual(before);
  const [p, l] = [(await picture.boundingBox())!, (await line(page).boundingBox())!];
  expect(l.y).toBeGreaterThanOrEqual(p.y + p.height);
  expect(l.y + l.height).toBeLessThanOrEqual(before.y);

  // Lying down, under the picture's column, on the screen.
  await page.setViewportSize({ width: 844, height: 390 });
  await expect(line(page)).toBeInViewport({ ratio: 1 });
});

test('a phone that controls says nothing of the outputs, which it does not know', async () => {
  const { page } = await prepared();
  await start(page);
  await allowRemote(page);
  await expect(line(page)).toBeVisible();
  browser = await chromium.launch({ args: MUTED });
  const phone = await browser.newPage({ locale: 'sv-SE', viewport: { width: 390, height: 844 } });
  await phone.goto(host!.base);
  await pair(page, phone, 'Telefonen');
  await phone.getByRole('list', { name: 'Visas just nu' }).getByRole('link', { name: 'Ta kontroll' }).click();
  await expect(phone.getByTestId('phone-live-picture')).toBeVisible();

  await wouldHaveSaidIt(phone);

  await expect(line(phone)).toHaveCount(0);
});

test('a browser reloaded with its output window still open does not say that none is on', async () => {
  const { page } = await prepared();
  browser = await chromium.launch({ args: MUTED });
  const tab = await (await browser.newContext({ locale: 'sv-SE' })).newPage();
  await tab.goto(host!.base);
  await pair(page, tab, 'Datorn');
  await openPresentations(tab);
  await (await startRow(tab, /Söndag/)).click();
  await start(tab);
  await expect(line(tab)).toBeVisible();
  const [output] = await Promise.all([tab.waitForEvent('popup'), outputWindow(tab).check()]);
  await output.getByTestId('output').waitFor();
  await expect(line(tab)).toHaveCount(0);

  await tab.reload();
  await expect(tab.getByTestId('live-panel')).toBeVisible();
  await wouldHaveSaidIt(tab);

  await expect(line(tab)).toHaveCount(0);
});

test('a second tab with the same presentation is quiet while the first shows it on a screen, and says it once the screen is off', async () => {
  const { page } = await prepared({ screen: true });
  const context = await browser!.newContext({ locale: 'sv-SE' });
  const first = await context.newPage();
  await first.goto(host!.base);
  await pair(page, first, 'Datorn');
  await openPresentations(first);
  await (await startRow(first, /Söndag/)).click();
  await start(first);
  const screen = first.getByRole('list', { name: 'Utgångar' }).getByLabel('Skärmen');
  await screen.check();
  const second = await context.newPage();
  await second.goto(first.url());
  await expect(second.getByTestId('live-panel')).toBeVisible();

  await wouldHaveSaidIt(second);
  await expect(line(second)).toHaveCount(0);

  await screen.uncheck();
  await expect(line(first)).toBeVisible();
  await expect(line(second)).toBeVisible();
});

test('on a phone Visning is green with a temporary screen alone, as the line is gone', async () => {
  const { page } = await prepared();
  await start(page);
  browser = await chromium.launch({ args: MUTED });
  const tv = await browser.newPage({ locale: 'sv-SE' });
  await tv.goto(`${host!.base}/display`);
  await expect(tv.getByTestId('display-pin')).toHaveText(/^\d{6}$/);
  const code = (await tv.getByTestId('display-pin').textContent())!;
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(line(page)).toBeVisible();
  await expect(visningIcon(page)).not.toHaveClass(/text-green-500/);

  await fromInfo(page, 'Anslut tillfällig utgång');
  const dialog = page.getByRole('dialog', { name: 'Anslut tillfällig utgång' });
  for (const [i, d] of [...code].entries()) await dialog.getByLabel(`Siffra ${i + 1}`).fill(d);
  await dialog.getByRole('button', { name: 'Stäng', exact: true }).click();

  await expect(line(page)).toHaveCount(0);
  await expect(visningIcon(page)).toHaveClass(/text-green-500/);
});
