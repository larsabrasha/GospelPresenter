// Uthyrning (docs/planning.md, "Rentals"): an experiment a Superadmin turns on for one church; then an Admin makes an
// event a rental, its renter shows in Lista and Uthyrningar finds it, and a user sees it as text, not to change.
import { expect, test, type Page } from '@playwright/test';
import { launch, type Desktop } from './apps.ts';
import { closeAdmin, createUser, openAdmin, openPresentations, pair, setUpHost, startPage, superMode } from './flows.ts';

let host: Desktop | undefined;
let second: Desktop | undefined;
test.afterEach(async () => {
  await second?.app.close();
  await host?.app.close();
  second = undefined;
  host = undefined;
});

/** A picture for whoever checks the look by eye, when GP_SHOTS names a folder. */
async function shot(page: Page, name: string) {
  if (process.env.GP_SHOTS) await page.screenshot({ path: `${process.env.GP_SHOTS}/${name}.png`, fullPage: true });
}

/** Uthyrning turned on under Organisationen, in superadminläge, and Bröllopsfest today made a rental of the Bergs'. */
async function rentedParty(page: Page) {
  await superMode(page);
  await openAdmin(page, 'Organisationen');
  await page.getByRole('switch', { name: 'Uthyrning' }).click();
  await expect(page.getByRole('switch', { name: 'Uthyrning' })).toBeChecked();
  await closeAdmin(page);
  await openPresentations(page);
  await startPage(page).click();
  await page.getByRole('button', { name: /^Tom händelse/ }).click();
  await page.getByLabel('Titel').fill('Bröllopsfest');
  await page.getByLabel('Titel').blur();
  await page.getByRole('switch', { name: 'Lokalen hyrs ut' }).click();
  await page.getByLabel('Hyresgäst').fill('Familjen Berg');
  await page.getByLabel('Hyresgäst').blur();
  await page.getByLabel('Kontakt').fill('070-123 45 67');
  await page.getByLabel('Kontakt').blur();
  await expect(page.getByTitle('Uthyrning')).toContainText('Familjen Berg');
}

test('a Superadmin turns Uthyrning on; an Admin makes an event a rental, Lista names the renter, and Uthyrningar finds only it', async () => {
  // Arrange
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await rentedParty(page);
  await shot(page, 'rental-event');
  await openPresentations(page);
  await startPage(page).click();
  await page.getByRole('button', { name: /^Tom händelse/ }).click();
  await page.getByLabel('Titel').fill('Gudstjänst');
  await page.getByLabel('Titel').blur();
  await openPresentations(page);

  // Act
  await page.getByRole('button', { name: 'Uthyrningar' }).click();

  // Assert
  await expect(page.getByRole('link', { name: /^Bröllopsfest/ })).toContainText('Familjen Berg');
  await expect(page.getByRole('link', { name: /^Gudstjänst/ })).toHaveCount(0);
  await shot(page, 'rental-list');
});

test('a user sees a rental as text, without its fields or Ta bort', async () => {
  // Arrange
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await rentedParty(page);
  await createUser(page, 'Bo', 'bo@kyrkan.se');
  second = await launch({ server: host.base });
  await pair(page, second.page, 'Andra datorn', 'Bo');
  await expect(second.page.getByTestId('status')).toHaveText(/^Synkad$/, { timeout: 5_000 });

  // Act
  await openPresentations(second.page);
  await second.page.getByRole('link', { name: /^Bröllopsfest/ }).click();

  // Assert
  await expect(second.page.getByText('En uthyrning ändras bara av en Admin.')).toBeVisible();
  await expect(second.page.getByText('Familjen Berg').first()).toBeVisible();
  await expect(second.page.getByLabel('Titel')).toHaveCount(0);
  await expect(second.page.getByRole('button', { name: 'Ta bort händelsen' })).toHaveCount(0);
  await shot(second.page, 'rental-locked');
});
