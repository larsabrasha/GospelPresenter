// "Ingen utgång är på" under the live picture (issue 74, LIVE-R74): said in the window that presents while the picture
// shows nowhere, and never for a moment as a presentation starts or ends or the output is another. On a phone the button
// under Släck says it, and by name what the picture shows on (issue 115, LIVE-R77); and the row Annan skärm (LIVE-R78).
import { chromium, devices, expect, test, type Browser, type Locator, type Page } from '@playwright/test';
import { type Desktop, launch, MUTED } from './apps.ts';
import { addScreen, addSongs, allowRemote, createOverlay, createPresentation, createSong, endPresentation, fromInfo, openAdmin, openPresentations, pair, setUpHost, startRow } from './flows.ts';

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
const outputWindow = (page: Page) => page.getByRole('checkbox', { name: 'Annan skärm' });
/** A phone's button for the outputs, under Släck; its icon is green while one shows the picture. */
const visning = (page: Page) => page.getByRole('toolbar', { name: 'Utgångar' }).getByRole('button', { name: /^Visning/ });
const visningIcon = (page: Page) => visning(page).locator('svg');
const PHONE = { width: 390, height: 844 };
/** The smallest phone and a usual one, upright and lying down. */
const PHONES = [{ width: 320, height: 568 }, PHONE, { width: 844, height: 390 }, { width: 568, height: 320 }];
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

/** Makes a public output: a link to follow along with. */
async function createLink(page: Page, name: string) {
  await openAdmin(page, 'Utgångar');
  await page.getByRole('button', { name: 'Skapa länk' }).click();
  await page.getByRole('dialog', { name: 'Skapa länk' }).getByLabel('Namn').fill(name);
  await page.getByRole('dialog', { name: 'Skapa länk' }).getByRole('button', { name: 'Skapa' }).click();
  await page.getByRole('dialog', { name }).getByRole('button', { name: 'Stäng' }).click();
  await page.goBack();
  await page.goBack();
}

/** Switches outputs on or off in a phone's Visning, and closes it. */
async function inVisning(page: Page, outputs: Record<string, boolean>) {
  await visning(page).click();
  const sheet = page.getByRole('dialog', { name: 'Visning' });
  for (const [name, on] of Object.entries(outputs)) await sheet.getByLabel(name, { exact: true }).setChecked(on);
  await sheet.getByRole('button', { name: 'Stäng' }).click();
  await expect(sheet).toHaveCount(0);
}

/** A host with Söndag, one song in it, open and not started; with `screen`, a TV too, the saved screen of that name. */
async function prepared({ screen = '' } = {}): Promise<{ page: Page; tv: Page | null }> {
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  let tv: Page | null = null;
  if (screen) {
    browser = await chromium.launch({ args: MUTED });
    tv = await browser.newPage({ locale: 'sv-SE' });
    await tv.goto(`${host.base}/display`);
    await openAdmin(page, 'Utgångar');
    await addScreen(page, tv, screen);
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
  const { page } = await prepared({ screen: 'Skärmen' });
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
  await createLink(page, 'Foajén');
  await start(page);
  await expect(line(page)).toBeVisible();

  await page.getByRole('list', { name: 'Utgångar' }).getByLabel('Foajén').check();

  await expect(line(page)).toHaveCount(0);
});

test('a chosen screen without contact has its own Offline, and not the line too, nor a green Visning on a phone', async () => {
  const { page, tv } = await prepared({ screen: 'Skärmen' });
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

  // On a phone the button says so too, and does not promise a picture meanwhile.
  await page.setViewportSize(PHONE);
  await expect(visning(page)).toHaveText(/Skärmen\s*Offline$/);
  await wouldHaveSaidIt(page);
  await expect(line(page)).toHaveCount(0);
  await expect(visningIcon(page)).not.toHaveClass(/text-green-500/);
});

test('on a phone the button under Släck asks for an output, its icon in orange, as wide as Släck, and nothing moves as it does', async () => {
  const { page } = await prepared();
  await page.setViewportSize({ width: 320, height: 568 });
  await start(page);
  const clear = page.getByRole('button', { name: 'Släck' });
  const item = page.getByTestId('live-order').getByRole('button', { name: 'Sång A', exact: true });
  await item.evaluate(() => Promise.all(document.getAnimations().filter((a) => a.effect?.getComputedTiming().iterations !== Infinity).map((a) => a.finished)));
  const words = visning(page).getByText('Välj utgång');
  await expect(words).toBeVisible();
  await expect(visningIcon(page)).not.toHaveClass(/text-orange/);
  const before = [await item.boundingBox(), await visning(page).boundingBox()];

  await expect(visningIcon(page)).toHaveClass(/text-orange/);

  expect([await item.boundingBox(), await visning(page).boundingBox()]).toEqual(before);
  // Said by the button, so the line is a screen reader's alone.
  await expect(page.getByRole('status').filter({ hasText: TEXT })).toHaveClass('sr-only');
  for (const size of PHONES) {
    await page.setViewportSize(size);
    const [slack, outputs] = [(await clear.boundingBox())!, (await visning(page).boundingBox())!];
    expect(outputs.width).toBeCloseTo(slack.width, 0);
    expect(outputs.height).toBeGreaterThanOrEqual(44);
    await expect(visning(page)).toBeInViewport({ ratio: 1 });
    // On the smallest phone lying down there is no icon, so the words are in the orange there, and only there.
    const colour = (l: Locator) => l.evaluate((e) => getComputedStyle(e).color);
    expect((await colour(words)) !== (await colour(clear)), `${size.width} × ${size.height}`).toBe(!(await visningIcon(page).isVisible()));
  }
});

for (const [language, text] of [['sv', 'Välj utgång'], ['en', 'Pick output']] as const)
  test(`on every phone the button's words are whole: ${text}`, async () => {
    const { page } = await prepared();
    await start(page);
    await page.evaluate((x) => localStorage.setItem('language', x), language);
    await page.reload();

    for (const size of PHONES) {
      await page.setViewportSize(size);

      const words = page.getByText(text, { exact: true });
      await expect(words).toBeVisible();
      expect(await words.evaluate((e) => e.scrollWidth <= e.clientWidth), `whole at ${size.width} px`).toBe(true);
    }
  });

test('on a phone the button says what the picture shows on: one by name, several by number, Följ med alone as itself', async () => {
  const { page } = await prepared({ screen: 'Församlingshemmets stora sal' });
  await createLink(page, 'Följ med');
  await page.setViewportSize({ width: 320, height: 568 });
  await start(page);

  await inVisning(page, { 'Församlingshemmets stora sal': true });
  // Cut short to the eye, whole to a screen reader.
  await expect(visning(page)).toHaveAccessibleName('Visning: Församlingshemmets stora sal');
  expect(await visning(page).getByText('Församlingshemmets').evaluate((e) => e.scrollWidth > e.clientWidth)).toBe(true);
  await expect(visningIcon(page)).toHaveClass(/text-green-500/);

  await inVisning(page, { 'Följ med': true });
  await expect(visning(page)).toHaveAccessibleName('Visning: 2 utgångar');

  await inVisning(page, { 'Församlingshemmets stora sal': false });
  await expect(visning(page)).toHaveAccessibleName('Visning: Följ med');
  await expect(visningIcon(page)).toHaveClass(/text-green-500/);
});

test('a phone that controls says nothing of the outputs, which it does not know', async () => {
  const { page } = await prepared();
  await start(page);
  await allowRemote(page);
  await expect(line(page)).toBeVisible();
  browser = await chromium.launch({ args: MUTED });
  const phone = await browser.newPage({ locale: 'sv-SE', viewport: PHONE });
  await phone.goto(host!.base);
  await pair(page, phone, 'Telefonen');
  await phone.getByRole('list', { name: 'Visas just nu' }).getByRole('link', { name: 'Ta kontroll' }).click();
  await expect(phone.getByTestId('phone-live-picture')).toBeVisible();

  await wouldHaveSaidIt(phone);

  await expect(line(phone)).toHaveCount(0);
  const buttons = phone.getByRole('toolbar', { name: 'Utgångar' }).getByRole('button');
  await expect(buttons).toHaveText(['Släck']);

  // An overlay to switch on gives it a button, named for what is behind it.
  await createOverlay(page, 'Kollekt', 'Kollekt');
  await expect(buttons).toHaveText(['Släck', 'Överlägg']);
  await buttons.last().click();
  await expect(phone.getByRole('dialog').getByLabel('Kollekt')).toBeVisible();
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
  await tab.setViewportSize(PHONE);
  await expect(visning(tab)).toHaveAccessibleName('Visning: Annan skärm');
});

test('a second tab with the same presentation is quiet while the first shows it on a screen, and says it once the screen is off', async () => {
  const { page } = await prepared({ screen: 'Skärmen' });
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

test('a phone-wide second tab promises nothing while only the first shows the presentation on a screen', async () => {
  const { page } = await prepared({ screen: 'Skärmen' });
  const context = await browser!.newContext({ locale: 'sv-SE' });
  const first = await context.newPage();
  await first.goto(host!.base);
  await pair(page, first, 'Datorn');
  await openPresentations(first);
  await (await startRow(first, /Söndag/)).click();
  await start(first);
  await first.getByRole('list', { name: 'Utgångar' }).getByLabel('Skärmen').check();
  const second = await context.newPage();
  await second.setViewportSize(PHONE);

  await second.goto(first.url());

  await expect(visning(second)).toHaveAccessibleName('Visning: Utgångar');
  await expect(visningIcon(second)).not.toHaveClass(/text-green-500/);
});

test('on a phone Visning is green with a temporary screen alone, as the line is gone', async () => {
  const { page } = await prepared();
  await start(page);
  browser = await chromium.launch({ args: MUTED });
  const tv = await browser.newPage({ locale: 'sv-SE' });
  await tv.goto(`${host!.base}/display`);
  await expect(tv.getByTestId('display-pin')).toHaveText(/^\d{6}$/);
  const code = (await tv.getByTestId('display-pin').textContent())!;
  await page.setViewportSize(PHONE);
  await expect(line(page)).toBeVisible();
  await expect(visningIcon(page)).not.toHaveClass(/text-green-500/);

  await fromInfo(page, 'Anslut tillfällig utgång');
  const dialog = page.getByRole('dialog', { name: 'Anslut tillfällig utgång' });
  for (const [i, d] of [...code].entries()) await dialog.getByLabel(`Siffra ${i + 1}`).fill(d);
  await dialog.getByRole('button', { name: 'Stäng', exact: true }).click();

  await expect(line(page)).toHaveCount(0);
  await expect(visningIcon(page)).toHaveClass(/text-green-500/);
  await expect(visning(page)).toHaveAccessibleName('Visning: Tillfällig utgång (1)');
});

test("a phone's browser has no row for another screen, and with no output at all one to connect one", async () => {
  const { page } = await prepared();
  browser = await chromium.launch({ args: MUTED });
  const phone = await (await browser.newContext({ locale: 'sv-SE', viewport: PHONE, userAgent: devices['iPhone 13'].userAgent })).newPage();
  await phone.goto(host!.base);
  await pair(page, phone, 'Telefonen');
  await openPresentations(phone);
  await (await startRow(phone, /Söndag/)).click();
  await start(phone);
  await visning(phone).click();
  const sheet = phone.getByRole('dialog', { name: 'Visning' });
  await expect(sheet.getByRole('list', { name: 'Utgångar' }).getByRole('listitem')).toHaveCount(1);
  await expect(outputWindow(phone)).toHaveCount(0);

  await sheet.getByRole('button', { name: /^Anslut tillfällig utgång/ }).click();

  await expect(phone.getByRole('dialog', { name: 'Anslut tillfällig utgång' })).toBeVisible();
});

test('in Chrome with another screen the row first asks which, then has that screen by name with its switch', async () => {
  const { page } = await prepared();
  browser = await chromium.launch({ args: MUTED });
  const tab = await (await browser.newContext({ locale: 'sv-SE' })).newPage();
  // A headless Chrome has one screen: another is made up, and the answer yes.
  await tab.addInitScript(() => {
    const screenAt = (label: string, availLeft: number) => ({ label, availLeft, availTop: 0, availWidth: 1280, availHeight: 720 });
    const own = screenAt('Inbyggd skärm', 0);
    Object.defineProperty(Screen.prototype, 'isExtended', { get: () => true });
    Object.assign(window, { getScreenDetails: () => Promise.resolve({ screens: [own, screenAt('EPSON PJ', 1280)], currentScreen: own, addEventListener() {} }) });
  });
  await tab.goto(host!.base);
  await pair(page, tab, 'Datorn');
  await openPresentations(tab);
  await (await startRow(tab, /Söndag/)).click();
  await start(tab);
  await expect(tab.getByText('Annan skärm', { exact: true })).toBeVisible();
  await expect(outputWindow(tab)).toHaveCount(0);

  await tab.getByRole('button', { name: 'Välj skärm' }).click();

  await expect(tab.getByRole('checkbox', { name: 'EPSON PJ' })).not.toBeChecked();
  await expect(tab.getByRole('button', { name: 'Välj skärm' })).toHaveCount(0);
  await expect(tab.getByText('Annan skärm', { exact: true })).toHaveCount(0);
});

test('in Chrome with another screen a window still open after a reload keeps the switch, which finds that window again', async () => {
  const { page } = await prepared();
  browser = await chromium.launch({ args: MUTED });
  const context = await browser.newContext({ locale: 'sv-SE' });
  const tab = await context.newPage();
  await tab.goto(host!.base);
  await pair(page, tab, 'Datorn');
  await openPresentations(tab);
  await (await startRow(tab, /Söndag/)).click();
  await start(tab);
  const [output] = await Promise.all([tab.waitForEvent('popup'), outputWindow(tab).check()]);
  await output.getByTestId('output').waitFor();

  // Another screen is plugged in, as the page sees from here on.
  await tab.addInitScript(() => Object.defineProperty(Screen.prototype, 'isExtended', { get: () => true }));
  await tab.reload();
  await expect(outputWindow(tab)).toBeVisible();
  await expect(tab.getByRole('button', { name: 'Välj skärm' })).toHaveCount(0);
  await outputWindow(tab).check();
  await expect(tab.getByText('Flytta fönstret till skärmen')).toBeVisible();
  expect(context.pages()).toHaveLength(2);

  await output.close();
  await expect(tab.getByRole('button', { name: 'Välj skärm' })).toBeVisible();
});

test('in a browser with no other screen the row opens a window, and says the next step once it is open', async () => {
  const { page } = await prepared();
  browser = await chromium.launch({ args: MUTED });
  const tab = await (await browser.newContext({ locale: 'sv-SE' })).newPage();
  await tab.goto(host!.base);
  await pair(page, tab, 'Datorn');
  await openPresentations(tab);
  await (await startRow(tab, /Söndag/)).click();
  await start(tab);
  await expect(tab.getByText('Öppnar ett fönster att flytta dit')).toBeVisible();
  await expect(tab.getByRole('button', { name: 'Välj skärm' })).toHaveCount(0);

  await Promise.all([tab.waitForEvent('popup'), outputWindow(tab).check()]);

  await expect(tab.getByText('Flytta fönstret till skärmen')).toBeVisible();
});
