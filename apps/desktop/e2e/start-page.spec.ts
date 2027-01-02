// The start page (docs/planning.md, "One list"): under the church's name, what happens as Lista or Tabell, each row an
// event; Lista by week with presentations without a date folded and the past left out (earlier.spec.ts shows it); Datum,
// a filter, a month above it, the past too; Tabell as a sheet; a search; the view and the filters are this device's.
import { expect, test, type Locator, type Page } from '@playwright/test';
import { launch, type Desktop } from './apps.ts';
import { checkAccessibility, createPresentation, openPresentations, setUpHost, openStartSearch } from './flows.ts';

let host: Desktop | undefined;
test.afterEach(async () => {
  await host?.app.close();
  host = undefined;
});

/** The date `days` from today, `YYYY-MM-DD`, as the date field takes it. */
function fromToday(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** The events of a sheet's `rows` (a header, then an event a row) imported from the start page, and Tabell open. */
async function sheetInTable(page: Page, rows: string[]) {
  await openPresentations(page);
  await page.getByRole('button', { name: 'Importera från Excel' }).click();
  await page.getByTestId('sheet-file').setInputFiles({ name: 'program.csv', mimeType: 'text/csv', buffer: Buffer.from(rows.join('\n')) });
  await page.getByRole('button', { name: `Importera ${rows.length - 1}` }).click();
  await page.getByRole('radio', { name: 'Tabell' }).click();
}

/** Next week's, an undated and last week's presentation, and the start page open. */
async function threePresentations(page: Page) {
  await createPresentation(page, 'Nästa vecka', fromToday(7));
  await createPresentation(page, 'Utkast');
  await createPresentation(page, 'Förra veckan', fromToday(-7));
  await openPresentations(page);
}

test('Lista shows what is planned by week under the church’s name, folds what has no date, and leaves the past out', async () => {
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await threePresentations(page);

  await expect(page.getByRole('heading', { name: 'Lilla Kyrkan', exact: true })).toBeVisible();
  // Under its week's heading, which says it is next week's (Lars, 2026-12-10: by week, as activities come back).
  await expect(page.getByRole('list', { name: /^Vecka \d+ · .+ \(nästa vecka\)$/ }).getByRole('link', { name: /^Nästa vecka/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /^Förra veckan/ })).toHaveCount(0);
  await expect(page.getByRole('link', { name: /^Utkast/ })).toHaveCount(0);
  await page.getByRole('button', { name: /1 utan datum/ }).click();
  await expect(page.getByRole('link', { name: /^Utkast/ })).toBeVisible();
  // No button where the list ends (Lars, 2026-12-07): Visa tidigare is over it (earlier.spec.ts).
  await expect(page.getByRole('button', { name: /^Tidigare händelser/ })).toHaveCount(0);
  await checkAccessibility(page, 'start page');
  await page.getByRole('button', { name: 'Fler val' }).click();
  await page.getByRole('menuitem', { name: 'Presentationsmallar' }).click();
  await expect(page.getByRole('heading', { name: 'Presentationsmallar', exact: true })).toBeVisible();
});

test('Datum, a filter in a dropdown, chooses a past month or a day in it, says which, and is still on after a reload', async () => {
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await threePresentations(page);
  const lastWeek = fromToday(-7);
  await openStartSearch(page);
  const datum = page.getByRole('button', { name: 'Datum', exact: true });
  const picker = page.getByRole('dialog', { name: 'Datum' });

  // The whole month of last week: the dropdown closes, and the chip says the month by its name.
  await datum.click();
  if (lastWeek.slice(0, 7) !== fromToday(0).slice(0, 7)) await picker.getByRole('button', { name: 'Föregående månad' }).click();
  if (process.env.GP_SHOTS) await page.screenshot({ path: `${process.env.GP_SHOTS}/start-date-dropdown.png` });
  await picker.getByRole('button', { name: /^Hela / }).click();
  await expect(picker).toHaveCount(0);
  await expect(page.getByRole('link', { name: /^Förra veckan/ })).toBeVisible();
  const month = new Date(`${lastWeek}T12:00`).toLocaleDateString('sv', { month: 'long' });
  await expect(datum).toContainText(month.charAt(0).toUpperCase() + month.slice(1));

  // Then a day in it: only that day's.
  await datum.click();
  const day = new Date(`${lastWeek}T12:00`).toLocaleDateString('sv', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  await picker.getByRole('button', { name: day, exact: true }).click();
  await expect(page.getByRole('link', { name: /^(Förra veckan|Nästa vecka)/ })).toHaveCount(1);
  await page.reload();
  await expect(datum).toHaveAttribute('aria-pressed', 'true');
  if (process.env.GP_SHOTS) await page.screenshot({ path: `${process.env.GP_SHOTS}/start-month.png` });

  // ✕ takes the date away.
  await page.getByRole('button', { name: 'Ta bort datum' }).click();
  await expect(datum).toHaveAttribute('aria-pressed', 'false');
});

test("Datum's month has each row's week number at its left, as Sweden counts weeks", async () => {
  // Arrange: today's ISO week, the week of its Thursday.
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await threePresentations(page);
  const today = new Date(`${fromToday(0)}T12:00Z`);
  const thursday = new Date(today.getTime() + (3 - ((today.getUTCDay() + 6) % 7)) * 86_400_000);
  const week = Math.ceil(((thursday.getTime() - Date.UTC(thursday.getUTCFullYear(), 0, 1)) / 86_400_000 + 1) / 7);
  await openStartSearch(page);

  // Act
  await page.getByRole('button', { name: 'Datum', exact: true }).click();
  const picker = page.getByRole('dialog', { name: 'Datum' });
  if (process.env.GP_SHOTS) await page.screenshot({ path: `${process.env.GP_SHOTS}/start-date-weeks.png` });

  // Assert: today's row starts with its week's number, on the same line as today.
  const number = picker.getByTitle(`Vecka ${week}`, { exact: true });
  await expect(number).toHaveText(String(week));
  const todayLabel = today.toLocaleDateString('sv', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  const [n, d] = await Promise.all([number.boundingBox(), picker.getByRole('button', { name: todayLabel, exact: true }).boundingBox()]);
  expect(Math.abs(n!.y - d!.y)).toBeLessThan(4);
});

test('Tabell is the sheet of what is planned, and shows the past a search finds', async () => {
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await threePresentations(page);
  await page.getByRole('radio', { name: 'Tabell' }).click();
  const names = page.getByRole('table').getByRole('link', { name: /^(Nästa vecka|Förra veckan)$/ });

  await expect(names).toHaveText(['Nästa vecka']);
  await openStartSearch(page);
  await page.getByRole('searchbox', { name: 'Sök' }).fill('förra');
  await expect(names).toHaveText(['Förra veckan']);
});

test("Tabell is by week, as Lista, each week's heading over its events, and a Sunday's weekday red", async () => {
  // Arrange: a Saturday and the Sunday after it, one week, and the next Sunday, another.
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  const sunday = 14 - new Date().getDay(); // next week's, so its Saturday is not today, which may be past
  await sheetInTable(page, [
    'Datum och tid;Samling',
    `${fromToday(sunday - 1)} kl 10;Lördagsfika`,
    `${fromToday(sunday)} kl 11;Gudstjänst`,
    `${fromToday(sunday + 7)} kl 11;Nästa gudstjänst`,
  ]);
  const table = page.getByRole('table');

  // Act
  const headings = table.getByText(/^Vecka \d+ · /);

  // Assert: two weeks, and the Sundays' weekday another colour than the Saturday's.
  await expect(headings).toHaveCount(2);
  const colour = (l: Locator) => l.evaluate((el) => getComputedStyle(el).color);
  const [saturday, sundayColour] = await Promise.all([colour(table.getByText('lör', { exact: true })), colour(table.getByText('sön', { exact: true }).first())]);
  expect(sundayColour).not.toBe(saturday);
  if (process.env.GP_SHOTS) await page.screenshot({ path: `${process.env.GP_SHOTS}/table-weeks.png` });
});

test("Tabell keeps its columns' names, the week's heading and the dates in view as it scrolls, as a sheet's frozen panes", async () => {
  // Arrange: more events than the window holds, each a day apart.
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  const rows = Array.from({ length: 40 }, (_, i) => `${fromToday(i + 1)} kl 11;Samling ${i + 1};Johan Lind`);
  await sheetInTable(page, ['Datum och tid;Samling;Predikan', ...rows]);
  const table = page.getByRole('table');
  const header = table.getByRole('columnheader', { name: 'Händelse' });
  const top = (await header.boundingBox())!.y;

  // Act: the table scrolled down in its box (a hidden test window's wheel scrolls nothing).
  await table.evaluate((t) => t.parentElement!.scrollBy(0, 1500));
  // scrollBy scrolls a box of overflow hidden too, which a wheel does not: the box must be one a person can scroll.
  await expect(table.locator('..')).toHaveCSS('overflow-y', 'auto');
  await expect(table.getByRole('link', { name: 'Samling 1', exact: true })).not.toBeInViewport();

  // Assert: the columns' names where they were, a week's heading right under them, and the page's heading in view,
  // as the table scrolls in its own box.
  const box = (await header.boundingBox())!;
  expect(box.y).toBeCloseTo(top, 0);
  const weeks = await table.locator('th[scope="rowgroup"]').evaluateAll((ths) => ths.map((th) => th.getBoundingClientRect().top));
  expect(weeks.some((y) => Math.abs(y - (box.y + box.height)) < 1)).toBe(true);
  await expect(page.getByRole('heading', { name: 'Lilla Kyrkan', exact: true })).toBeInViewport();
  if (process.env.GP_SHOTS) {
    for (const theme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme: theme });
      await page.screenshot({ path: `${process.env.GP_SHOTS}/table-frozen-${theme}.png` });
    }
  }
});

test('Tabell casts a shadow at the right of the date and time while it is scrolled sideways, none at its start', async () => {
  // Arrange: a window narrower than the table, so it scrolls sideways.
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await sheetInTable(page, ['Datum och tid;Samling;Predikan;Musik;Ljud', `${fromToday(7)} kl 11;Gudstjänst;Johan Lind;Kören;Per`]);
  await page.setViewportSize({ width: 800, height: 700 });
  const table = page.getByRole('table');
  const corner = table.getByRole('columnheader', { name: 'Datum och tid' });
  const shadow = () => corner.evaluate((th) => getComputedStyle(th, '::after').opacity);
  await expect.poll(shadow).toBe('0');

  // Act
  await table.evaluate((t) => t.parentElement!.scrollBy(200, 0));

  // Assert: the shadow shows, and goes as the table is back at its start.
  await expect.poll(shadow).toBe('1');
  if (process.env.GP_SHOTS) {
    for (const theme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme: theme });
      await page.screenshot({ path: `${process.env.GP_SHOTS}/table-sideways-${theme}.png` });
    }
  }
  await table.evaluate((t) => t.parentElement!.scrollTo(0, 0));
  await expect.poll(shadow).toBe('0');
});

test('a phone lying down has no Tabell, Lista in its place, and Tabell is back in a taller window', async () => {
  // Arrange: Tabell chosen in a computer's window.
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await sheetInTable(page, ['Datum och tid;Samling;Predikan', `${fromToday(7)} kl 11;Gudstjänst;Johan Lind`]);
  await expect(page.getByRole('table')).toBeVisible();

  // Act: as wide as a phone lying down, and as low.
  await page.setViewportSize({ width: 844, height: 390 });

  // Assert: Lista, with no Tabell to pick; Tabell again, as chosen, once the window is taller.
  await expect(page.getByRole('radio', { name: 'Tabell' })).toHaveCount(0);
  await expect(page.getByRole('radio', { name: 'Lista' })).toBeChecked();
  await expect(page.getByRole('table')).toHaveCount(0);
  await page.setViewportSize({ width: 844, height: 700 });
  await expect(page.getByRole('radio', { name: 'Tabell' })).toBeChecked();
});

test("a click anywhere in an empty cell of Tabell writes there, framed as a sheet's cell", async () => {
  // Arrange: two events from a sheet, the second with no Predikan, its cell empty.
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await sheetInTable(page, ['Datum och tid;Samling;Predikan', `${fromToday(7)} kl 11;Gudstjänst;Johan Lind`, `${fromToday(14)} kl 11;Bönekväll;`]);
  const field = page.getByRole('combobox', { name: 'Predikan, Bönekväll' });
  const cell = page.getByRole('cell').filter({ has: field });

  // Act: in the cell's corner, beside its field, not on it.
  await cell.click({ position: { x: 3, y: 3 } });
  if (process.env.GP_SHOTS) await page.screenshot({ path: `${process.env.GP_SHOTS}/table-cell-empty-focused.png` });
  await page.keyboard.type('Erik Holm');
  await page.keyboard.press('Enter');

  // Assert: the name is in the cell, the field still focused, and the cell framed.
  await expect(cell).toContainText('Erik Holm');
  await expect(field).toBeFocused();
  await expect(cell).toHaveCSS('box-shadow', /inset/);
  if (process.env.GP_SHOTS) await page.screenshot({ path: `${process.env.GP_SHOTS}/table-cell-focused.png` });
});

test('an empty cell of Tabell is blank, and says "Lägg till namn" once written in', async () => {
  // Arrange: an event from a sheet with an empty Predikan, beside one that has it.
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await sheetInTable(page, ['Datum och tid;Samling;Predikan', `${fromToday(7)} kl 11;Gudstjänst;Johan Lind`, `${fromToday(14)} kl 11;Bönekväll;`]);
  const field = page.getByRole('combobox', { name: 'Predikan, Bönekväll' });
  const hint = () => field.evaluate((el) => getComputedStyle(el, '::placeholder').opacity);
  await expect(field).toHaveAttribute('placeholder', 'Lägg till namn');
  await expect.poll(hint).toBe('0');

  // Act
  await field.click();

  // Assert
  await expect.poll(hint).toBe('1');
});

test('Tabell fills a wide window, its seven fields shown without scrolling sideways', async () => {
  // Arrange: a window wider than the 1600 px Tabell was held to, and a church's seven fields.
  host = await launch();
  const page = host.page;
  await page.setViewportSize({ width: 2400, height: 900 });
  await setUpHost(host);
  const fields = 'Mötesledare;Predikant;Musik;Förebedjare;Ljudtekniker;Bildtekniker;Äventyret';

  // Act
  await sheetInTable(page, [`Datum och tid;Samling;${fields}`, `${fromToday(7)} kl 11;Gudstjänst;A;B;C;D;E;F;G`]);

  // Assert: the table's card is wider than 1600 px, and all it holds is in view.
  const card = page.getByRole('table').locator('xpath=..');
  await expect(page.getByRole('columnheader', { name: 'Äventyret' })).toBeVisible();
  const { width, scrolls } = await card.evaluate((el) => ({ width: el.clientWidth, scrolls: el.scrollWidth > el.clientWidth }));
  expect(width).toBeGreaterThan(1600);
  expect(scrolls).toBe(false);
  if (process.env.GP_SHOTS) await page.screenshot({ path: `${process.env.GP_SHOTS}/table-wide.png` });
});

test('the search finds an event by a name in its fields, past ones too', async () => {
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await threePresentations(page);
  await openStartSearch(page);

  await page.getByRole('searchbox', { name: 'Sök' }).fill('förra');

  await expect(page.getByRole('link', { name: /^Förra veckan/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /^Nästa vecka/ })).toHaveCount(0);
});

test('the search field fills its grey pill, so a tap anywhere on it lands in the field', async () => {
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await createPresentation(page, 'Nästa vecka', fromToday(7));
  await openPresentations(page);
  await openStartSearch(page);
  const field = page.getByRole('searchbox', { name: 'Sök' });

  const [fieldBox, pillBox] = await Promise.all([field.boundingBox(), field.locator('..').boundingBox()]);

  // The pill's padding and icon take about 50 px; before, the field was only as wide as its placeholder.
  expect(fieldBox!.width).toBeGreaterThan(pillBox!.width - 60);
});

test('on a phone the church’s name is in the bar, Inställningar in the picture’s menu, the search and ⋯ share a capsule, + is beside it, and the search opens with the filters under it', async () => {
  // Arrange: next week's and last week's presentation, on a phone.
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await createPresentation(page, 'Nästa vecka', fromToday(7));
  await createPresentation(page, 'Förra veckan', fromToday(-7));
  await openPresentations(page);
  await page.setViewportSize({ width: 390, height: 844 });
  const bar = page.getByRole('navigation');
  await expect(bar).toContainText('Lilla Kyrkan');
  await expect(bar.getByRole('link', { name: 'Inställningar' })).toHaveCount(0);
  await page.getByTestId('me').click();
  await expect(page.getByRole('menuitem', { name: 'Inställningar', exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('searchbox', { name: 'Sök' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Med presentation' })).toHaveCount(0);
  const plusBox = await page.getByRole('button', { name: 'Ny', exact: true }).boundingBox();
  const moreBox = await page.getByRole('button', { name: 'Fler val' }).boundingBox();
  if (process.env.GP_SHOTS) await page.screenshot({ path: `${process.env.GP_SHOTS}/start-phone.png` });

  // Act: the search from the capsule.
  await page.getByRole('button', { name: 'Sök', exact: true }).click();
  await page.getByRole('searchbox', { name: 'Sök' }).fill('förra');
  if (process.env.GP_SHOTS) await page.screenshot({ path: `${process.env.GP_SHOTS}/start-phone-search.png` });

  // Assert: + is in the capsule's row, at its right; the search is on a row of its own with the filters under it, the
  // views and ⋯ still there; it found last week's; ✕ empties and closes it.
  expect(Math.abs((plusBox?.y ?? 0) - (moreBox?.y ?? 99))).toBeLessThan(2);
  expect(plusBox?.x ?? 0).toBeGreaterThan(moreBox?.x ?? 999);
  await expect(page.getByRole('radio', { name: 'Lista' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Fler val' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Med presentation' })).toBeVisible();
  await expect(page.getByRole('link', { name: /^Förra veckan/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /^Nästa vecka/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'Stäng sökningen' }).click();
  await expect(page.getByRole('searchbox', { name: 'Sök' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: /^Nästa vecka/ })).toBeVisible();
  if (process.env.GP_SHOTS) {
    await page.evaluate(() => localStorage.setItem('theme', 'dark'));
    await page.reload();
    await page.getByRole('button', { name: 'Sök', exact: true }).click();
    await page.screenshot({ path: `${process.env.GP_SHOTS}/start-phone-dark.png` });
  }
});

test('on a phone a filter on keeps the search open, through a reload, until its ✕ turns the filters off', async () => {
  // Arrange
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await createPresentation(page, 'Nästa vecka', fromToday(7));
  await openPresentations(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: 'Sök', exact: true }).click();
  await page.getByRole('button', { name: 'Med presentation' }).click();

  // Act
  await page.reload();

  // Assert
  await expect(page.getByRole('searchbox', { name: 'Sök' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Med presentation' })).toHaveAttribute('aria-pressed', 'true');
  if (process.env.GP_SHOTS) await page.screenshot({ path: `${process.env.GP_SHOTS}/start-phone-filtered.png` });
  await page.getByRole('button', { name: 'Stäng sökningen' }).click();
  await expect(page.getByRole('searchbox', { name: 'Sök' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Sök', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Med presentation' })).toHaveAttribute('aria-pressed', 'false');
});

test('on a computer the search and its filters are always there, without ✕, Escape emptying the field, + as far right as it', async () => {
  // Arrange
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await createPresentation(page, 'Nästa vecka', fromToday(7));
  await openPresentations(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  const field = page.getByRole('searchbox', { name: 'Sök' });

  // Act
  await field.fill('ingen sådan');
  const plusBox = await page.getByRole('button', { name: 'Ny', exact: true }).boundingBox();
  // The grey pill the field fills (SimpleInput), its padding inside it.
  const fieldBox = await field.locator('..').boundingBox();
  await field.press('Escape');

  // Assert: no 🔍 to open it and no ✕ to close it, the filters under it, + over the field's end, and Escape empties it.
  await expect(page.getByRole('button', { name: 'Sök', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Stäng sökningen' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Med presentation' })).toBeVisible();
  expect(Math.abs((plusBox?.x ?? 0) + (plusBox?.width ?? 0) - (fieldBox?.x ?? 99) - (fieldBox?.width ?? 0))).toBeLessThan(2);
  await expect(field).toHaveValue('');
  await expect(page.getByRole('link', { name: /^Nästa vecka/ })).toBeVisible();
});

test('the address names the view, the search and the filters, so it opened again shows them over the device’s', async () => {
  // Arrange: Tabell, a search and Med presentation, the address kept; then Lista and nothing, as the device's.
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await createPresentation(page, 'Nästa vecka', fromToday(7));
  await openPresentations(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.getByRole('radio', { name: 'Tabell' }).click();
  await page.getByRole('searchbox', { name: 'Sök' }).fill('nästa');
  await page.getByRole('button', { name: 'Med presentation' }).click();
  await expect(page).toHaveURL(/view=table&q=n%C3%A4sta&presentation=1$/);
  const bookmark = page.url();
  await page.getByRole('button', { name: 'Rensa' }).click();
  await page.getByRole('radio', { name: 'Lista' }).click();

  // Act
  await page.goto(bookmark);

  // Assert
  await expect(page.getByRole('radio', { name: 'Tabell' })).toBeChecked();
  await expect(page.getByRole('searchbox', { name: 'Sök' })).toHaveValue('nästa');
  await expect(page.getByRole('button', { name: 'Med presentation' })).toHaveAttribute('aria-pressed', 'true');
});

/**
 * A hundred and twenty days of events, Lista scrolled down to the hundredth, far past the rows drawn at first
 * (ui/growing.ts), opened; the row, and how far its page is scrolled.
 */
async function openedFromFar(page: Page) {
  const rows = Array.from({ length: 120 }, (_, i) => `${fromToday(i + 1)} kl 11;Samling ${i + 1}`);
  await sheetInTable(page, ['Datum och tid;Samling', ...rows]);
  await page.getByRole('radio', { name: 'Lista' }).click();
  const first = page.getByRole('link', { name: /^Samling 1\b/ });
  // The page's scroller: the first row's nearest ancestor that scrolls.
  const scroll = (by: number) =>
    first.evaluate((el, step) => {
      let s = el.parentElement;
      while (s && getComputedStyle(s).overflowY !== 'auto') s = s.parentElement;
      s?.scrollBy(0, step);
      return s?.scrollTop ?? 0;
    }, by);
  const row = page.getByRole('link', { name: /^Samling 100\b/ });
  // Down a screen at a time, as a person scrolls, the list drawing its rows as they come into view.
  await expect(async () => {
    await scroll(600);
    await expect(row).toBeInViewport({ timeout: 100 });
  }).toPass();
  const scrolled = () => scroll(0);
  const before = await scrolled();
  expect(before).toBeGreaterThan(300);
  await row.click();
  await expect(page.getByRole('heading', { name: 'Medverkande' })).toBeVisible();
  return { row, scrolled, before };
}

test('back from an event, Lista stands where it was scrolled to', async () => {
  // Arrange
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  const { row, scrolled, before } = await openedFromFar(page);

  // Act
  await page.goBack();

  // Assert
  await expect(row).toBeInViewport();
  await expect.poll(scrolled).toBeGreaterThan(before - 2);
  expect(await scrolled()).toBeLessThan(before + 2);
});

test('the event’s ‹ leads back to Lista where it was scrolled to', async () => {
  // Arrange
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  const { row, scrolled, before } = await openedFromFar(page);

  // Act
  await page.getByRole('link', { name: 'Tillbaka' }).click();

  // Assert
  await expect(row).toBeInViewport();
  expect(Math.abs((await scrolled()) - before)).toBeLessThan(2);
});

test('the start page opened anew, not gone back to, starts at its top', async () => {
  // Arrange
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await openedFromFar(page);

  // Act: a link to the start page from the event's page, as the command palette's or a message's; not its ‹, which
  // leads where the event was opened from.
  await page.evaluate(() => {
    const a = Object.assign(document.createElement('a'), { href: '/calendar' });
    document.body.append(a);
    a.click();
  });

  // Assert
  await expect(page.getByRole('link', { name: /^Samling 1\b/ })).toBeInViewport();
});

test('the heading and its buttons stand where they are as Lista, Tabell and Vecka are chosen, in a narrow window too', async () => {
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await createPresentation(page, 'Nästa vecka', fromToday(7));
  await openPresentations(page);
  const places = async () => {
    const [heading, add] = [await page.getByRole('heading', { name: 'Lilla Kyrkan', exact: true }).boundingBox(), await page.getByRole('button', { name: 'Ny', exact: true }).boundingBox()];
    return [heading!.x, heading!.y, add!.x, add!.y].map(Math.round);
  };

  // About as wide as the reading column (issue 139), narrower and wider.
  for (const width of [660, 740, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    await page.getByRole('radio', { name: 'Lista' }).click();
    await expect(page.getByRole('link', { name: /^Nästa vecka/ })).toBeVisible();
    const inList = await places();

    for (const view of ['Tabell', 'Vecka']) {
      await page.getByRole('radio', { name: view }).click();
      await expect.poll(places, `${view}, ${width} px`).toEqual(inList);
    }
  }
});

test('the start page’s round buttons at its top are 36 px high on a computer, as ‹ and × are: +, the views and the capsule', async () => {
  // Arrange
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await createPresentation(page, 'Gudstjänst', '2036-11-01'); // the views show once there is something to show

  // Act
  await openPresentations(page);

  // Assert: one size for every round button of a page's top (Lars, 2026-12-13: 32, 36 and 44 px before).
  const height = (l: Locator) => l.evaluate((el) => el.getBoundingClientRect().height);
  expect(await height(page.getByRole('button', { name: 'Ny', exact: true }))).toBe(36);
  expect(await height(page.getByRole('radiogroup').filter({ has: page.getByRole('radio', { name: 'Vecka' }) }))).toBe(36);
  expect(await height(page.getByRole('button', { name: 'Fler val', exact: true }))).toBe(36);
});
