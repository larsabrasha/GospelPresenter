// Avsluta presentation counts once it is confirmed, though the page is left while the live picture still fades
// (liveMotion.ts; issue 75): the output window closes, a TV goes black, and nothing presents it again. What another tab
// has started meanwhile goes on.
import { chromium, expect, test, type Browser, type Page } from '@playwright/test';
import { type Desktop, launch, MUTED } from './apps.ts';
import { addScreen, addSongs, createPresentation, createSong, endPresentation, openAdmin, openPresentations, pair, setUpHost, startPage, startRow } from './flows.ts';

let host: Desktop | undefined;
let browser: Browser | undefined;
test.afterEach(async () => {
  await browser?.close();
  await host?.app.close();
  host = undefined;
  browser = undefined;
});

/** A host presenting "A ett" in its output window and on a TV, a saved screen, which gets it from the server. */
async function presenting(): Promise<{ page: Page; output: Page; screen: Page }> {
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  browser = await chromium.launch({ args: MUTED });
  const screen = await browser.newPage({ locale: 'sv-SE' });
  await screen.goto(`${host.base}/display`);
  await openAdmin(page, 'Utgångar');
  await addScreen(page, screen, 'Skärmen');
  await page.goBack();
  await page.goBack();
  await createSong(page, 'Sång A', [['Verse 1', 'A ett']]);
  await createPresentation(page, 'Söndag');
  await addSongs(page, ['Sång A']);
  await page.getByRole('button', { name: 'Starta presentation' }).click();
  const [output] = await Promise.all([host.app.waitForEvent('window'), page.getByRole('checkbox', { name: 'Utgångsfönster' }).check()]);
  await page.getByRole('list', { name: 'Utgångar' }).getByLabel('Skärmen').check();
  await page.getByRole('button', { name: 'Sång A 1' }).click();
  await expect(output.getByTestId('slide-text')).toHaveText('A ett');
  await expect(screen.getByTestId('slide-text')).toHaveText('A ett', { timeout: 10_000 });
  return { page, output, screen };
}

/**
 * Avsluta confirmed, its animation held at its first frame: however slow the test, what it does next to the page comes
 * while the picture fades, never after.
 */
async function endWithAnimationHeld(page: Page) {
  await page.evaluate(() => {
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (...args) {
      const animation = animate.apply(this, args);
      animation.pause();
      return animation;
    };
  });
  await endPresentation(page);
  await expect(page.getByRole('dialog', { name: 'Avsluta presentation' })).toHaveCount(0);
  await expect(page.getByTestId('live-panel')).toBeVisible();
}

test('going back while Avsluta still fades the picture ends the presentation', async () => {
  const { page, output, screen } = await presenting();
  await endWithAnimationHeld(page);

  await Promise.all([output.waitForEvent('close', { timeout: 10_000 }), page.getByRole('link', { name: 'Tillbaka till presentationerna' }).click()]);

  await expect(screen.getByTestId('display-black')).toBeVisible({ timeout: 10_000 });
  await expect(startPage(page)).toBeVisible();
  await expect(page.getByRole('link', { name: /^Visas just nu/ })).toHaveCount(0);
});

test('a reload while Avsluta still fades the picture ends the presentation', async () => {
  const { page, output, screen } = await presenting();
  await endWithAnimationHeld(page);

  await Promise.all([output.waitForEvent('close', { timeout: 10_000 }), page.reload()]);

  await expect(screen.getByTestId('display-black')).toBeVisible({ timeout: 10_000 });
  await expect(page.getByRole('button', { name: 'Starta presentation' })).toBeVisible();
  await expect(page.getByTestId('live-panel')).toHaveCount(0);
});

test('the page put in the background while Avsluta still fades the picture ends the presentation', async () => {
  const { page, output, screen } = await presenting();
  await endWithAnimationHeld(page);

  // As a phone locked or another app opened tells the page: a test's window cannot be hidden, so the event is sent.
  await Promise.all([
    output.waitForEvent('close', { timeout: 10_000 }),
    page.evaluate(() => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
      document.dispatchEvent(new Event('visibilitychange'));
    }),
  ]);

  await expect(screen.getByTestId('display-black')).toBeVisible({ timeout: 10_000 });
  await expect(page.getByTestId('live-panel')).toHaveCount(0);
});

/**
 * Lets a tab hear nothing from the others while suspended, and all of it at once when it runs again, as when a browser
 * suspends a tab out of sight. Run before the page's own scripts.
 */
function suspendable() {
  const w = window as unknown as { gpSuspend: () => void; gpResume: () => void };
  let waiting: (() => void)[] | null = null;
  w.gpSuspend = () => void (waiting = []);
  w.gpResume = () => {
    const heard = waiting ?? [];
    waiting = null;
    for (const tell of heard) tell();
  };
  const listen = BroadcastChannel.prototype.addEventListener;
  BroadcastChannel.prototype.addEventListener = function (this: BroadcastChannel, type: string, fn: EventListener) {
    listen.call(this, type, (e: Event) => (waiting ? void waiting.push(() => fn(e)) : fn(e)));
  };
}

test('an Avsluta cut short in a suspended tab leaves what another tab has started meanwhile', async () => {
  host = await launch();
  await setUpHost(host);
  browser = await chromium.launch({ args: MUTED });
  const context = await browser.newContext({ locale: 'sv-SE' });
  const first = await context.newPage();
  await first.addInitScript(suspendable);
  await first.goto(host.base);
  await pair(host.page, first, 'Datorn');
  await expect(startPage(first)).toBeVisible();
  await createPresentation(first, 'Torsdag');
  await openPresentations(first);
  await createPresentation(first, 'Söndag');
  await first.getByRole('button', { name: 'Starta presentation' }).click();
  const second = await context.newPage();
  await second.goto(first.url());
  await expect(second.getByTestId('live-panel')).toBeVisible();
  await endWithAnimationHeld(first);

  await first.evaluate(() => (window as unknown as { gpSuspend: () => void }).gpSuspend());
  await endPresentation(second);
  await openPresentations(second);
  await (await startRow(second, /Torsdag/)).click();
  await second.getByRole('button', { name: 'Starta presentation' }).click();
  await expect(second.getByTestId('live-panel')).toBeVisible();
  await first.evaluate(() => (window as unknown as { gpResume: () => void }).gpResume());

  await expect(first.getByTestId('live-panel')).toHaveCount(0);
  await openPresentations(first);
  await expect(first.getByRole('link', { name: 'Visas just nu: Torsdag' })).toBeVisible();
  await expect(second.getByTestId('live-panel')).toBeVisible();
});
