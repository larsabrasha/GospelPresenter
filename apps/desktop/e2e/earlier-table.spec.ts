// Visa tidigare in Tabell (docs/planning.md, "Visa tidigare"; issue 156), by Lista's rules (earlier.spec.ts): the button
// under the columns' names, what is there standing still, its columns in their order, and the sheet where it was on
// the way back from an event.
import { expect, test, type Locator, type Page } from '@playwright/test';
import { launch, type Desktop } from './apps.ts';
import { churchWith, coming, hide, more, old, PAST, press, row, top } from './past-events.ts';
import { push } from './timing.ts';

let host: Desktop | undefined;
test.afterEach(async () => {
  await host?.app.close();
  host = undefined;
});

/** Tabell with `events`. */
async function sheet(events: Parameters<typeof churchWith>[1]): Promise<Page> {
  host = await launch();
  const page = await churchWith(host, events);
  await page.getByRole('radio', { name: 'Tabell' }).click();
  return page;
}
const columns = (page: Page) => page.getByRole('columnheader').filter({ hasNotText: /vecka/i });
/** The box the table scrolls in. */
const boxOf = (page: Page) => page.getByRole('table').locator('..');
/** Earlier events with a field and a place none of the coming ones has. */
const PAST_WITH_MORE = PAST.map((e) => ({ ...e, place: 'Kapellet', fields: { Kaffe: 'Maja Berg', Predikan: 'Anna Ek' } }));
const COMING_WITH_FIELDS = coming(30).map((e) => ({ ...e, fields: { Predikan: 'Johan Lind', Ljud: 'Olle Strand' } }));

test('Visa tidigare in Tabell: what was there stands still, its columns too, and a column only the past has comes after them', async () => {
  // Arrange
  const page = await sheet([...COMING_WITH_FIELDS, ...PAST_WITH_MORE]);
  const today = row(page, 'Kommande 0');
  await expect(columns(page)).toHaveText(['Datum och tid', 'Händelse', 'Predikan', 'Ljud', 'Presentation']);
  const before = await top(today);

  // Act
  await press(more(page));

  // Assert: four weeks, today's row where it was, the columns in their order, the past's own last.
  await expect(hide(page)).toBeVisible();
  await expect(old(page)).toHaveText(['Förra 5', 'Förra 4', 'Förra 2', 'Förra 1']);
  expect(Math.abs((await top(today)) - before)).toBeLessThanOrEqual(1);
  await expect(columns(page)).toHaveText(['Datum och tid', 'Händelse', 'Predikan', 'Ljud', 'Presentation', 'Kaffe', 'Lokal']);
  await expect(row(page, 'Förra 1')).toBeFocused();

  // Act: up to the button, and four more.
  await more(page).evaluate((el) => el.scrollIntoView({ block: 'center' }));
  const oldest = row(page, 'Förra 5');
  const oldestBefore = await top(oldest);
  await press(more(page));

  // Assert
  await expect(old(page)).toHaveCount(8);
  expect(Math.abs((await top(oldest)) - oldestBefore)).toBeLessThanOrEqual(1);
});

test('no row or column to come moves in Tabell as the past brings a column of its own, and today’s line is not covered', async () => {
  // Arrange: two columns, so wide that a name and the room to write another stand on one line in each.
  const page = await sheet([...COMING_WITH_FIELDS, ...PAST_WITH_MORE]);
  await expect(columns(page)).toHaveCount(5);
  const places = () =>
    page.evaluate(() =>
      [...document.querySelectorAll('[data-event^="k"], th[data-column]')]
        .filter((el) => !['field Kaffe', 'where'].includes(el.getAttribute('data-column') ?? ''))
        .map((el) => [Math.round(el.getBoundingClientRect().top), Math.round(el.getBoundingClientRect().left)]),
    );
  const before = await places();

  // Act
  await press(more(page));
  await expect(hide(page)).toBeVisible();

  // Assert
  expect(await places()).toEqual(before);
  const onTop = (l: Locator) =>
    l.evaluate((el) => {
      const box = el.getBoundingClientRect();
      return el.contains(document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2));
    });
  expect(await onTop(hide(page))).toBe(true);
  expect(await onTop(page.getByRole('heading', { name: 'Idag och framåt' }))).toBe(true);
});

test('today’s Presentation button stays where it is in a window 1280 px wide, as the past brings columns of its own', async () => {
  // Arrange
  const [first, ...rest] = COMING_WITH_FIELDS;
  const page = await sheet([{ ...first!, presentation: true }, ...rest, ...PAST_WITH_MORE]);
  const button = page.getByRole('link', { name: 'Presentation Kommande 0', exact: true });
  await expect(button).toBeInViewport({ ratio: 1 });
  const place = () => button.evaluate((el) => [el.getBoundingClientRect().left, el.getBoundingClientRect().top].map(Math.round));
  const before = await place();

  // Act
  await press(more(page));
  await expect(hide(page)).toBeVisible();

  // Assert
  expect(await place()).toEqual(before);
  await expect(button).toBeInViewport({ ratio: 1 });
});

test('two names typed after each other on today’s event, in a column only the past had, are both saved and no column moves', async () => {
  // Arrange
  const [first, ...rest] = COMING_WITH_FIELDS;
  const page = await sheet([{ ...first!, presentation: true }, ...rest, ...PAST_WITH_MORE]);
  await press(more(page));
  await expect(hide(page)).toBeVisible();
  const button = page.getByRole('link', { name: 'Presentation Kommande 0', exact: true });
  const cell = page.getByRole('combobox', { name: 'Kaffe, Kommande 0' });
  await cell.focus();
  await expect(cell).toBeInViewport({ ratio: 1 }); // the sheet has scrolled sideways to it
  const left = () => button.evaluate((el) => Math.round(el.getBoundingClientRect().left));
  const before = await left();

  // Act: the second with an n in it, which opens Ny händelse where nothing is written in.
  await page.keyboard.type('Olle');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('cell').filter({ has: cell })).toContainText('Olle');
  await page.keyboard.type('nils');
  await page.keyboard.press('Enter');

  // Assert
  await expect(page.getByRole('cell').filter({ has: cell })).toHaveText('Ollenils');
  await expect(cell).toBeFocused();
  expect(await left()).toBe(before);
  await expect(columns(page)).toHaveText(['Datum och tid', 'Händelse', 'Predikan', 'Ljud', 'Presentation', 'Kaffe', 'Lokal']);
  await page.reload();
  await expect(page.getByRole('cell').filter({ has: cell })).toHaveText('Ollenils');
});

test('the columns keep their places until Dölj tidigare, whoever writes in them, as four more weeks come and on the way back from an event', async () => {
  // Arrange: a column only the oldest have.
  const page = await sheet([...COMING_WITH_FIELDS, ...PAST_WITH_MORE.map((e) => (e.id === 'f7' ? { ...e, fields: { Dörren: 'Maja Berg' } } : e))]);
  const shown = ['Datum och tid', 'Händelse', 'Predikan', 'Ljud', 'Presentation', 'Kaffe', 'Lokal'];
  await press(more(page));
  await expect(columns(page)).toHaveText(shown);

  // Act: another device writes on today's event, in a column the past had and in one no event had.
  const field = (id: string, name: string) => ({ name: 'addEventField', args: { id, eventId: 'k0', name, entries: [{ text: 'Olle Strand' }] } });
  await push(page, [field('k0-kaffe', 'Kaffe'), field('k0-blommor', 'Blommor')], 'another-device');

  // Assert: what is new last.
  await expect(columns(page)).toHaveText([...shown, 'Blommor']);

  // Act: four more weeks.
  await press(more(page));

  // Assert
  await expect(old(page)).toHaveCount(8);
  await expect(columns(page)).toHaveText([...shown, 'Blommor', 'Dörren']);

  // Act: to an event and back.
  await press(row(page, 'Förra 2'));
  await expect(page.getByLabel('Titel')).toHaveValue('Förra 2');
  await page.goBack();

  // Assert
  await expect(columns(page)).toHaveText([...shown, 'Blommor', 'Dörren']);

  // Act: put away.
  await press(hide(page));

  // Assert: in the table's own order again.
  await expect(columns(page)).toHaveText(['Datum och tid', 'Händelse', 'Predikan', 'Ljud', 'Kaffe', 'Blommor', 'Presentation']);
});

test('Dölj tidigare in Tabell takes the earlier weeks away, what is below standing still', async () => {
  // Arrange: shown, the sheet where the press left it.
  const page = await sheet([...COMING_WITH_FIELDS, ...PAST_WITH_MORE]);
  await press(more(page));
  await expect(hide(page)).toBeVisible();
  const before = await top(row(page, 'Kommande 0'));

  // Act
  await press(hide(page));

  // Assert
  await expect(old(page)).toHaveCount(0);
  await expect(more(page)).toBeFocused();
  expect(Math.abs((await top(row(page, 'Kommande 0'))) - before)).toBeLessThanOrEqual(1);
  await expect(columns(page)).toHaveText(['Datum och tid', 'Händelse', 'Predikan', 'Ljud', 'Presentation']);
});

test('a sheet shorter than its card stands still too', async () => {
  // Arrange: one event to come, so nothing below it holds the sheet up.
  const page = await sheet([...coming(1), ...PAST]);
  const today = row(page, 'Kommande 0');
  const before = await top(today);

  // Act
  await press(more(page));

  // Assert
  await expect(hide(page)).toBeVisible();
  expect(Math.abs((await top(today)) - before)).toBeLessThanOrEqual(1);
});

test('the rows to come go on being drawn as Tabell is scrolled, the past shown over them', async () => {
  // Arrange: more to come than is drawn at first.
  const page = await sheet([...coming(150), ...PAST]);
  await press(more(page));
  await expect(hide(page)).toBeVisible();

  // Act: to the end, as often as it grows.
  const atTheEnd = () => boxOf(page).evaluate((el) => (el.scrollTo(0, el.scrollHeight), el.querySelector('tbody:last-of-type')?.textContent ?? ''));
  await expect.poll(atTheEnd, { timeout: 15_000 }).toContain('Kommande 149');

  // Assert: the last row at the end, no empty room under it.
  await expect(row(page, 'Kommande 149')).toBeInViewport();
  const { end, last } = await boxOf(page).evaluate((el) => ({ end: el.getBoundingClientRect().bottom, last: el.querySelector('table')!.getBoundingClientRect().bottom }));
  expect(Math.abs(end - last)).toBeLessThanOrEqual(2);
});

test('the button, today’s line and Dölj tidigare stay in view as Tabell is scrolled sideways', async () => {
  // Arrange: a window narrower than the table.
  const fields = Object.fromEntries(['Predikan', 'Musik', 'Ljud', 'Bild', 'Kaffe'].map((name) => [name, 'Maja Berg']));
  const page = await sheet([...coming(20).map((e) => ({ ...e, fields })), ...PAST]);
  await page.setViewportSize({ width: 800, height: 700 });
  const left = (l: Locator) => l.evaluate((el) => el.getBoundingClientRect().left);
  const before = await left(more(page));

  // Act
  await boxOf(page).evaluate((el) => el.scrollTo(300, 0));

  // Assert
  expect(Math.abs((await left(more(page))) - before)).toBeLessThanOrEqual(1);
  await press(more(page));
  await expect(hide(page)).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole('heading', { name: 'Idag och framåt' })).toBeInViewport({ ratio: 1 });
});

test('back from an earlier event Tabell has the same weeks, in the same place', async () => {
  // Arrange: scrolled up among the earlier ones.
  const page = await sheet([...coming(40), ...PAST]);
  await press(more(page));
  await expect(old(page)).toHaveCount(4);
  const opened = row(page, 'Förra 2');
  await opened.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  const before = await top(opened);

  // Act
  await press(opened);
  await expect(page.getByLabel('Titel')).toHaveValue('Förra 2');
  await page.goBack();

  // Assert
  await expect(old(page)).toHaveCount(4);
  await expect.poll(async () => Math.abs((await top(opened)) - before)).toBeLessThanOrEqual(1);
});

test('nothing ahead in Tabell: Visa tidigare shows the sheet of what has been, the latest in view, the empty page under it', async () => {
  // Arrange
  const page = await sheet(PAST_WITH_MORE);
  await expect(page.getByRole('heading', { name: 'Inget planerat framåt' })).toBeVisible();
  await expect(more(page)).toHaveCount(1);

  // Act
  await press(more(page));

  // Assert
  await expect(columns(page)).toHaveText(['Datum och tid', 'Händelse', 'Lokal', 'Kaffe', 'Predikan', 'Presentation']);
  await expect(row(page, 'Förra 1')).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole('heading', { name: 'Inget planerat framåt' })).toBeVisible();

  // Act: put away.
  await press(hide(page));

  // Assert
  await expect(page.getByRole('table')).toHaveCount(0);
  await expect(more(page)).toBeFocused();
});
