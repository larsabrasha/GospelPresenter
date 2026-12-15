// Templates (spec 03 "Template", screen 3): made on the templates page or from a
// presentation, edited in the presentation editor under a banner, used to
// make presentations from the start page, whose picker leads to the templates
// page, and deleted to their own trash.
import { expect, test } from '@playwright/test';
import { launch, type Desktop } from './apps.ts';
import { addSongs, closeAdmin, closeInfo, createSong, fromInfo, newPresentation, openInfo, openAdmin, openPresentations, setUpHost, startPage } from './flows.ts';

let host: Desktop | undefined;

test.afterEach(async () => {
  await host?.app.close();
  host = undefined;
});

test('PRES-A30, A3, A31: a template is made, filled, used for a presentation, saved from one and deleted', async () => {
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await createSong(page, 'Härlig är jorden', [['Verse 1', 'Härlig är jorden']]);

  // PRES-A30: the templates page, empty (by its address: the picker that leads there shows only with templates), then
  // a template with its weekly slot, opened in the editor.
  await closeAdmin(page);
  await page.goto(new URL('/templates', page.url()).href);
  await expect(page.getByRole('heading', { name: 'Inga mallar' })).toBeVisible();
  await page.getByRole('button', { name: 'Skapa', exact: true }).click();
  const create = page.getByRole('dialog', { name: 'Skapa mall' });
  await create.getByLabel('Namn').fill('Söndag');
  // The name only: a weekday, time and place are an event template's (Lars, 2026-12-07).
  await expect(create.getByLabel('Dag')).toHaveCount(0);
  await create.getByRole('button', { name: 'Skapa', exact: true }).click();
  await expect(page.getByText('Du redigerar en mall')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Söndag', exact: true })).toBeVisible();
  await expect(page.getByTestId('schedule')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Starta presentation' })).toHaveCount(0);
  await addSongs(page, ['Härlig är jorden']);
  await expect((await openInfo(page)).getByRole('button', { name: 'Spara som mall…', exact: true })).toHaveCount(0);
  await closeInfo(page);
  // ‹ goes back to Presentationsmallar, where the template was opened from, and its ‹ to the start page.
  await page.getByRole('link', { name: 'Tillbaka till presentationsmallarna' }).click();
  await expect(page.getByRole('list', { name: 'Presentationsmallar' }).getByRole('listitem')).toHaveText([/^Söndag/]);
  await page.getByRole('link', { name: 'Tillbaka till presentationerna' }).click();
  await expect(startPage(page)).toBeVisible();

  // PRES-A3: Skapa on the start page offers the template, and the dialog is prefilled from it: its name, no date or
  // place, which are an event's (Lars, 2026-12-07).
  await openPresentations(page);
  await newPresentation(page);
  const picker = page.getByRole('dialog', { name: 'Skapa presentation' });
  await expect(picker.getByRole('button', { name: 'Tom presentation' })).toBeVisible();
  await expect(picker.getByRole('link', { name: 'Hantera mallar' })).toHaveAttribute('href', '/templates');
  await picker.getByRole('button', { name: 'Söndag', exact: true }).click();
  // ‹ goes back to the templates, one step (Lars, 2026-12-07).
  await page.getByRole('dialog', { name: 'Skapa presentation' }).getByRole('button', { name: 'Tillbaka' }).click();
  await picker.getByRole('button', { name: 'Söndag', exact: true }).click();
  const details = page.getByRole('dialog', { name: 'Skapa presentation' });
  await expect(details.getByLabel('Namn')).toHaveValue('Söndag');
  await expect(details.getByLabel('Datum')).toHaveCount(0);
  await expect(details.getByLabel('Plats')).toHaveCount(0);
  await details.getByLabel('Namn').fill('Söndag 1');
  await details.getByLabel('Namn').press('Enter');
  await expect(page.getByRole('heading', { name: 'Söndag 1', exact: true })).toBeVisible();
  await expect(page.getByText('Du redigerar en mall')).toHaveCount(0);
  await expect(page.getByRole('list', { name: 'Programpunkter' }).getByRole('listitem')).toHaveText([/Härlig är jorden/]);
  await expect(page.getByRole('button', { name: 'Starta presentation' })).toBeVisible();

  // PRES-A31: Spara som mall, then both templates on the templates page.
  await fromInfo(page, 'Spara som mall…');
  const save = page.getByRole('dialog', { name: 'Spara som mall' });
  await expect(save.getByLabel('Namn')).toHaveValue('Söndag 1');
  await save.getByLabel('Namn').fill('Påsk');
  await save.getByRole('button', { name: 'Spara', exact: true }).click();
  await expect(page.getByRole('status').getByText('Sparad som mall')).toBeVisible();
  // Hantera mallar in Skapa's picker opens the templates page.
  await openPresentations(page);
  await newPresentation(page);
  await page.getByRole('dialog', { name: 'Skapa presentation' }).getByRole('link', { name: 'Hantera mallar' }).click();
  const list = page.getByRole('list', { name: 'Presentationsmallar' });
  await expect(list.getByRole('listitem')).toHaveText([/^Påsk/, /^Söndag/]);

  // The copy has the song; deleting it goes to the templates' own trash.
  await list.getByRole('link', { name: 'Påsk' }).click();
  await expect(page.getByRole('list', { name: 'Programpunkter' }).getByRole('listitem')).toHaveText([/Härlig är jorden/]);
  await fromInfo(page, 'Radera mall');
  await page.getByRole('dialog', { name: 'Radera' }).getByRole('button', { name: 'Radera' }).click();
  await expect(page.getByRole('status').getByText('Påsk flyttad till papperskorgen')).toBeVisible();
  await expect(list.getByRole('listitem')).toHaveText([/^Söndag/]);
  await openAdmin(page, 'Papperskorg');
  await expect(page.getByRole('listitem', { name: 'Påsk' })).toContainText('Presentationsmall · 30 dagar kvar');
});

test("Ny händelse's Hantera mallar opens the event templates, as Skapa presentation's opens the presentations'", async () => {
  host = await launch();
  const page = host.page;
  await setUpHost(host);

  // Beside Ny händelse's Mallar, as Skapa presentation has it (Lars, 2026-12-12); not in Inställningar, where a row
  // would leave it for the page.
  await openPresentations(page);
  await startPage(page).click();
  await page.getByRole('dialog', { name: 'Ny händelse' }).getByRole('link', { name: 'Hantera mallar' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Händelsemallar' })).toBeVisible();
});

test('back from the template picker to Ny händelse takes the picker away, and the page is used again once that closes', async () => {
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await closeAdmin(page);
  await page.goto(new URL('/templates', page.url()).href);
  await page.getByRole('button', { name: 'Skapa', exact: true }).click();
  const create = page.getByRole('dialog', { name: 'Skapa mall' });
  await create.getByLabel('Namn').fill('Söndag');
  await create.getByRole('button', { name: 'Skapa', exact: true }).click();
  await expect(page.getByText('Du redigerar en mall')).toBeVisible();
  await page.getByRole('link', { name: 'Tillbaka till presentationsmallarna' }).click();
  await openPresentations(page);
  await newPresentation(page);

  await page.getByRole('dialog', { name: 'Skapa presentation' }).getByRole('button', { name: 'Tillbaka' }).click();
  await page.getByRole('dialog', { name: 'Ny händelse' }).getByRole('button', { name: 'Stäng' }).click();

  // Left mounted out of sight, the picker kept the page inert: on a phone it would not scroll (Lars, 2026-12-15).
  await expect(page.locator('dialog[open]')).toHaveCount(0);
});
