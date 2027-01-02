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

const UPRIGHT = { width: 390, height: 844 };

/** Söndag with two songs, the first of `verses` parts, open in a window zoomed in. */
async function openedZoomedIn({ overlay = '', verses = 3 } = {}): Promise<Page> {
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  if (overlay) await createOverlay(page, overlay, overlay);
  await createSong(page, 'Sång A', Array.from({ length: verses }, (_, i): [string, string] => [`Verse ${(i % 6) + 1}`, `A rad ${i + 1}`]));
  await createSong(page, 'Sång B', [['Verse 1', 'B ett']]);
  await createPresentation(page, 'Söndag');
  await addSongs(page, ['Sång A', 'Sång B']);
  await page.setViewportSize(ZOOMED);
  await expect(order(page)).toBeVisible();
  return page;
}

async function start(page: Page) {
  await page.getByRole('button', { name: 'Starta presentation' }).click();
  await expect(page.getByTestId('phone-live-picture')).toBeVisible();
  // The picture's room opens for a moment after the start, and what is measured moves meanwhile (liveMotion.ts).
  await order(page).evaluate(() => Promise.allSettled(document.getAnimations().filter((a) => a.effect?.getComputedTiming().iterations !== Infinity).map((a) => a.finished)));
}

async function presentedZoomedIn(o: { overlay?: string; verses?: number } = {}): Promise<Page> {
  const page = await openedZoomedIn(o);
  await start(page);
  return page;
}

const clear = (page: Page) => page.getByRole('button', { name: 'Släck' });
const outputs = (page: Page) => page.getByRole('toolbar', { name: 'Utgångar' }).getByRole('button', { name: /^Visning/ });
const order = (page: Page) => page.getByTestId('live-order');
const verse = (page: Page, n: number) => order(page).getByRole('button', { name: `Sång A ${n}`, exact: true });
const round = (page: Page, name: string) => page.getByTestId('phone-live').getByRole('button', { name, exact: true });

/** The page is drawn for its new size or place, and has scrolled itself after it if it does. */
const drawn = (page: Page) => page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => r())))));

/** Scrolled to, it is whole in the window, and what a press in its middle meets is itself, not something over it. */
async function reached(l: Locator) {
  await l.scrollIntoViewIfNeeded();
  await expect(l).toBeInViewport({ ratio: 0.97 }); // a scroll stops at a whole pixel, up to half a one short (Linux)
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

test('in a low, wide window the live picture leaves room for Släck and the outputs, their words whole', async () => {
  const page = await presentedZoomedIn();

  // A phone's browser lying down, its bars taking the height; 640 px is where the buttons get their icons (issue 139).
  for (const [width, height] of [[568, 232], [640, 300], [800, 300], [1000, 300]] as const) {
    await page.setViewportSize({ width, height });
    await drawn(page);
    for (const l of [page.getByTestId('phone-live-picture'), clear(page), outputs(page)]) await expect(l, `${width} × ${height}`).toBeInViewport({ ratio: 1 });
    expect(await whole(outputs(page).getByText('Välj utgång')), `${width} × ${height}`).toBe(true);
  }
});

test('zoomed to 400 % a start from far down in the list shows the picture, Släck and the outputs', async () => {
  const page = await openedZoomedIn({ verses: 12 });
  await order(page).getByRole('button', { name: 'Sång A', exact: true }).click();
  await verse(page, 12).scrollIntoViewIfNeeded();

  await start(page);

  for (const l of [page.getByTestId('phone-live-picture'), clear(page), outputs(page)]) await expect(l).toBeInViewport({ ratio: 1 });
});

test('zoomed to 400 % a slide shown by the keys is scrolled to when the live picture is out of view', async () => {
  const page = await presentedZoomedIn({ verses: 12 });
  await page.keyboard.press('Space');
  await expect(verse(page, 1)).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Mer om Sång B' }).scrollIntoViewIfNeeded();
  await expect(page.getByTestId('phone-live-picture')).not.toBeInViewport();

  await page.keyboard.press('Space');

  await expect(verse(page, 2)).toHaveAttribute('aria-pressed', 'true');
  await expect(verse(page, 2)).toBeInViewport({ ratio: 1 });
});

test('zoomed in far down in the list the live picture and Släck are in view, and zoomed out the slide shown is', async () => {
  const page = await presentedZoomedIn({ verses: 20 });
  await page.setViewportSize(UPRIGHT);
  await order(page).getByRole('button', { name: 'Sång A', exact: true }).click();
  await verse(page, 20).click();
  await expect(verse(page, 20)).toHaveAttribute('aria-pressed', 'true');

  // Twice: the browser gives the page back where it was scrolled the time before.
  for (let i = 0; i < 2; i++) {
    await page.setViewportSize(ZOOMED);
    for (const l of [page.getByTestId('phone-live-picture'), clear(page)]) await expect(l).toBeInViewport({ ratio: 1 });
    await verse(page, 20).scrollIntoViewIfNeeded();

    await page.setViewportSize(UPRIGHT);
    await expect(verse(page, 20)).toBeInViewport({ ratio: 1 });
  }
});

test('zoomed in while looking at another item the live picture and Släck are in view', async () => {
  const page = await presentedZoomedIn({ verses: 20 });
  await page.setViewportSize(UPRIGHT);
  await order(page).getByRole('button', { name: 'Sång A', exact: true }).click();
  await verse(page, 1).click();
  await order(page).getByRole('button', { name: 'Sång B', exact: true }).click();
  await order(page).getByRole('button', { name: 'Sång B 1', exact: true }).scrollIntoViewIfNeeded();

  await page.setViewportSize(ZOOMED);

  for (const l of [page.getByTestId('phone-live-picture'), clear(page)]) await expect(l).toBeInViewport({ ratio: 1 });
});

test('zoomed out while looking at another item the slide shown is in view', async () => {
  const page = await presentedZoomedIn({ verses: 20 });
  await page.setViewportSize(UPRIGHT);
  await order(page).getByRole('button', { name: 'Sång A', exact: true }).click();
  await verse(page, 1).click();
  await order(page).getByRole('button', { name: 'Sång B', exact: true }).click();
  await order(page).getByRole('button', { name: 'Sång B 1', exact: true }).scrollIntoViewIfNeeded();
  await drawn(page);
  await page.setViewportSize(ZOOMED);
  await drawn(page);

  await page.setViewportSize(UPRIGHT);

  await drawn(page);
  await expect(verse(page, 1)).toBeInViewport({ ratio: 1 });
});

test('an item opened stays where the user scrolled it after the window is zoomed out', async () => {
  const page = await presentedZoomedIn({ verses: 20 });
  await order(page).getByRole('button', { name: 'Sång A', exact: true }).click();
  await verse(page, 1).click();
  await order(page).getByRole('button', { name: 'Sång B', exact: true }).click();
  await page.setViewportSize(UPRIGHT);
  await drawn(page);
  const top = () => order(page).getByRole('button', { name: 'Sång B', exact: true }).evaluate((e) => e.getBoundingClientRect().top);
  const before = await top();
  await order(page).evaluate((e) => e.scrollBy({ top: 300, behavior: 'instant' }));
  await drawn(page);
  const scrolled = await top();
  expect(scrolled).toBeLessThan(before - 200);

  await page.keyboard.press('b');
  await expect(page.getByRole('button', { name: 'Släck' })).toHaveAttribute('aria-pressed', 'true');

  expect(Math.abs((await top()) - scrolled)).toBeLessThan(2);
});

test('the presentation is one page only under 560 px wide and 345 px high, which a phone with its keyboard is not', async () => {
  const page = await presentedZoomedIn();
  const layout = async () => {
    const list = (await order(page).boundingBox())!;
    if ((await page.getByTestId('phone-live-picture').boundingBox())!.x >= list.x + list.width) return 'two columns';
    return (await round(page, 'Lägg till').boundingBox())!.y >= list.y + list.height ? 'one page' : 'one column';
  };

  for (const [width, height, as] of [
    [559, 344, 'one page'],
    [560, 344, 'two columns'],
    [559, 345, 'one column'],
    [375, 407, 'one column'], // an iPhone SE, its keyboard up
  ] as const) {
    await page.setViewportSize({ width, height });
    await expect.poll(layout, `${width} × ${height}`).toBe(as);
  }
});

test('Tab goes from the last item to Fäll ut alla and then Lägg till, zoomed in or not', async () => {
  const page = await presentedZoomedIn();

  for (const size of [ZOOMED, UPRIGHT]) {
    await page.setViewportSize(size);
    await page.getByRole('button', { name: 'Mer om Sång B' }).focus();
    await page.keyboard.press('Tab');
    await expect(round(page, 'Fäll ut alla')).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(round(page, 'Lägg till')).toBeFocused();
  }
});
