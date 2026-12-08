// The calendar on the start page (docs/planning.md): empty, it says what it is for; a church's sheet imported becomes
// events, edited in Tabell; an event from Ny händelse gets a member in a field and a presentation, which shows the event
// it belongs to; a presentation made with a date is an event; "Med presentation" shows only those. The names are made up.
import { expect, test, type Page } from '@playwright/test';
import { launch, type Desktop } from './apps.ts';
import { addSongs, closeAdmin, dragTo, createPresentation, createSong, openAdmin, openInfo, openPresentations, setUpHost, startPage, newEventFrom, openStartSearch } from './flows.ts';

let host: Desktop | undefined;
test.afterEach(async () => {
  await host?.app.close();
  host = undefined;
});

/** The date `days` from today, `YYYY-MM-DD`. */
function fromToday(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** A picture for whoever checks the look by eye, when GP_SHOTS names a folder. */
async function shot(page: Page, name: string) {
  if (!process.env.GP_SHOTS) return;
  await page.waitForTimeout(400); // a sheet slides in for 300 ms: the picture once it stands still
  await page.screenshot({ path: `${process.env.GP_SHOTS}/${name}.png`, fullPage: true });
}

/** The start page, under the church's name. */
async function openCalendar(page: Page) {
  await openPresentations(page);
  await expect(page.getByRole('heading', { name: 'Lilla Kyrkan', exact: true })).toBeVisible();
}

test('Kalender says what it is for; a sheet imported becomes events, and a cell is edited in Tabell', async () => {
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await openCalendar(page);
  await expect(page.getByText('Planera det som händer')).toBeVisible();
  await shot(page, 'calendar-empty');
  const sheet = ['Datum och tid;Samling;Predikan;Ljud', `${fromToday(7)} kl 11;Gudstjänst;Johan Lind;`, `${fromToday(12)} kl 15-18;Fredagscafé;;`, `${fromToday(-7)} kl 11;Förra söndagen;;`, 'Någon gång i vår;Utflykt;;'].join('\n');

  await page.getByRole('button', { name: 'Importera från Excel' }).click();
  await page.getByTestId('sheet-file').setInputFiles({ name: 'program.csv', mimeType: 'text/csv', buffer: Buffer.from(sheet) });
  await expect(page.getByText('Hittade 3 händelser.')).toBeVisible();
  await expect(page.getByText('Någon gång i vår · Utflykt')).toBeVisible();
  await page.getByRole('button', { name: 'Importera 3' }).click();
  await page.getByRole('radio', { name: 'Tabell' }).click();

  const table = page.getByRole('table');
  await expect(table.getByRole('link', { name: 'Gudstjänst' })).toBeVisible();
  await expect(table.getByRole('columnheader')).toHaveText(['Datum och tid', 'Händelse', 'Predikan', 'Presentation']);
  // Fredagscafé has no Predikan: its cell is like the others, and the name typed there makes the field, the focus kept.
  const cell = table.getByRole('combobox', { name: 'Predikan, Fredagscafé' });
  await expect.poll(() => cell.evaluate((el) => getComputedStyle(el, '::placeholder').opacity)).toBe('0');
  await cell.fill('Erik Holm');
  await cell.press('Enter');
  await expect(table.getByText('Erik Holm')).toBeVisible();
  await expect(cell).toBeFocused();
  await shot(page, 'calendar-table');
  // The past only through the search (Lars, 2026-12-07: no list of its own).
  await expect(table.getByRole('link', { name: 'Förra söndagen' })).toHaveCount(0);
  await openStartSearch(page);
  await page.getByRole('searchbox', { name: 'Sök' }).fill('förra');
  await expect(table.getByRole('link', { name: 'Förra söndagen' })).toBeVisible();
});

test('an event from Ny händelse gets a member in a field and a Program, whose presentation shows the event', async () => {
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await openCalendar(page);

  await page.getByRole('button', { name: 'Ny händelse' }).first().click();
  await newEventFrom(page, /^Gudstjänst/);
  await expect(page.getByRole('combobox', { name: 'Predikan' })).toBeVisible();
  await page.getByRole('combobox', { name: 'Predikan' }).fill('Ann');
  await page.getByRole('option', { name: /Anna/ }).click();
  await expect(page.getByRole('link', { name: 'Anna', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Tid: / })).toContainText('11:00–12:00');
  await shot(page, 'event-page');
  // The time chip opens its sheet. A click, not check(): the switch follows the saved event, so it turns once the
  // change is written.
  await page.getByRole('button', { name: /^Tid: / }).click();
  const when = page.getByRole('dialog', { name: 'Tid' });
  await expect(when.getByLabel('Tid', { exact: true })).toHaveValue('11:00');
  await when.getByRole('switch', { name: 'Hela dagen' }).click();
  await expect(when.getByRole('switch', { name: 'Hela dagen' })).toBeChecked();
  await expect(when.getByLabel('Tid', { exact: true })).toHaveCount(0);
  await shot(page, 'event-all-day');
  await when.getByRole('button', { name: 'Stäng', exact: true }).first().click();
  await expect(when).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Tid: / })).toContainText('Hela dagen');
  // The Program: a programme point added on the event makes its presentation, and its running order is the program.
  const program = page.getByRole('region', { name: 'Program' });
  await program.getByRole('button', { name: 'Lägg till', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Programpunkt' }).click();
  await page.getByRole('dialog', { name: 'Ny programpunkt' }).getByLabel('Till exempel Kollekt eller Bön').fill('Predikan');
  await page.getByRole('dialog', { name: 'Ny programpunkt' }).getByRole('button', { name: 'Lägg till' }).click();
  await expect(program).toContainText('Predikan');
  await shot(page, 'event-program');
  await program.getByRole('link', { name: 'Öppna presentation' }).click();
  await expect(page.getByRole('list', { name: 'Programpunkter' }).getByRole('listitem')).toHaveText([/Predikan/]);

  // The event is in the presentation's info sheet, from the name in its bar: who does what as text.
  const info = await openInfo(page);
  await expect(info.getByTestId('event-info')).toContainText('Anna');
});

test('an event template naming a presentation template gives an event from + its tasks and its running order', async () => {
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await createSong(page, 'Härlig är jorden', [['Verse 1', 'Härlig är jorden']]);
  await closeAdmin(page);
  await page.goto(new URL('/templates', page.url()).href);
  await page.getByRole('button', { name: 'Skapa', exact: true }).click();
  await page.getByRole('dialog', { name: 'Skapa mall' }).getByLabel('Namn').fill('Söndag');
  await page.getByRole('dialog', { name: 'Skapa mall' }).getByRole('button', { name: 'Skapa', exact: true }).click();
  await addSongs(page, ['Härlig är jorden']);
  await page.goto(new URL('/calendar/templates', page.url()).href);
  await page.getByRole('button', { name: 'Skapa mall' }).click();
  await page.getByLabel('Titel').fill('Gudstjänst');
  await page.getByRole('combobox', { name: 'Presentation', exact: true }).selectOption({ label: 'Söndag' });
  await expect(page.getByRole('combobox', { name: 'Presentation', exact: true })).toHaveValue(/.+/);
  await openCalendar(page);

  await startPage(page).click();
  await newEventFrom(page, /^Gudstjänst/);

  await expect(page.getByRole('combobox', { name: 'Predikan' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Program' })).toContainText('Härlig är jorden');
  await page.getByRole('region', { name: 'Program' }).getByRole('link', { name: 'Öppna presentation' }).click();
  await expect(page.getByRole('list', { name: 'Programpunkter' }).getByRole('listitem')).toHaveText([/Härlig är jorden/]);
});

test('a presentation made with a date is in Kalender, its event', async () => {
  host = await launch();
  const page = host.page;
  await setUpHost(host);

  await createPresentation(page, 'Advent', fromToday(7), '11:00');
  await openCalendar(page);

  await expect(page.getByRole('link', { name: /^Advent/ })).toBeVisible();
});

test('Ny händelse lists Mallar and Utan mall, then asks the date and times in a second step that Escape leaves', async () => {
  // Arrange
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await openCalendar(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await startPage(page).click();
  const first = page.getByRole('dialog', { name: 'Ny händelse' });

  // Act
  await expect(first.getByRole('list', { name: 'Mallar' })).toContainText('11:00–12:00');
  await shot(page, 'new-event-phone');
  await first.getByRole('list', { name: 'Utan mall' }).getByRole('button', { name: /^Tom händelse/ }).click();
  const second = page.getByRole('dialog', { name: 'Tom händelse' });
  await expect(second.getByLabel('Tid', { exact: true })).toHaveValue('11:00');
  await expect(second.getByLabel('Titel')).toHaveValue('');
  await expect(second.getByRole('button', { name: 'Tillbaka' })).toBeVisible();
  await shot(page, 'new-event-when-phone');
  // Hela dagen, as the event's Tid has it: no times (Lars, 2026-12-07).
  await second.getByRole('switch', { name: 'Hela dagen' }).click();
  await expect(second.getByLabel('Tid', { exact: true })).toHaveCount(0);
  await page.keyboard.press('Escape');

  // Assert: back at the first step, nothing made.
  await expect(first).toBeVisible();
  await expect(second).toHaveCount(0);
});

test("Ny händelse's second step has the template's name as the title, and another typed there names the event", async () => {
  // Arrange
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await openCalendar(page);
  await startPage(page).click();
  await page.getByRole('dialog', { name: 'Ny händelse' }).getByRole('button', { name: /^Gudstjänst/ }).click();
  const when = page.getByRole('dialog', { name: 'Gudstjänst' });
  await expect(when.getByLabel('Titel')).toHaveValue('Gudstjänst');

  // Act
  await when.getByLabel('Titel').fill('Julbön');
  await when.getByRole('button', { name: 'Skapa', exact: true }).click();

  // Assert: the event's page, its title the one typed.
  await expect(page.getByRole('textbox', { name: 'Titel' })).toHaveValue('Julbön');
});

test("an event template's Veckodag is named in Ny händelse, and the event's date starts on its next one", async () => {
  // Arrange: a template Gudstjänst at 11:00, on Sundays.
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await page.goto(new URL('/calendar/templates', page.url()).href);
  await page.getByRole('button', { name: 'Skapa mall' }).click();
  await page.getByLabel('Titel').fill('Gudstjänst');
  await page.getByRole('button', { name: /^Tid: / }).click();
  await page.getByRole('combobox', { name: 'Veckodag' }).selectOption({ label: 'Söndag' });
  await expect(page.getByRole('button', { name: /^Tid: / })).toContainText('Söndag · 11:00–12:00');
  await page.keyboard.press('Escape');
  const now = new Date();
  const days = (7 - now.getDay()) % 7 || (now.getHours() >= 11 ? 7 : 0);
  await openCalendar(page);

  // Act
  await startPage(page).click();
  const first = page.getByRole('dialog', { name: 'Ny händelse' });
  await expect(first.getByRole('list', { name: 'Mallar' })).toContainText('Söndag · 11:00–12:00');
  await first.getByRole('button', { name: /^Gudstjänst/ }).click();

  // Assert: the coming Sunday, today while 11:00 is still to come.
  await expect(page.getByRole('dialog', { name: 'Gudstjänst' }).getByLabel('Datum', { exact: true })).toHaveValue(fromToday(days));
});

test('"Med presentation" shows only the events that have a presentation, and is still chosen after a reload', async () => {
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await createPresentation(page, 'Advent', fromToday(7), '11:00');
  await openCalendar(page);
  await page.getByRole('button', { name: 'Ny', exact: true }).click();
  await newEventFrom(page, /^Tom händelse/, 'Fredagscafé');
  await openCalendar(page);
  await expect(page.getByRole('link', { name: /^Fredagscafé/ })).toBeVisible();
  await shot(page, 'start-today');

  await openStartSearch(page);
  await page.getByRole('button', { name: 'Med presentation' }).click();

  await expect(page.getByRole('link', { name: /^Fredagscafé/ })).toHaveCount(0);
  await expect(page.getByRole('link', { name: /^Advent/ })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('button', { name: 'Med presentation' })).toHaveAttribute('aria-pressed', 'true');
  await shot(page, 'start-filtered');
  await page.setViewportSize({ width: 390, height: 844 });
  await shot(page, 'start-filtered-phone');
});

test('Rensa shows while a filter is on, and turns every filter off', async () => {
  // Arrange: Med presentation and Mina on.
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await createPresentation(page, 'Advent', fromToday(7), '11:00');
  await openCalendar(page);
  await openStartSearch(page);
  await expect(page.getByRole('button', { name: 'Rensa' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Med presentation' }).click();
  await page.getByRole('button', { name: 'Mina' }).click();

  // Act
  await page.getByRole('button', { name: 'Rensa' }).click();

  // Assert
  await expect(page.getByRole('button', { name: 'Med presentation' })).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByRole('button', { name: 'Mina' })).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByRole('button', { name: 'Rensa' })).toHaveCount(0);
});

test('the pill by an event’s title, Intern on a new event, is kept when Publik is chosen, and Lista shows a globe', async () => {
  // Arrange: a new event from Gudstjänst.
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await openCalendar(page);
  await page.getByRole('button', { name: 'Ny händelse' }).first().click();
  await newEventFrom(page, /^Gudstjänst/);
  await expect(page.getByRole('button', { name: 'Vem som ser händelsen: Intern' })).toBeVisible();

  // Act
  await page.getByRole('button', { name: 'Vem som ser händelsen: Intern' }).click();
  await shot(page, 'event-pill-menu');
  await page.getByRole('menuitemradio', { name: /^Publik/ }).click();
  await page.reload();

  // Assert
  await expect(page.getByRole('button', { name: 'Vem som ser händelsen: Publik' })).toBeVisible();
  await openCalendar(page);
  await expect(page.getByRole('link', { name: /^Gudstjänst/ }).getByRole('img', { name: 'Publik' })).toBeVisible();
  if (process.env.GP_SHOTS) {
    await page.getByRole('link', { name: /^Gudstjänst/ }).click();
    await page.setViewportSize({ width: 390, height: 844 });
    await shot(page, 'event-pill-phone');
  }
});

test('an event’s Anteckning, told to be seen only in the app, is kept', async () => {
  // Arrange: a new event from Gudstjänst.
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await openCalendar(page);
  await page.getByRole('button', { name: 'Ny händelse' }).first().click();
  await newEventFrom(page, /^Gudstjänst/);
  const note = page.getByRole('textbox', { name: 'Anteckning' });

  // Act
  await note.fill('Nyckel hos vaktmästaren');
  await note.blur();
  await page.reload();

  // Assert: the note is there, and nothing asks who may see the event outside the church.
  await expect(note).toHaveValue('Nyckel hos vaktmästaren');
  await expect(page.getByText('Syns bara här i appen, aldrig publikt.')).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'Synlighet' })).toHaveCount(0);
  if (process.env.GP_SHOTS) {
    await page.setViewportSize({ width: 390, height: 844 });
    for (const theme of ['light', 'dark']) {
      await page.evaluate((t) => localStorage.setItem('theme', t), theme);
      await page.reload();
      await note.scrollIntoViewIfNeeded();
      await page.screenshot({ path: `${process.env.GP_SHOTS}/event-note-${theme}.png` });
    }
  }
});

test('Lägg till medverkande adds a row above itself: Enter adds it, Escape takes it away, and the link stays', async () => {
  // Arrange: a new event from Gudstjänst, its five fields.
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await openCalendar(page);
  await page.getByRole('button', { name: 'Ny händelse' }).first().click();
  await newEventFrom(page, /^Gudstjänst/);
  const link = page.getByRole('button', { name: 'Lägg till medverkande' });
  const name = page.getByLabel('Medverkar som');

  // Act: one added with Enter, one begun and taken away with Escape.
  await link.click();
  await name.fill('Kaffe');
  await name.press('Enter');
  await link.click();
  await name.fill('Blommor');
  await name.press('Escape');

  // Assert: Kaffe is a row of its own, Blommor none, no field is left open, and the link is there for the next.
  await expect(page.getByRole('combobox', { name: 'Kaffe' })).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'Blommor' })).toHaveCount(0);
  await expect(name).toHaveCount(0);
  await expect(link).toBeVisible();
});

test('Lägg till medverkande adds the name typed when the row is left, after an Escape before it', async () => {
  // Arrange: a new event from Gudstjänst, a row begun and taken away with Escape.
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await openCalendar(page);
  await page.getByRole('button', { name: 'Ny händelse' }).first().click();
  await newEventFrom(page, /^Gudstjänst/);
  const link = page.getByRole('button', { name: 'Lägg till medverkande' });
  const name = page.getByLabel('Medverkar som');
  await link.click();
  await name.fill('Blommor');
  await name.press('Escape');

  // Act: another row, left by a click elsewhere.
  await link.click();
  await name.fill('Kaffe');
  await name.blur();

  // Assert: Kaffe is a row of its own.
  await expect(page.getByRole('combobox', { name: 'Kaffe' })).toBeVisible();
});

test('Lokaler: a room made under Inställningar is taken by an event, and another there at the same time is warned of', async () => {
  // Arrange: Lillsalen, and Fika in it on today's 11–12.
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await openAdmin(page, 'Lokaler');
  await page.getByRole('button', { name: 'Ny lokal' }).click();
  await page.getByRole('dialog', { name: 'Ny lokal' }).getByLabel('Namn').fill('Lillsalen');
  await page.getByRole('dialog', { name: 'Ny lokal' }).getByLabel('Namn').press('Enter');
  await expect(page.getByRole('list', { name: 'Lokaler' }).getByRole('listitem')).toHaveText([/Lillsalen/]);
  await closeAdmin(page);
  for (const title of ['Fika', 'Bön']) {
    await openCalendar(page);
    await startPage(page).click();
    await newEventFrom(page, /^Tom händelse/, title);

    // Act: the place chip under the title opens Plats, the church's rooms in it.
    await page.getByTestId('event-place').getByRole('button').click();
    const sheet = page.getByRole('dialog', { name: 'Plats' });
    await sheet.getByRole('menuitemcheckbox', { name: 'Lillsalen' }).click();

    await expect(sheet.getByRole('menuitemcheckbox', { name: 'Lillsalen' })).toHaveAttribute('aria-checked', 'true');
    await shot(page, `event-rooms-sheet-${title}`);
    await sheet.getByRole('button', { name: 'Stäng', exact: true }).first().click();
    await expect(sheet).toHaveCount(0);
    await expect(page.getByTestId('event-place')).toContainText('Lillsalen');
  }

  // Assert: Bön is warned of Fika, saved all the same, and the start page says where each is.
  await expect(page.getByRole('status').filter({ hasText: 'Lillsalen är bokad' })).toContainText('av Fika');
  await shot(page, 'event-rooms');
  await openCalendar(page);
  await expect(page.getByRole('link', { name: /^Bön/ })).toContainText('Lillsalen');
});

/** Lillsalen, and Fika in it today 11–12, as Vecka on the start page shows it at a desktop's width. */
async function weekWithFika(page: Page, rooms = ['Lillsalen']) {
  await page.setViewportSize({ width: 1280, height: 900 });
  await openAdmin(page, 'Lokaler');
  for (const room of rooms) {
    await page.getByRole('button', { name: 'Ny lokal' }).click();
    await page.getByRole('dialog', { name: 'Ny lokal' }).getByLabel('Namn').fill(room);
    await page.getByRole('dialog', { name: 'Ny lokal' }).getByLabel('Namn').press('Enter');
    await expect(page.getByRole('dialog', { name: 'Ny lokal' })).toHaveCount(0);
  }
  await closeAdmin(page);
  await openCalendar(page);
  await startPage(page).click();
  await newEventFrom(page, /^Tom händelse/, 'Fika');
  await page.getByTestId('event-place').getByRole('button').click();
  for (const room of rooms) await page.getByRole('dialog', { name: 'Plats' }).getByRole('menuitemcheckbox', { name: room }).click();
  await page.getByRole('dialog', { name: 'Plats' }).getByRole('button', { name: 'Stäng', exact: true }).first().click();
  await openCalendar(page);
  await page.getByRole('radio', { name: 'Vecka' }).click();
  await expect(page.getByRole('link', { name: /^Fika/ })).toBeVisible();
}

test('a free hour tapped in Vecka books it: the event takes that hour and the room picked', async () => {
  // Arrange
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await weekWithFika(page);

  // Act: 14:00 on the week's first day, the built-in Gudstjänst, then Lillsalen in the second step.
  await page.getByRole('button', { name: /kl 14:00$/ }).first().click();
  // The template's own 11:00 is not shown over the hour tapped.
  await expect(page.getByRole('dialog', { name: 'Ny händelse' }).getByRole('list', { name: 'Mallar' })).not.toContainText('11:00');
  await page.getByRole('dialog', { name: 'Ny händelse' }).getByRole('button', { name: /^Gudstjänst/ }).click();
  const when = page.getByRole('dialog', { name: 'Gudstjänst' });
  await expect(when.getByLabel('Tid', { exact: true })).toHaveValue('14:00');
  await expect(when.getByLabel('Sluttid', { exact: true })).toHaveValue('15:00');
  await when.getByRole('button', { name: 'Lillsalen' }).click();
  await shot(page, 'new-event-when');
  await when.getByRole('button', { name: 'Skapa', exact: true }).click();

  // Assert: the event is 14–15 in Lillsalen, and Vecka shows it.
  await expect(page.getByRole('button', { name: /^Tid: / })).toContainText('14:00–15:00');
  await expect(page.getByTestId('event-place')).toContainText('Lillsalen');
  await openCalendar(page);
  await expect(page.getByRole('link', { name: /^Gudstjänst/ })).toContainText('14:00 · Lillsalen');
  await shot(page, 'week');
  if (process.env.GP_SHOTS) {
    await page.setViewportSize({ width: 390, height: 844 });
    for (const theme of ['light', 'dark']) {
      await page.evaluate((t) => localStorage.setItem('theme', t), theme);
      await page.reload();
      await page.getByRole('group', { name: 'Veckans dagar' }).getByRole('button').first().click();
      await shot(page, `week-phone-${theme}`);
      await page.getByRole('radio', { name: 'Lista' }).click();
      await shot(page, `list-phone-${theme}`);
      await page.getByRole('radio', { name: 'Vecka' }).click();
    }
  }
});

test("Vecka's title opens a month, and the day chosen there shows its week", async () => {
  // Arrange: Vecka (an event first: an empty church shows no views), and the 15th of next month, whose ISO week is expected.
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await weekWithFika(page);
  const now = new Date();
  const day = new Date(Date.UTC(now.getFullYear(), now.getMonth() + 1, 15));
  const thursday = new Date(day.getTime() + (3 - ((day.getUTCDay() + 6) % 7)) * 86_400_000);
  const week = Math.ceil(((thursday.getTime() - Date.UTC(thursday.getUTCFullYear(), 0, 1)) / 86_400_000 + 1) / 7);

  // Act
  await page.getByRole('button', { name: /^Vecka \d+/ }).click();
  const month = page.getByRole('dialog', { name: 'Gå till en dag' });
  await month.getByRole('button', { name: 'Nästa månad' }).click();
  await month.getByRole('button', { name: /^\S+ 15 / }).click();

  // Assert: that week, and the month closed.
  await expect(page.getByRole('button', { name: new RegExp(`^Vecka ${week}\\b`) })).toBeVisible();
  await expect(month).toHaveCount(0);
});

test('a room unticked in Vecka hides its events, and ticked again shows them', async () => {
  // Arrange
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await weekWithFika(page);
  const lillsalen = page.getByRole('dialog', { name: 'Lokaler' }).getByRole('checkbox', { name: 'Lillsalen' });

  // Act
  await page.getByRole('button', { name: /^Lokaler:/ }).click();
  await lillsalen.uncheck();
  const hidden = await page.getByRole('link', { name: /^Fika/ }).count();
  await lillsalen.check();

  // Assert
  expect(hidden).toBe(0);
  await expect(page.getByRole('link', { name: /^Fika/ })).toBeVisible();
});

test('an event in two rooms is one block in Vecka, naming both, and stays while one of them is shown', async () => {
  // Arrange
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await weekWithFika(page, ['Lillsalen', 'Kyrksalen']);
  const fika = page.getByRole('link', { name: /^Fika/ });

  await expect(fika).toContainText('Kyrksalen, Lillsalen');
  const both = await fika.count();
  await shot(page, 'week-two-rooms');

  // Act
  await page.getByRole('button', { name: /^Lokaler:/ }).click();
  await page.getByRole('dialog', { name: 'Lokaler' }).getByRole('checkbox', { name: 'Kyrksalen' }).uncheck();

  // Assert
  expect(both).toBe(1);
  await expect(fika).toHaveCount(1);
  await expect(fika).not.toContainText('Kyrksalen');
});

test('Vecka on a phone hides the search until 🔍, and has its rooms in a dropdown that hides a room unticked', async () => {
  // Arrange
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await weekWithFika(page);
  await page.setViewportSize({ width: 390, height: 844 });
  const chip = page.getByRole('button', { name: /^Lokaler:/ });

  // Act
  await chip.click();
  await shot(page, 'week-phone-rooms');
  await page.getByRole('dialog', { name: 'Lokaler' }).getByRole('checkbox', { name: 'Lillsalen' }).uncheck();
  await page.keyboard.press('Escape');

  // Assert: no search until 🔍, Fika with Lillsalen, and the chip says what is left.
  await expect(page.getByRole('searchbox', { name: 'Sök' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: /^Fika/ })).toHaveCount(0);
  await expect(chip).toContainText('Utan lokal');
});

test('the search on a phone searches Vecka too, with the filters but Datum', async () => {
  // Arrange
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await weekWithFika(page);
  await page.setViewportSize({ width: 390, height: 844 });
  const fika = page.getByRole('link', { name: /^Fika/ });
  await expect(fika.first()).toBeVisible();

  // Act
  await page.getByRole('button', { name: 'Sök', exact: true }).click();
  await page.getByRole('searchbox', { name: 'Sök' }).fill('ingen sådan');

  // Assert
  await expect(fika).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Mina' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Datum', exact: true })).toHaveCount(0);
  await page.getByRole('searchbox', { name: 'Sök' }).fill('fika');
  await expect(fika.first()).toBeVisible();
});

test('Nollställ on an iPhone empties the end time: the field has no value attribute to go back to', async () => {
  // Arrange: an event 11–12.
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await openCalendar(page);
  await startPage(page).click();
  await newEventFrom(page, /^Tom händelse/, 'Fika');
  await page.getByRole('button', { name: /^Tid: / }).click();
  const end = page.getByRole('dialog', { name: 'Tid' }).getByLabel('Sluttid', { exact: true });
  await expect(end).toHaveValue('12:00');
  expect(await end.getAttribute('value')).toBeNull();

  // Act: as iOS's Nollställ does, the field put back to its attribute, and an input event.
  await end.evaluate((el: HTMLInputElement) => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, el.defaultValue);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });

  // Assert: saved without an end.
  await page.getByRole('dialog', { name: 'Tid' }).getByRole('button', { name: 'Stäng', exact: true }).first().click();
  await openCalendar(page);
  await expect(page.getByRole('link', { name: /^Fika/ })).toContainText('11:00');
  await expect(page.getByRole('link', { name: /^Fika/ })).not.toContainText('12:00');
});

test('a song added to an event’s Program through Lägg till is its presentation’s, dragged into order there', async () => {
  // Arrange
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await createSong(page, 'Härlig är jorden', [['Verse 1', 'Härlig är jorden']]);
  await closeAdmin(page);
  await openCalendar(page);
  await startPage(page).click();
  await newEventFrom(page, /^Tom händelse/, 'Gudstjänst');
  const program = page.getByRole('region', { name: 'Program' });

  // Act: a song from the library, then a programme point after it, then the point dragged above it, as in the
  // presentation's running order.
  await program.getByRole('button', { name: 'Lägg till', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Sång', exact: true }).click();
  const picker = page.getByRole('dialog', { name: 'Lägg till' });
  await picker.getByLabel('Sök på titel, författare eller textrad').fill('Härlig');
  await picker.getByRole('button', { name: 'Lägg till Härlig är jorden' }).click();
  await picker.getByRole('button', { name: 'Stäng' }).click();
  await expect(program.getByRole('button', { name: 'Härlig är jorden', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await program.getByRole('button', { name: 'Lägg till', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Programpunkt' }).click();
  await page.getByRole('dialog', { name: 'Ny programpunkt' }).getByLabel('Till exempel Kollekt eller Bön').fill('Välkomna');
  await page.getByRole('dialog', { name: 'Ny programpunkt' }).getByRole('button', { name: 'Lägg till' }).click();
  const rows = program.getByRole('list', { name: 'Programpunkter' }).getByRole('listitem');
  await expect(rows).toHaveText([/Härlig är jorden/, /Välkomna/]);
  await dragTo(page, rows.nth(1).getByText('Välkomna'), rows.nth(0), 'above');
  await expect(rows).toHaveText([/Välkomna/, /Härlig är jorden/]);

  // Assert: the presentation has them in that order.
  await program.getByRole('link', { name: 'Öppna presentation' }).click();
  await expect(page.getByRole('list', { name: 'Programpunkter' }).getByRole('listitem')).toHaveText([/Välkomna/, /Härlig är jorden/]);
});

test('what is added to an event’s Program goes after the selected item, and last with none selected', async () => {
  // Arrange: an event whose Program has Välkomna and Predikan, opened anew so nothing is selected.
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await openCalendar(page);
  await startPage(page).click();
  await newEventFrom(page, /^Tom händelse/, 'Gudstjänst');
  const program = page.getByRole('region', { name: 'Program' });
  const rows = program.getByRole('list', { name: 'Programpunkter' }).getByRole('listitem');
  const addPoint = async (name: string) => {
    await program.getByRole('button', { name: 'Lägg till', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Programpunkt' }).click();
    await page.getByRole('dialog', { name: 'Ny programpunkt' }).getByLabel('Till exempel Kollekt eller Bön').fill(name);
    await page.getByRole('dialog', { name: 'Ny programpunkt' }).getByRole('button', { name: 'Lägg till' }).click();
    await expect(program).toContainText(name);
  };
  await addPoint('Välkomna');
  await addPoint('Predikan');
  await page.reload();

  // Act: one added with nothing selected, then one with Välkomna selected.
  await addPoint('Välsignelse');
  await program.getByRole('button', { name: 'Välkomna', exact: true }).click();
  await addPoint('Bön');

  // Assert: in place, and the last one added is the one selected.
  await expect(rows).toHaveText([/Välkomna/, /Bön/, /Predikan/, /Välsignelse/]);
  await expect(program.getByRole('button', { name: 'Bön', exact: true })).toHaveAttribute('aria-pressed', 'true');
});

test('an empty Program says what belongs there, and gives way to the list once something is added', async () => {
  // Arrange: a new event without a template, so nothing in its Program.
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await openCalendar(page);
  await startPage(page).click();
  await newEventFrom(page, /^Tom händelse/);
  const program = page.getByRole('region', { name: 'Program' });
  await expect(program.getByRole('heading', { name: 'Inget program än' })).toBeVisible();
  // No presentation template in a new church, so nothing to start from.
  await expect(program.getByRole('button', { name: 'Börja från en mall…' })).toHaveCount(0);
  if (process.env.GP_SHOTS) {
    await page.setViewportSize({ width: 390, height: 844 });
    for (const theme of ['light', 'dark']) {
      await page.evaluate((t) => localStorage.setItem('theme', t), theme);
      await page.reload();
      await page.getByRole('region', { name: 'Program' }).scrollIntoViewIfNeeded();
      await page.screenshot({ path: `${process.env.GP_SHOTS}/program-empty-${theme}.png` });
    }
  }

  // Act
  await program.getByRole('button', { name: 'Lägg till', exact: true }).click();
  const menuWhole = await page.getByRole('menu').evaluate((m) => m.scrollHeight <= m.clientHeight);
  await page.getByRole('menuitem', { name: 'Programpunkt' }).click();
  await page.getByRole('dialog', { name: 'Ny programpunkt' }).getByLabel('Till exempel Kollekt eller Bön').fill('Välkomna');
  await page.getByRole('dialog', { name: 'Ny programpunkt' }).getByRole('button', { name: 'Lägg till' }).click();

  // Assert: Lägg till's menu was whole, not cut to the card and scrolled, and the list took the empty card's place.
  expect(menuWhole).toBe(true);
  await expect(program.getByRole('list', { name: 'Programpunkter' }).getByRole('listitem')).toHaveText([/Välkomna/]);
  await expect(program.getByRole('heading', { name: 'Inget program än' })).toHaveCount(0);
});

test('Börja från en mall… in an empty Program opens the presentation templates, and the one picked fills the Program', async () => {
  // Arrange: a presentation template Söndag with a song, and a new event without a template.
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await createSong(page, 'Härlig är jorden', [['Verse 1', 'Härlig är jorden']]);
  await closeAdmin(page);
  await page.goto(new URL('/templates', page.url()).href);
  await page.getByRole('button', { name: 'Skapa', exact: true }).click();
  await page.getByRole('dialog', { name: 'Skapa mall' }).getByLabel('Namn').fill('Söndag');
  await page.getByRole('dialog', { name: 'Skapa mall' }).getByRole('button', { name: 'Skapa', exact: true }).click();
  await addSongs(page, ['Härlig är jorden']);
  await page.goto(new URL('/', page.url()).href);
  await startPage(page).click();
  await newEventFrom(page, /^Tom händelse/);
  const program = page.getByRole('region', { name: 'Program' });

  // Act
  await program.getByRole('button', { name: 'Börja från en mall…' }).click();
  await page.getByRole('dialog', { name: 'Skapa presentation' }).getByRole('button', { name: /Söndag/ }).click();

  // Assert
  await expect(program.getByRole('list', { name: 'Programpunkter' }).getByRole('listitem')).toHaveText([/Härlig är jorden/]);
});

test('a presentation opened from its event’s Program goes back to the event by its ‹', async () => {
  // Arrange: an event, Gudstjänst, whose Program has Välkomna.
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await openCalendar(page);
  await startPage(page).click();
  await newEventFrom(page, /^Tom händelse/, 'Gudstjänst');
  const program = page.getByRole('region', { name: 'Program' });
  await program.getByRole('button', { name: 'Lägg till', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Programpunkt' }).click();
  await page.getByRole('dialog', { name: 'Ny programpunkt' }).getByLabel('Till exempel Kollekt eller Bön').fill('Välkomna');
  await page.getByRole('dialog', { name: 'Ny programpunkt' }).getByRole('button', { name: 'Lägg till' }).click();
  await expect(program).toContainText('Välkomna');
  const event = page.url();

  // Act
  await program.getByRole('link', { name: 'Öppna presentation' }).click();
  await expect(page.getByTestId('presentation-bar')).toBeVisible();
  await page.getByTestId('presentation-bar').getByRole('link', { name: 'Tillbaka', exact: true }).click();

  // Assert
  await expect(page).toHaveURL(event);
  await expect(page.getByRole('region', { name: 'Program' })).toContainText('Välkomna');
  if (process.env.GP_SHOTS) {
    await page.setViewportSize({ width: 390, height: 844 });
    for (const theme of ['light', 'dark']) {
      await page.evaluate((t) => localStorage.setItem('theme', t), theme);
      await page.reload();
      await page.getByRole('region', { name: 'Program' }).getByRole('button', { name: 'Välkomna', exact: true }).click();
      await page.getByRole('region', { name: 'Program' }).scrollIntoViewIfNeeded();
      await page.screenshot({ path: `${process.env.GP_SHOTS}/program-filled-${theme}.png` });
    }
  }
});

test('Lägg till’s menu in an event’s Program is whole on a phone when the Program has one item', async () => {
  // Arrange: an event whose Program has only Välkomna, on a phone.
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await page.setViewportSize({ width: 390, height: 844 });
  await openCalendar(page);
  await startPage(page).click();
  await newEventFrom(page, /^Tom händelse/, 'Gudstjänst');
  const program = page.getByRole('region', { name: 'Program' });
  await program.getByRole('button', { name: 'Lägg till', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Programpunkt' }).click();
  await page.getByRole('dialog', { name: 'Ny programpunkt' }).getByLabel('Till exempel Kollekt eller Bön').fill('Välkomna');
  await page.getByRole('dialog', { name: 'Ny programpunkt' }).getByRole('button', { name: 'Lägg till' }).click();
  await expect(program).toContainText('Välkomna');

  // Act
  await program.getByRole('button', { name: 'Lägg till', exact: true }).click();

  // Assert: every choice is seen whole, none cut off by the Program's card or scrolled away inside the menu.
  const choices = page.getByRole('menu').getByRole('menuitem');
  await expect(choices.first()).toBeVisible();
  // What is under each choice's top and bottom edge is that choice: a box that cuts it off would leave something else.
  const seen = await choices.evaluateAll((all) =>
    all.every((el) => {
      const r = el.getBoundingClientRect();
      const x = r.left + r.width / 2;
      return [r.top + 1, r.bottom - 1].every((y) => el.contains(document.elementFromPoint(x, y)));
    }),
  );
  expect(seen).toBe(true);
  expect(await page.getByRole('menu').evaluate((m) => m.scrollHeight <= m.clientHeight)).toBe(true);
  if (process.env.GP_SHOTS) await page.screenshot({ path: `${process.env.GP_SHOTS}/event-program-add-menu.png` });
});
