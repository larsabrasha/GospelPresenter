// What has been, on the start page (docs/planning.md, "Visa tidigare"; issue 156): a button over the first week shows the
// four nearest weeks with something in them, above what is there, which stands where it stood; Dölj tidigare takes them
// away again; the filters hold for them too, back from an event they are still there, and a page opened anew starts
// at today. Tabell's: earlier-table.spec.ts.
import { expect, test, type Locator, type Page } from '@playwright/test';
import { launch, type Desktop } from './apps.ts';
import { checkAccessibility } from './flows.ts';
import { churchWith, coming, hide, inWeek, more, old, PAST, press, row, seed, top } from './past-events.ts';
import { catchPrint, prints } from './printing.ts';

let host: Desktop | undefined;
test.afterEach(async () => {
  await host?.app.close();
  host = undefined;
});

/** A hosted church with `events`, its start page open in Lista. */
async function church(...args: Parameters<typeof churchWith> extends [Desktop, ...infer Rest] ? Rest : never): Promise<Page> {
  host = await launch();
  return churchWith(host, ...args);
}

test('Visa tidigare puts the four nearest weeks above Lista, and then four more, what was there standing still', async () => {
  // Arrange
  const page = await church([...coming(20), ...PAST]);
  const today = row(page, 'Kommande 0');
  await expect(today).toBeVisible();
  await expect(old(page)).toHaveCount(0);
  const before = await top(today);

  // Act
  await press(more(page));

  // Assert: four weeks with something in them, the empty third skipped, the oldest first, and today's where it was.
  await expect(hide(page)).toBeVisible();
  await expect(old(page)).toHaveText([/^.*Förra 5/, /^.*Förra 4/, /^.*Förra 2/, /^.*Förra 1/]);
  expect(Math.abs((await top(today)) - before)).toBeLessThanOrEqual(1);
  await expect(page.getByRole('heading', { name: 'Idag och framåt' })).toBeInViewport();

  // Act: up to the button, over the oldest week, and four more.
  await more(page).evaluate((el) => el.scrollIntoView({ block: 'center' }));
  const oldest = row(page, 'Förra 5');
  const oldestBefore = await top(oldest);
  await press(more(page));

  // Assert
  await expect(old(page)).toHaveCount(8);
  expect(Math.abs((await top(oldest)) - oldestBefore)).toBeLessThanOrEqual(1);

  // Act: the last one.
  await press(more(page));

  // Assert: nothing older left.
  await expect(old(page)).toHaveCount(9);
  await expect(more(page)).toHaveCount(0);
  await expect(page.getByText('Inget tidigare.')).toBeVisible();
});

test('Dölj tidigare takes the earlier weeks away, what is below standing still', async () => {
  // Arrange: shown, the page where the press left it.
  const page = await church([...coming(20), ...PAST]);
  await press(more(page));
  await expect(hide(page)).toBeVisible();
  const before = await top(row(page, 'Kommande 0'));

  // Act
  await press(hide(page));

  // Assert
  await expect(old(page)).toHaveCount(0);
  await expect(more(page)).toBeFocused();
  expect(Math.abs((await top(row(page, 'Kommande 0'))) - before)).toBeLessThanOrEqual(1);
});

test('a list shorter than the window stands still too', async () => {
  // Arrange: one event to come, so nothing below it holds the page up.
  const page = await church([...coming(1), ...PAST]);
  const today = row(page, 'Kommande 0');
  const before = await top(today);

  // Act
  await press(more(page));

  // Assert
  await expect(hide(page)).toBeVisible();
  expect(Math.abs((await top(today)) - before)).toBeLessThanOrEqual(1);
});

test('back from an earlier event the same weeks stand where they stood; the church’s name, a reload and another view start at today', async () => {
  // Arrange: one event to come, so the page needs the room under it to stand there.
  const page = await church([...coming(1), ...PAST]);
  await press(more(page));
  const latest = row(page, 'Förra 1');
  await expect(latest).toBeVisible();
  const before = await top(latest);

  // Act
  await latest.click();
  await expect(page.getByLabel('Titel')).toHaveValue('Förra 1');
  await page.goBack();

  // Assert
  await expect(old(page)).toHaveCount(4);
  await expect.poll(async () => Math.abs((await top(latest)) - before)).toBeLessThanOrEqual(1);

  // Act and assert: another view and back.
  await page.getByRole('radio', { name: 'Vecka' }).click();
  await page.getByRole('radio', { name: 'Lista' }).click();
  await expect(row(page, 'Kommande 0')).toBeInViewport();
  await expect(old(page)).toHaveCount(0);

  // The church's name, pressed on the start page itself.
  await press(more(page));
  await expect(old(page)).toHaveCount(4);
  await page.getByTestId('home').click();
  await expect(old(page)).toHaveCount(0);

  // A reload.
  await press(more(page));
  await expect(old(page)).toHaveCount(4);
  await page.reload();
  await expect(row(page, 'Kommande 0')).toBeInViewport();
  await expect(old(page)).toHaveCount(0);
});

test('the filters hold for what has been: only what fits them, and Inget tidigare. when nothing does', async () => {
  // Arrange: two of the earlier events with a presentation, nine without.
  const withOne = [3, 11].map((n) => ({ id: `p${n}`, title: `Förra ${n}0`, date: inWeek(-n, 2), presentation: true }));
  const page = await church([...coming(3), ...PAST, ...withOne]);

  // Act: nothing to come fits, and the button is there all the same.
  await page.getByRole('button', { name: 'Med presentation' }).click();
  await expect(page.getByText('Inget som passar.')).toBeVisible();
  await press(more(page));

  // Assert
  await expect(old(page)).toHaveText([/^.*Förra 110/, /^.*Förra 30/]);
  await expect(page.getByText('Inget tidigare.')).toBeVisible();

  // Act: Mina, which fits none of them.
  await page.getByRole('button', { name: 'Mina' }).click();
  await press(more(page));

  // Assert
  await expect(old(page)).toHaveCount(0);
  await expect(page.getByText('Inget tidigare.')).toBeVisible();
  await expect(hide(page)).toHaveCount(0);
});

test('a filter changed while the earlier weeks show starts at today again, today’s event in view', async () => {
  // Arrange: every earlier event with a presentation, and the filter on.
  const page = await church([...coming(20), ...PAST.map((e) => ({ ...e, presentation: true }))]);
  const filter = page.getByRole('button', { name: 'Med presentation' });
  await filter.click();
  await press(more(page));
  await expect(old(page)).toHaveCount(4);

  // Act: off again.
  await filter.click();

  // Assert
  await expect(row(page, 'Kommande 0')).toBeInViewport({ ratio: 1 });
  await expect(old(page)).toHaveCount(0);
  await expect(more(page)).toBeVisible();
});

test('with Datum on or a word in the search there is no Visa tidigare', async () => {
  // Arrange
  const page = await church([...coming(3), ...PAST]);
  await expect(more(page)).toBeVisible();

  // Act and assert
  await page.getByRole('searchbox', { name: 'Sök' }).fill('kommande');
  await expect(more(page)).toHaveCount(0);
  await page.getByRole('searchbox', { name: 'Sök' }).fill('');
  await expect(more(page)).toBeVisible();
  await page.getByRole('button', { name: 'Datum', exact: true }).click();
  await page.getByRole('dialog', { name: 'Datum' }).getByRole('button', { name: /^Hela / }).click();
  await expect(more(page)).toHaveCount(0);
});

test('nothing ahead but something behind: the empty page has Visa tidigare, and the latest week comes into view', async () => {
  // Arrange
  const page = await church(PAST, { width: 390, height: 844 });
  await expect(page.getByRole('heading', { name: 'Inget planerat framåt' })).toBeVisible();

  // Act
  await press(more(page));

  // Assert: the latest in view, then the line and the same text under it.
  await expect(row(page, 'Förra 1')).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole('heading', { name: 'Idag och framåt' })).toBeInViewport();
  await expect(page.getByRole('heading', { name: 'Inget planerat framåt' })).toBeVisible();
  await expect(old(page)).toHaveCount(4);
  await expect(more(page)).toHaveCount(1);
});

test('a church with nothing at all has no Visa tidigare, nor one with nothing behind it', async () => {
  // Arrange
  const page = await church([]);

  // Act and assert
  await expect(page.getByRole('button', { name: 'Ny händelse' })).toBeVisible();
  await expect(more(page)).toHaveCount(0);
  await seed(page, coming(2));
  await expect(row(page, 'Kommande 0')).toBeVisible();
  await expect(more(page)).toHaveCount(0);
});

test('by the keyboard the focus goes to the latest that has been, ↑ goes back in time and ↓ on to today', async () => {
  // Arrange: one event to come, so axe finds as many of the rows' known colours whatever day it is.
  const page = await church([...coming(1), ...PAST]);
  await more(page).focus();

  // Act
  await page.keyboard.press('Enter');

  // Assert
  await expect(row(page, 'Förra 1')).toBeFocused();
  await expect(page.getByRole('status').filter({ hasText: '4 tidigare händelser visas' })).toHaveCount(1);
  await page.keyboard.press('ArrowUp');
  await expect(row(page, 'Förra 2')).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await expect(row(page, 'Kommande 0')).toBeFocused();
  await checkAccessibility(page, 'start page, earlier');
});

test('Skriv ut… takes the earlier weeks shown with it, and says so', async () => {
  // Arrange
  const page = await church([...coming(2), ...PAST]);
  await press(more(page));
  await expect(old(page)).toHaveCount(4);
  await catchPrint(page);

  // Act
  await page.getByRole('button', { name: 'Fler val' }).click();
  await page.getByRole('menuitem', { name: 'Skriv ut…' }).click();

  // Assert: the four shown, oldest first, then what is to come.
  await expect.poll(() => prints(page)).toBe(1);
  const text = await page.evaluate(() => (window as unknown as { printed: string }).printed);
  expect(text).toContain('Tidigare och kommande händelser');
  expect(text.match(/Förra \d|Kommande \d/g)).toEqual(['Förra 5', 'Förra 4', 'Förra 2', 'Förra 1', 'Kommande 0', 'Kommande 1']);
});

test('on a phone the button is 44 px high and nothing sticks out, before the press and after', async () => {
  // Arrange: by touch, as a phone has it (`touch:` follows the pointer).
  const page = await church([...coming(20), ...PAST], { width: 390, height: 844 });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await expect.poll(() => page.evaluate(() => matchMedia('(pointer: coarse)').matches)).toBe(true);
  const today = row(page, 'Kommande 0');
  const before = await top(today);
  const tall = (l: Locator) => l.evaluate((el) => el.getBoundingClientRect().height);
  const sideways = () => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);

  // Act
  const button = await tall(more(page));
  const wideBefore = await sideways();
  await press(more(page));
  await expect(hide(page)).toBeVisible();

  // Assert
  expect(button).toBe(44);
  expect(await tall(hide(page))).toBe(44);
  expect([wideBefore, await sideways()]).toEqual([0, 0]);
  expect(Math.abs((await top(today)) - before)).toBeLessThanOrEqual(1);
});
