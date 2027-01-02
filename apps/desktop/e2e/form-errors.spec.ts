// A form says what is wrong, under the field and tied to it for a screen reader: an event that ends before it starts,
// Skapa användare without a name, and a song's year that cannot be used.
import { expect, test, type Locator, type Page } from '@playwright/test';
import { launch, type Desktop } from './apps.ts';
import { createSong, openAdmin, openPresentations, pair, reloadSaved, setUpHost, startPage } from './flows.ts';

let host: Desktop | undefined;
let second: Desktop | undefined;
test.afterEach(async () => {
  await second?.app.close();
  await host?.app.close();
  host = undefined;
  second = undefined;
});

const ENDS_BEFORE = /^Händelsen slutar före den börjar/;
const DAY = '2030-05-04';
const NEXT_DAY = '2030-05-05';

/** The field is marked wrong, and a screen reader reads `text` with it. */
async function expectWrong(field: Locator, text: string | RegExp) {
  await expect(field).toHaveAttribute('aria-invalid', 'true');
  await expect(field).toHaveAccessibleDescription(text);
}

async function expectRight(field: Locator) {
  await expect(field).not.toHaveAttribute('aria-invalid');
  await expect(field).toHaveAccessibleDescription('');
}

/** The field is right, and a screen reader reads with it that the event ends the next day, `when`. */
async function expectNextDay(field: Locator, when: string) {
  await expect(field).not.toHaveAttribute('aria-invalid');
  await expect(field).toHaveAccessibleDescription(`Slutar nästa dag, ${when}.`);
}

/** Ny händelse's second step, from Tom händelse. */
async function newEvent(page: Page) {
  await openPresentations(page);
  await startPage(page).click();
  await page.getByRole('dialog', { name: 'Ny händelse' }).getByRole('button', { name: /^Tom händelse/ }).click();
  const form = page.getByRole('dialog', { name: 'Tom händelse' });
  await form.getByLabel('Titel').fill('Nattvandring');
  await form.getByLabel('Datum', { exact: true }).fill(DAY);
  return form;
}

test('a new event at 23:30 ends after midnight: the form says the next day, and so do its page, Lista and Tabell', async () => {
  // Arrange
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  const form = await newEvent(page);

  // Act: 11:00 to 12:00 moved; the time written out, so the test is the same at any hour (issue 172).
  await form.getByLabel('Tid', { exact: true }).fill('23:30');

  // Assert
  await expect(form.getByLabel('Sluttid')).toHaveValue('00:30');
  await expect(form.getByLabel('Slutdatum')).toHaveValue(NEXT_DAY);
  await expectNextDay(form.getByLabel('Sluttid'), 'söndag 5 maj 00:30');

  // Act
  await form.getByRole('button', { name: 'Skapa', exact: true }).click();

  // Assert
  await expect(page.getByRole('button', { name: /^Tid: / })).toContainText('23:30 – sön 00:30');
  await openPresentations(page);
  await expect(page.getByRole('link', { name: /^Nattvandring/ })).toContainText('23:30 – sön 00:30');
  await page.getByRole('radio', { name: 'Tabell' }).click();
  await expect(page.getByRole('table').getByRole('row').filter({ hasText: 'Nattvandring' })).toContainText('23:30 – sön 00:30');
});

test("an all-day event given a start at 23:30 in Tid is saved with its end the next day, and back on the same day with the end before midnight", async () => {
  // Arrange
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  const form = await newEvent(page);
  await form.getByRole('switch', { name: 'Hela dagen' }).click();
  await form.getByRole('button', { name: 'Skapa', exact: true }).click();
  const chip = page.getByRole('button', { name: /^Tid: / });
  await chip.click();
  const sheet = page.getByRole('dialog', { name: 'Tid' });

  // Act
  await sheet.getByRole('switch', { name: 'Hela dagen' }).click();
  await sheet.getByLabel('Tid', { exact: true }).fill('23:30');

  // Assert
  await expectNextDay(sheet.getByLabel('Sluttid'), 'söndag 5 maj 00:30');
  await expect(chip).toContainText('23:30 – sön 00:30');

  // Act
  await sheet.getByLabel('Sluttid').fill('23:45');

  // Assert
  await expectRight(sheet.getByLabel('Sluttid'));
  await reloadSaved(host);
  await expect(chip).toContainText('23:30–23:45');
});

test('a new event that ends almost a day later is not made and says why; with the next day chosen it is', async () => {
  // Arrange
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  const form = await newEvent(page);
  const endTime = form.getByLabel('Sluttid');

  // Act: 11:00 to 10:00.
  await endTime.fill('10:00');
  await form.getByRole('button', { name: 'Skapa', exact: true }).click();

  // Assert: still in the form, its end said to be wrong.
  await expect(form).toBeVisible();
  await expectWrong(endTime, ENDS_BEFORE);
  await expectWrong(form.getByLabel('Slutdatum'), ENDS_BEFORE);

  // Act: the day after as its end.
  await form.getByLabel('Slutdatum').fill(NEXT_DAY);
  await expectNextDay(endTime, 'söndag 5 maj 10:00');
  await form.getByRole('button', { name: 'Skapa', exact: true }).click();

  // Assert
  await expect(page.getByRole('button', { name: /^Tid: .*11:00.*10:00/ })).toBeVisible();
});

test("an event's Tid keeps an end before the start out of the calendar, and saves it once it is the next day's", async () => {
  // Arrange: an event at 11:00 to 12:00.
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  const form = await newEvent(page);
  await form.getByRole('button', { name: 'Skapa', exact: true }).click();
  const chip = page.getByRole('button', { name: /^Tid: / });
  await chip.click();
  const sheet = page.getByRole('dialog', { name: 'Tid' });

  // Act
  await sheet.getByLabel('Sluttid').fill('10:00');

  // Assert: said, kept in the field, and not saved.
  await expectWrong(sheet.getByLabel('Sluttid'), ENDS_BEFORE);
  await expect(sheet.getByLabel('Sluttid')).toHaveValue('10:00');
  await expect(chip).toContainText('11:00–12:00');

  // Act
  await sheet.getByLabel('Slutdatum').fill(NEXT_DAY);

  // Assert: both saved.
  await expectNextDay(sheet.getByLabel('Sluttid'), 'söndag 5 maj 10:00');
  await reloadSaved(host);
  await expect(chip).toContainText('11:00 – sön 10:00');
});

/** Whether the computer's language writes a time in 12 hours, and a time field so. */
const usesHalfDays = (page: Page) => page.evaluate(() => new Intl.DateTimeFormat(undefined, { hour: 'numeric' }).resolvedOptions().hour12);

/** 20:00 typed in the time field that has focus, a key at a time, as the computer's language writes a time. */
async function type2000(page: Page) {
  await page.keyboard.type((await usesHalfDays(page)) ? '0800P' : '2000');
}

const WAYS_OUT: [string, (page: Page) => Promise<unknown>][] = [
  ['Escape', (page) => page.keyboard.press('Escape')],
  ['a click beside it', (page) => page.mouse.click(5, 5)],
  ['Back, as on a phone', (page) => page.goBack().then(() => page.goForward())],
];
/** An event at 18:00 to 21:00, its Tid open; the chip that opens it, the sheet and its start. */
async function eveningEvent(page: Page) {
  const form = await newEvent(page);
  await form.getByLabel('Tid', { exact: true }).fill('18:00');
  await form.getByLabel('Sluttid').fill('21:00');
  await form.getByRole('button', { name: 'Skapa', exact: true }).click();
  const chip = page.getByRole('button', { name: /^Tid: / });
  await chip.click();
  const sheet = page.getByRole('dialog', { name: 'Tid' });
  return { chip, sheet, start: sheet.getByLabel('Tid', { exact: true }) };
}

for (const [how, leave] of WAYS_OUT) {
  test(`a start typed with the keyboard in an event's Tid is kept when the sheet closes by ${how}, and its end counted from the times before`, async () => {
    // Arrange
    host = await launch();
    const page = host.page;
    await setUpHost(host);
    const { chip, sheet, start } = await eveningEvent(page);

    // Act
    await start.focus();
    await type2000(page);
    await expect(start).toHaveValue('20:00');
    await leave(page);

    // Assert: not by way of 02:00, which would end it at 05:00.
    await expect(sheet).toHaveCount(0);
    await expect(chip).toContainText('20:00–23:00');
    await page.reload();
    await expect(chip).toContainText('20:00–23:00');
  });
}

/** 17:00 typed in an event's end with a pause after the first digit, long enough to save it: 01:00, the day after. */
async function typeTooEarly({ chip, sheet }: Awaited<ReturnType<typeof eveningEvent>>) {
  const end = sheet.getByLabel('Sluttid');
  await end.fill('01:00');
  await expect(chip).toContainText('18:00 – sön 01:00');
  await end.fill('17:00');
  await expectWrong(end, ENDS_BEFORE);
}

for (const [how, leave] of WAYS_OUT) {
  test(`a half-typed end saved on the way to one before the start is taken back when the sheet closes by ${how}`, async () => {
    // Arrange
    host = await launch();
    const page = host.page;
    await setUpHost(host);
    const event = await eveningEvent(page);

    // Act
    await typeTooEarly(event);
    await leave(page);

    // Assert
    await expect(event.sheet).toHaveCount(0);
    await expect(event.chip).toContainText('18:00–21:00');
    await page.reload();
    await expect(event.chip).toContainText('18:00–21:00');
  });
}

test('a half-typed end is taken back when the page goes out of sight with an end before the start, and the typing goes on from there', async () => {
  // Arrange
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  const event = await eveningEvent(page);
  await typeTooEarly(event);

  // Act
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { get: () => 'hidden', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });

  // Assert: the event as it was, the field as it was typed.
  await expect(event.chip).toContainText('18:00–21:00');
  const end = event.sheet.getByLabel('Sluttid');
  await expect(end).toHaveValue('17:00');
  await expectWrong(end, ENDS_BEFORE);

  // Act
  await end.fill('22:00');

  // Assert: the same evening.
  await expect(event.chip).toContainText('18:00–22:00');
});

test('an end someone else changes meanwhile is kept when a half-typed start is taken back', async () => {
  // Arrange: a second computer at the same event, which has the half-typed start.
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  second = await launch({ server: host.base });
  await pair(page, second.page, 'Andra datorn');
  await openPresentations(page);
  const { chip, sheet, start } = await eveningEvent(page);
  await start.fill('02:00');
  await expect(chip).toContainText('02:00–05:00');
  await second.page.goto(new URL(new URL(page.url()).pathname, second.page.url()).href);
  const theirChip = second.page.getByRole('button', { name: /^Tid: / });
  await expect(theirChip).toContainText('02:00–05:00');

  // Act
  await theirChip.click();
  await second.page.getByRole('dialog', { name: 'Tid' }).getByLabel('Sluttid').fill('23:30');
  await expect(chip).toContainText('02:00–23:30');
  await start.fill('23:45');
  await expectWrong(sheet.getByLabel('Sluttid'), ENDS_BEFORE);
  await page.keyboard.press('Escape');

  // Assert
  await expect(chip).toContainText('18:00–23:30');
  await expect(theirChip).toContainText('18:00–23:30');
});

test('Ny händelse closed with an end before the start makes no event', async () => {
  // Arrange
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  const form = await newEvent(page);
  await form.getByLabel('Tid', { exact: true }).fill('18:00');
  await form.getByLabel('Sluttid').fill('17:00');
  await expectWrong(form.getByLabel('Sluttid'), ENDS_BEFORE);

  // Act: back to the templates, then out.
  await page.keyboard.press('Escape');
  await expect(form).toHaveCount(0);
  await page.keyboard.press('Escape');

  // Assert
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByText('Nattvandring')).toHaveCount(0);
});

test('a start typed in an event\'s Tid is saved while its field has focus, a digit at a time too, and is there when the app has quit', async () => {
  // Arrange
  host = await launch();
  await setUpHost(host);
  const { chip, start } = await eveningEvent(host.page);
  const { dataDir, port } = host;
  const address = new URL(host.page.url()).pathname;

  // Act: a pause after the first digit, long enough to save it; then the whole time, and the app quits.
  await start.fill('02:00');
  await expect(chip).toContainText('02:00–05:00');
  await start.fill('20:00');
  await expect(chip).toContainText('20:00–23:00');
  await expect(start).toBeFocused();
  await host.app.close();
  host = await launch({ dataDir, port });
  await host.page.goto(new URL(address, host.base).href);

  // Assert
  await expect(host.page.getByRole('button', { name: /^Tid: / })).toContainText('20:00–23:00');
});

test("a start emptied in an event's Tid keeps its field until it is left: typed anew it is the start, left empty the event is all day", async () => {
  // Arrange
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  const { chip, sheet, start } = await eveningEvent(page);
  const allDay = sheet.getByRole('switch', { name: 'Hela dagen' });

  // Act: the hour taken away.
  await start.focus();
  await page.keyboard.press('Backspace');

  // Assert
  await expect(start).toHaveValue('');
  await expect(allDay).not.toBeChecked();

  // Act
  await type2000(page);
  await page.keyboard.press('Escape');

  // Assert
  await expect(chip).toContainText('20:00–23:00');

  // Act
  await chip.click();
  await start.focus();
  await page.keyboard.press('Backspace');
  await start.blur();

  // Assert
  await expect(allDay).toBeChecked();
  await expect(start).toHaveCount(0);
  await expect(chip).toContainText('Hela dagen');
});

test('Hela dagen pressed on an emptied start turns it on', async () => {
  // Arrange
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  const { chip, sheet, start } = await eveningEvent(page);
  await start.focus();
  await page.keyboard.press('Backspace');

  // Act
  await sheet.getByRole('switch', { name: 'Hela dagen' }).click();

  // Assert
  await expect(sheet.getByRole('switch', { name: 'Hela dagen' })).toBeChecked();
  await expect(chip).toContainText('Hela dagen');
});

test('a start emptied and typed anew in Ny händelse keeps its field and the length', async () => {
  // Arrange
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  const form = await newEvent(page);
  const start = form.getByLabel('Tid', { exact: true });
  await start.fill('18:00');
  await form.getByLabel('Sluttid').fill('19:30');

  // Act
  await start.focus();
  await page.keyboard.press('Backspace');
  await type2000(page);

  // Assert
  await expect(start).toHaveValue('20:00');
  await expect(form.getByLabel('Sluttid')).toHaveValue('21:30');
});

test("a start corrected before its field is left keeps the length a new event had", async () => {
  // Arrange
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  const form = await newEvent(page);
  const start = form.getByLabel('Tid', { exact: true });
  await start.fill('18:00');
  await form.getByLabel('Sluttid').fill('22:00');

  // Act: first so late that the end is the day after.
  await start.fill('23:00');
  await expect(form.getByLabel('Sluttid')).toHaveValue('03:00');
  await start.fill('19:00');

  // Assert
  await expect(form.getByLabel('Sluttid')).toHaveValue('23:00');
  await expect(form.getByLabel('Slutdatum')).toHaveValue(DAY);
});

test('an event from a template that ends after midnight ends the day after it starts', async () => {
  // Arrange: a template from 22:00 to 01:00, which has no dates.
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await page.goto(new URL('/calendar/templates', page.url()).href);
  await page.getByRole('button', { name: 'Skapa mall' }).click();
  await page.getByLabel('Titel').fill('Nattmässa');
  await page.getByRole('button', { name: /^Tid: / }).click();
  await page.locator('input[aria-label="Tid"]').fill('22:00');
  await page.getByLabel('Sluttid').fill('01:00');
  await expectNextDay(page.getByLabel('Sluttid'), '01:00');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: /^Tid: / })).toContainText('22:00–01:00');
  await openPresentations(page);

  // Act
  await startPage(page).click();
  await page.getByRole('dialog', { name: 'Ny händelse' }).getByRole('button', { name: /^Nattmässa/ }).click();
  const form = page.getByRole('dialog', { name: 'Nattmässa' });
  await form.getByLabel('Datum', { exact: true }).fill(DAY);

  // Assert: the end moves with the date, and nothing is wrong.
  await expect(form.getByLabel('Slutdatum')).toHaveValue(NEXT_DAY);
  await expectNextDay(form.getByLabel('Sluttid'), 'söndag 5 maj 01:00');
});

test('Skapa användare says that the name is missing, and the focus goes there', async () => {
  // Arrange
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await openAdmin(page, 'Användare');
  await page.getByRole('button', { name: 'Skapa', exact: true }).click();
  const form = page.getByRole('dialog', { name: 'Skapa användare' });
  const name = form.getByLabel('Namn');
  await form.getByLabel('E-post').fill('inte-en-adress');

  // Act
  await form.getByRole('button', { name: 'Skapa', exact: true }).click();

  // Assert
  await expectWrong(name, 'Skriv ett namn.');
  await expectWrong(form.getByLabel('E-post'), 'Ogiltig e-postadress');
  await expect(name).toBeFocused();

  // Act: what was missing filled in.
  await name.fill('Eva');
  await expectRight(name);
  await form.getByLabel('E-post').fill('eva@example.com');
  await expectRight(form.getByLabel('E-post'));
  await form.getByLabel('E-post').fill('');
  await form.getByRole('button', { name: 'Skapa', exact: true }).click();

  // Assert
  await expect(page.getByRole('heading', { name: 'Eva', exact: true })).toBeVisible();
});

test('a year that cannot be used stays in its field with what is wrong, and the song keeps the year it had', async () => {
  // Arrange
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await createSong(page, 'Morgonsång', [['Verse 1', 'Morgonen gryr']]);
  const year = page.getByLabel('År');
  await year.fill('1998');
  await year.blur();

  for (const typed of ['19988', 'ca 1998']) {
    // Act
    await year.fill(typed);
    await year.blur();

    // Assert
    await expectWrong(year, /^Årtalet sparas inte/);
    await expect(year).toHaveValue(typed);
  }
  await page.reload();
  await expect(year).toHaveValue('1998');
  await expectRight(year);
});
