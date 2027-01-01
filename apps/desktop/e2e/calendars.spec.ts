// The church's calendars (docs/calendars.md): an Admin makes one under Inställningar, an event is moved to it from the
// chip under its title or put there in Ny händelse, the start page's Kalendrar leaves a calendar out, a calendar link
// holds only the calendars ticked, and a calendar removed moves its events to the one chosen. The names are made up.
import { expect, test, type Locator, type Page } from '@playwright/test';
import { launch, type Desktop } from './apps.ts';
import { closeAdmin, dragTo, openAdmin, openMine, openPresentations, openStartSearch, setUpHost, startPage, newEventFrom } from './flows.ts';

let host: Desktop | undefined;
test.afterEach(async () => {
  await host?.app.close();
  host = undefined;
});

/** A picture for whoever checks the look by eye, when GP_SHOTS names a folder. */
async function shot(page: Page, name: string) {
  if (!process.env.GP_SHOTS) return;
  await page.waitForTimeout(400); // a dialog fades in for 300 ms: the picture once it stands still
  await page.screenshot({ path: `${process.env.GP_SHOTS}/${name}.png`, fullPage: true });
}

/** Kalendrar under Inställningar, and a new calendar `name` made there; Inställningar left open. */
async function makeCalendar(page: Page, name: string) {
  await openAdmin(page, 'Kalendrar');
  await page.getByRole('button', { name: 'Ny kalender' }).click();
  const dialog = page.getByRole('dialog', { name: 'Ny kalender' });
  await dialog.getByLabel('Namn').fill(name);
  await dialog.getByRole('button', { name: 'Skapa', exact: true }).click();
  await expect(page.getByRole('list', { name: 'Kalendrar' })).toContainText(name);
}

/** Ny händelse with no template, titled `title`, put in calendar `calendar` in its second step when named. */
async function eventIn(page: Page, title: string, calendar?: string) {
  await openPresentations(page);
  await startPage(page).click();
  if (!calendar) return newEventFrom(page, /^Tom händelse/, title);
  await page.getByRole('dialog', { name: 'Ny händelse' }).getByRole('button', { name: /^Tom händelse/ }).click();
  await page.getByRole('dialog').getByLabel('Titel').fill(title);
  await page.getByRole('button', { name: 'Kalender: Kalender' }).click();
  await page.getByRole('menuitemradio', { name: calendar }).click();
  await expect(page.getByRole('button', { name: `Kalender: ${calendar}` })).toBeVisible();
  await page.getByRole('button', { name: 'Skapa', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
}

/** The titles of the events of the feed at `url`, and their categories, fetched as a calendar app fetches it: no session. */
async function feed(url: string): Promise<{ titles: string[]; categories: string[] }> {
  const text = await (await fetch(url)).text();
  const all = (key: string) => [...text.matchAll(new RegExp(`^${key}:(.*)$`, 'gm'))].map((m) => m[1]!.trim());
  return { titles: all('SUMMARY'), categories: all('CATEGORIES') };
}

test('an Admin makes a calendar, and an event moved to it from the chip under its title is in it', async () => {
  // Arrange
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await makeCalendar(page, 'Barn och unga');
  await shot(page, 'calendars');
  await closeAdmin(page);
  await eventIn(page, 'Tonårskväll');

  // Act
  await page.getByRole('button', { name: 'Kalender: Kalender' }).click();
  await page.getByRole('menuitemradio', { name: 'Barn och unga' }).click();

  // Assert: the chip says so, and Kalendrar counts it.
  await expect(page.getByRole('button', { name: 'Kalender: Barn och unga' })).toBeVisible();
  await shot(page, 'calendars-event-chip');
  await openAdmin(page, 'Kalendrar');
  await expect(page.getByRole('list', { name: 'Kalendrar' }).getByRole('listitem')).toHaveText([/^Kalender.*0 händelser/, /^Barn och unga.*1 händelse/]);
});

test('a calendar’s grip is named in the accessibility tree, and dragged by that name it moves the calendar', async () => {
  // Arrange
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await makeCalendar(page, 'Barn och unga');
  const list = page.getByRole('list', { name: 'Kalendrar' });

  // Act
  await dragTo(page, list.getByRole('img', { name: 'Dra för att flytta Barn och unga' }), list.getByRole('listitem').nth(0), 'above');

  // Assert
  await expect(list.getByRole('listitem')).toHaveText([/^Barn och unga/, /^Kalender/]);
});

test('Kalendrar on the start page leaves out the events of a calendar unticked, in Lista and in Vecka', async () => {
  // Arrange
  host = await launch();
  const page = host.page;
  await page.setViewportSize({ width: 1280, height: 900 });
  await setUpHost(host);
  await makeCalendar(page, 'Barn och unga');
  await closeAdmin(page);
  await eventIn(page, 'Gudstjänst');
  await eventIn(page, 'Tonårskväll', 'Barn och unga');
  await openPresentations(page);

  // Act
  await openStartSearch(page);
  await page.getByRole('button', { name: /^Kalendrar:/ }).click();
  await page.getByRole('dialog', { name: 'Kalendrar' }).getByRole('checkbox', { name: 'Kalender' }).uncheck();
  await shot(page, 'calendars-filter');
  await page.keyboard.press('Escape');

  // Assert
  await expect(page.getByRole('link', { name: /^Tonårskväll/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /^Gudstjänst/ })).toHaveCount(0);
  await page.getByRole('radio', { name: 'Vecka' }).click();
  await expect(page.getByRole('link', { name: /^Tonårskväll/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /^Gudstjänst/ })).toHaveCount(0);
});

test("Lista and Tabell mark each event with its calendar's colour once the church has two calendars", async () => {
  // Arrange: Gudstjänst in the first calendar, Barnkör in a second.
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await makeCalendar(page, 'Barn och unga');
  await closeAdmin(page);
  await eventIn(page, 'Gudstjänst');
  await eventIn(page, 'Barnkör', 'Barn och unga');
  const colour = (bar: Locator) => bar.evaluate((el) => getComputedStyle(el).backgroundColor);

  // Act
  await openPresentations(page);

  // Assert: in Lista, a bar beside each date, the two in colours apart.
  const item = (title: string) => page.getByRole('listitem').filter({ has: page.getByRole('link', { name: new RegExp(`^${title}`) }) });
  const [service, choir] = await Promise.all([colour(item('Gudstjänst').getByTestId('calendar-bar')), colour(item('Barnkör').getByTestId('calendar-bar'))]);
  expect(choir).not.toBe(service);
  await shot(page, 'list-calendar-colours');

  // Assert: in Tabell, the same bar before each weekday.
  await page.getByRole('radio', { name: 'Tabell' }).click();
  const row = (title: string) => page.getByRole('table').getByRole('row').filter({ has: page.getByRole('link', { name: new RegExp(`^${title}`) }) });
  const [serviceRow, choirRow] = await Promise.all([colour(row('Gudstjänst').getByTestId('calendar-bar')), colour(row('Barnkör').getByTestId('calendar-bar'))]);
  expect(serviceRow).toBe(service);
  expect(choirRow).toBe(choir);
  await shot(page, 'table-calendar-colours');
});

test('a row of Lista comes with its calendar’s bar, so its title is not moved aside after', async () => {
  // Arrange: two calendars, an event in each; every row as it is first drawn watched from the page's start.
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await makeCalendar(page, 'Barn och unga');
  await closeAdmin(page);
  await eventIn(page, 'Gudstjänst');
  await eventIn(page, 'Barnkör', 'Barn och unga');
  await openPresentations(page);
  await page.addInitScript(() => {
    const seen: boolean[] = [];
    Object.assign(window, { rowsDrawn: seen });
    new MutationObserver((changes) => {
      for (const c of changes)
        for (const n of c.addedNodes)
          if (n instanceof HTMLElement) for (const a of n.matches('a[data-nav-index]') ? [n] : n.querySelectorAll('a[data-nav-index]')) seen.push(!!a.querySelector('[data-testid="calendar-bar"]'));
    }).observe(document, { childList: true, subtree: true });
  });

  // Act
  await page.reload();
  await expect(page.getByRole('link', { name: /^Barnkör/ })).toBeVisible();

  // Assert
  const drawn = await page.evaluate(() => (window as unknown as { rowsDrawn: boolean[] }).rowsDrawn);
  expect(drawn.length).toBeGreaterThan(0);
  expect(drawn.every(Boolean)).toBe(true);
});

test('a calendar link holds only the calendars ticked, each event naming its calendar', async () => {
  // Arrange
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await makeCalendar(page, 'Barn och unga');
  await closeAdmin(page);
  await eventIn(page, 'Gudstjänst');
  await eventIn(page, 'Tonårskväll', 'Barn och unga');
  await openMine(page, 'Kalenderlänkar');

  // Act
  await page.getByRole('button', { name: 'Skapa kalenderlänk' }).click();
  const create = page.getByRole('dialog', { name: 'Skapa kalenderlänk' });
  await create.getByRole('radio', { name: /^Alla händelser/ }).click();
  await create.getByRole('group', { name: 'Vilka kalendrar' }).getByRole('checkbox', { name: 'Barn och unga' }).click();
  await shot(page, 'calendars-feed-new');
  await create.getByRole('button', { name: 'Skapa', exact: true }).click();
  const created = page.getByRole('dialog', { name: 'Kalenderlänken är skapad' });
  const url = await created.getByRole('textbox', { name: 'Kalenderlänk' }).inputValue();
  await created.getByRole('button', { name: 'Stäng', exact: true }).click();

  // Assert
  expect(await feed(url)).toEqual({ titles: ['Tonårskväll'], categories: ['Barn och unga'] });
  await expect(page.getByRole('list', { name: 'Kalenderlänkar' })).toContainText('Alla händelser · Barn och unga');
});

test('a calendar link changed afterwards holds the calendars chosen then, at the same address', async () => {
  // Arrange: a link of every event in every calendar.
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await makeCalendar(page, 'Barn och unga');
  await closeAdmin(page);
  await eventIn(page, 'Gudstjänst');
  await eventIn(page, 'Tonårskväll', 'Barn och unga');
  await openMine(page, 'Kalenderlänkar');
  await page.getByRole('button', { name: 'Skapa kalenderlänk' }).click();
  const create = page.getByRole('dialog', { name: 'Skapa kalenderlänk' });
  await create.getByRole('radio', { name: /^Alla händelser/ }).click();
  await create.getByRole('button', { name: 'Skapa', exact: true }).click();
  const url = await page.getByRole('dialog', { name: 'Kalenderlänken är skapad' }).getByRole('textbox', { name: 'Kalenderlänk' }).inputValue();
  await page.getByRole('dialog', { name: 'Kalenderlänken är skapad' }).getByRole('button', { name: 'Stäng', exact: true }).click();

  // Act
  await page.getByRole('button', { name: 'Ändra Min kalender' }).click();
  const edit = page.getByRole('dialog', { name: 'Min kalender' });
  await edit.getByRole('group', { name: 'Vilka kalendrar' }).getByRole('checkbox', { name: 'Kalender', exact: true }).click();
  await shot(page, 'calendars-feed-edit');
  await edit.getByRole('button', { name: 'Spara', exact: true }).click();
  await expect(edit).toHaveCount(0);

  // Assert
  expect((await feed(url)).titles).toEqual(['Gudstjänst']);
});

test('a calendar removed moves its events to the calendar chosen', async () => {
  // Arrange
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await makeCalendar(page, 'Barn och unga');
  await closeAdmin(page);
  await eventIn(page, 'Tonårskväll', 'Barn och unga');
  await openAdmin(page, 'Kalendrar');

  // Act
  await page.getByRole('button', { name: 'Fler val för Barn och unga' }).click();
  await page.getByRole('menuitem', { name: 'Ta bort' }).click();
  const remove = page.getByRole('dialog', { name: 'Ta bort Barn och unga?' });
  await expect(remove.getByRole('radio', { name: 'Kalender' })).toHaveAttribute('aria-checked', 'true');
  await shot(page, 'calendars-remove');
  await remove.getByRole('button', { name: 'Ta bort', exact: true }).click();

  // Assert: one calendar left, Tonårskväll in it, and nothing of calendars on the event's page.
  await expect(page.getByRole('list', { name: 'Kalendrar' }).getByRole('listitem')).toHaveText([/^Kalender.*1 händelse/]);
  await openPresentations(page);
  await page.getByRole('link', { name: /^Tonårskväll/ }).click();
  await expect(page.getByRole('button', { name: /^Kalender:/ })).toHaveCount(0);
});

test("the only calendar's ⋯ shows its menu whole, not cut to the row", async () => {
  // Arrange: one calendar, one row; a card that clipped its rows cut the menu to a line (Lars, 2026-12-08).
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await openAdmin(page, 'Kalendrar');

  // Act
  await page.getByRole('button', { name: 'Fler val för Kalender' }).click();
  await shot(page, 'calendars-menu');

  // Assert: in view whole, its box clipped by no card (a click would scroll a cut menu to it, and pass).
  await expect(page.getByRole('menuitem', { name: 'Ändra kalender' })).toBeInViewport({ ratio: 1 });
});

test("Ny händelse's Kalender shows its calendars whole, not cut to its row", async () => {
  // Arrange: two calendars; the row's rounded group clipped the menu away, so a click did nothing (Lars, 2026-12-10).
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await makeCalendar(page, 'Barn och unga');
  await closeAdmin(page);
  await openPresentations(page);
  await startPage(page).click();
  await page.getByRole('dialog', { name: 'Ny händelse' }).getByRole('button', { name: /^Tom händelse/ }).click();

  // Act
  await page.getByRole('button', { name: 'Kalender: Kalender' }).click();
  await shot(page, 'new-event-calendar-menu');

  // Assert: in view whole, its box clipped by no group (a click would scroll a cut menu to it, and pass).
  await expect(page.getByRole('menuitemradio', { name: 'Barn och unga' })).toBeInViewport({ ratio: 1 });
});

/** The day `days` from today as iCalendar writes it, YYYYMMDD. */
const icsDay = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10).replaceAll('-', '');

test("a calendar's .ics file imported goes to a new calendar of its name, its repeats each an event", async () => {
  // Arrange: a calendar of one event, one past and one repeating weekly three times.
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  const ics = [
    'BEGIN:VCALENDAR',
    'X-WR-CALNAME:Kyrkans program',
    'BEGIN:VEVENT',
    'UID:gudstjanst',
    `DTSTART;TZID=Europe/Stockholm:${icsDay(5)}T110000`,
    `DTEND;TZID=Europe/Stockholm:${icsDay(5)}T120000`,
    'SUMMARY:Gudstjänst',
    'END:VEVENT',
    'BEGIN:VEVENT',
    'UID:forra',
    `DTSTART;TZID=Europe/Stockholm:${icsDay(-10)}T110000`,
    'SUMMARY:Förra veckan',
    'END:VEVENT',
    'BEGIN:VEVENT',
    'UID:bon',
    `DTSTART;TZID=Europe/Stockholm:${icsDay(2)}T180000`,
    'RRULE:FREQ=WEEKLY;COUNT=3',
    'SUMMARY:Bönekväll',
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');
  await openPresentations(page);
  await page.getByRole('button', { name: 'Fler val' }).click();
  await page.getByRole('menuitem', { name: 'Importera från kalender' }).click();
  const dialog = page.getByRole('dialog', { name: 'Importera från kalender' });

  // Act
  await dialog.getByTestId('ics-file').setInputFiles({ name: 'kyrkan.ics', mimeType: 'text/calendar', buffer: Buffer.from(ics) });
  await expect(dialog.getByRole('listitem')).toContainText(['Kyrkans program4 händelser']);
  await expect(dialog.getByLabel('Till kalender')).toHaveValue('');
  await shot(page, 'calendars-ics-import');
  await dialog.getByRole('button', { name: 'Importera 4' }).click();

  // Assert: the coming events are in Lista, and Kalendrar counts them in the new calendar.
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole('link', { name: /^Gudstjänst/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /^Bönekväll/ })).toHaveCount(3);
  await expect(page.getByRole('link', { name: /^Förra veckan/ })).toHaveCount(0);
  await openAdmin(page, 'Kalendrar');
  await expect(page.getByRole('list', { name: 'Kalendrar' }).getByRole('listitem')).toHaveText([/^Kalender.*0 händelser/, /^Kyrkans program.*4 händelser/]);
});
