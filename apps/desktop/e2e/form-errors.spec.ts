// A form says what is wrong, under the field and tied to it for a screen reader: an event that ends before it starts,
// Skapa användare without a name, and a song's year that cannot be used.
import { expect, test, type Locator, type Page } from '@playwright/test';
import { launch, type Desktop } from './apps.ts';
import { createSong, openAdmin, openPresentations, setUpHost, startPage } from './flows.ts';

let host: Desktop | undefined;
test.afterEach(async () => {
  await host?.app.close();
  host = undefined;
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

test('a new event that ends before it starts is not made and says why; after midnight, the next day, it is', async () => {
  // Arrange
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  const form = await newEvent(page);
  const endTime = form.getByLabel('Sluttid');
  await form.getByLabel('Tid', { exact: true }).fill('22:00');

  // Act
  await endTime.fill('01:00');
  await form.getByRole('button', { name: 'Skapa', exact: true }).click();

  // Assert: still in the form, its end said to be wrong.
  await expect(form).toBeVisible();
  await expectWrong(endTime, ENDS_BEFORE);
  await expectWrong(form.getByLabel('Slutdatum'), ENDS_BEFORE);

  // Act: the day after as its end.
  await form.getByLabel('Slutdatum').fill(NEXT_DAY);
  await expectRight(endTime);
  await form.getByRole('button', { name: 'Skapa', exact: true }).click();

  // Assert
  await expect(page.getByRole('button', { name: /^Tid: .*22:00.*01:00/ })).toBeVisible();
});

test("an event's Tid keeps an end before the start out of the calendar, and saves it once it is the next day's", async () => {
  // Arrange: an event at 22:00 to 23:00.
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  const form = await newEvent(page);
  await form.getByLabel('Tid', { exact: true }).fill('22:00');
  await form.getByRole('button', { name: 'Skapa', exact: true }).click();
  const chip = page.getByRole('button', { name: /^Tid: / });
  await chip.click();
  const sheet = page.getByRole('dialog', { name: 'Tid' });

  // Act
  await sheet.getByLabel('Sluttid').fill('01:00');

  // Assert: said, kept in the field, and not saved.
  await expectWrong(sheet.getByLabel('Sluttid'), ENDS_BEFORE);
  await expect(sheet.getByLabel('Sluttid')).toHaveValue('01:00');
  await expect(chip).toContainText('22:00–23:00');

  // Act
  await sheet.getByLabel('Slutdatum').fill(NEXT_DAY);

  // Assert: both saved.
  await expectRight(sheet.getByLabel('Sluttid'));
  await page.reload();
  await expect(chip).toContainText(/22:00.*01:00/);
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
  await expectRight(page.getByLabel('Sluttid'));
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
  await expectRight(form.getByLabel('Sluttid'));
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
