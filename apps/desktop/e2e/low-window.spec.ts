// A presentation in a computer's window zoomed to 400 % (issue 80, LIVE-R79; WCAG 1.4.10): 1280 × 1024 is then
// 320 × 256. It is one column that scrolls as one page, with nothing over it; a phone lying down keeps its two columns.
import { expect, test, type Locator, type Page } from '@playwright/test';
import { launch, type Desktop } from './apps.ts';
import { addSongs, createOverlay, createPresentation, createSong, setUpHost } from './flows.ts';

let host: Desktop | undefined;
test.afterEach(async () => {
  await host?.app.close();
  host = undefined;
});

const ZOOMED = { width: 320, height: 256 };

/** Söndag with two songs, the first of three parts, open in a window zoomed in, and started. */
async function presentedZoomedIn({ overlay = '' } = {}): Promise<Page> {
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  if (overlay) await createOverlay(page, overlay, overlay);
  await createSong(page, 'Sång A', [['Verse 1', 'A ett'], ['Verse 2', 'A två'], ['Verse 3', 'A tre']]);
  await createSong(page, 'Sång B', [['Verse 1', 'B ett']]);
  await createPresentation(page, 'Söndag');
  await addSongs(page, ['Sång A', 'Sång B']);
  await page.setViewportSize(ZOOMED);
  await page.getByRole('button', { name: 'Starta presentation' }).click();
  await expect(page.getByTestId('phone-live-picture')).toBeVisible();
  // The picture's room opens for a moment after the start, and what is measured moves meanwhile (liveMotion.ts).
  await order(page).evaluate(() => Promise.allSettled(document.getAnimations().filter((a) => a.effect?.getComputedTiming().iterations !== Infinity).map((a) => a.finished)));
  return page;
}

const clear = (page: Page) => page.getByRole('button', { name: 'Släck' });
const outputs = (page: Page) => page.getByRole('toolbar', { name: 'Utgångar' }).getByRole('button', { name: /^Visning/ });
const order = (page: Page) => page.getByTestId('live-order');

/** Scrolled to, it is whole in the window, and what a press in its middle meets is itself, not something over it. */
async function reached(l: Locator) {
  await l.scrollIntoViewIfNeeded();
  await expect(l).toBeInViewport({ ratio: 1 });
  await l.click({ trial: true });
}

const whole = (words: Locator) => words.evaluate((e) => e.clientWidth > 0 && e.scrollWidth <= e.clientWidth);

test('zoomed to 400 % the live picture, Släck and the outputs are reached, and the words are whole', async () => {
  const page = await presentedZoomedIn();

  await order(page).getByRole('button', { name: 'Sång A', exact: true }).click();
  await order(page).getByRole('button', { name: 'Sång A 1', exact: true }).click();

  await reached(page.getByTestId('phone-live-picture'));
  await reached(clear(page));
  await reached(outputs(page));
  expect(await whole(outputs(page).getByText('Välj utgång'))).toBe(true);
  expect(await whole(order(page).getByText('Sång A', { exact: true }))).toBe(true);
});

test('zoomed to 400 % no round button lies over the running order, and each is reached at its foot', async () => {
  const page = await presentedZoomedIn();

  for (const name of ['Lägg till', 'Fäll ut alla']) {
    const button = page.getByTestId('phone-live').getByRole('button', { name, exact: true });
    const list = (await order(page).boundingBox())!;
    expect((await button.boundingBox())!.y, name).toBeGreaterThanOrEqual(list.y + list.height);
    await reached(button);
  }
});

test('zoomed to 400 % a slide shown by the keys leaves Släck in place, and one made ready is scrolled to', async () => {
  const page = await presentedZoomedIn();

  await page.keyboard.press('Space');
  await expect(order(page).getByRole('button', { name: 'Sång A 1', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(clear(page)).toBeInViewport({ ratio: 1 });

  await page.keyboard.press('ArrowRight');
  await expect(order(page).getByRole('button', { name: 'Sång A 2', exact: true })).toBeInViewport({ ratio: 1 });
});

test('zoomed to 400 % items are ticked and removed in Markera', async () => {
  const page = await presentedZoomedIn();
  await page.getByRole('button', { name: 'Mer om Sång B' }).click();
  await page.getByRole('dialog', { name: 'Sång B' }).getByRole('button', { name: 'Markera' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await reached(page.getByTestId('phone-live').getByRole('button', { name: 'Sång A', exact: true }));
  await reached(page.getByTestId('phone-live').getByRole('button', { name: /^Ta bort/ }));
});

test('zoomed to 400 % Visning scrolls to its last switch, and its ✕ is there', async () => {
  const page = await presentedZoomedIn({ overlay: 'Kollekt' });

  await outputs(page).click();

  const sheet = page.getByRole('dialog', { name: 'Visning' });
  await reached(sheet.getByRole('button', { name: 'Stäng' }));
  await reached(sheet.getByLabel('Annan skärm', { exact: true }));
  await reached(sheet.getByLabel('Kollekt', { exact: true }));
});

test('the smallest phone lying down keeps its two columns, the + floating over the running order', async () => {
  const page = await presentedZoomedIn();

  await page.setViewportSize({ width: 568, height: 320 });

  const list = (await order(page).boundingBox())!;
  const picture = (await page.getByTestId('phone-live-picture').boundingBox())!;
  const add = (await page.getByTestId('phone-live').getByRole('button', { name: 'Lägg till', exact: true }).boundingBox())!;
  expect(picture.x).toBeGreaterThanOrEqual(list.x + list.width);
  expect(add.x + add.width).toBeLessThanOrEqual(list.x + list.width);
  expect(add.y + add.height).toBeLessThanOrEqual(list.y + list.height);
});
