// Avsluta presentation counts once it is confirmed, though the page is left while the live picture still fades
// (liveMotion.ts; issue 75): the output window closes, a TV goes black, and nothing presents it again.
import { chromium, expect, test, type Browser, type Page } from '@playwright/test';
import { type Desktop, launch, MUTED } from './apps.ts';
import { addScreen, addSongs, createPresentation, createSong, endPresentation, openAdmin, setUpHost, startPage } from './flows.ts';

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
