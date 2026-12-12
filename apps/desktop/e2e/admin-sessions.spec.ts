// A Superadmin's view of everyone's sessions (Lars, 2026-12-12; docs/accounts-and-roles.md): on a user's page, on an
// organisation's and under Organisationer, which are active now, and Logga ut. The server's rules:
// apps/server/test/admin-sessions.test.ts.
import { expect, test } from '@playwright/test';
import { launch, type Desktop } from './apps.ts';
import { createSong, createUser, openAdmin, pair, setUpHost, superMode } from './flows.ts';

let host: Desktop | undefined;
let second: Desktop | undefined;
test.afterEach(async () => {
  await second?.app.close();
  await host?.app.close();
  second = host = undefined;
});

test("a Superadmin sees Bo's paired computer as active on his page, and Logga ut makes it pair again", async () => {
  // Arrange
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await createUser(page, 'Bo', 'bo@kyrkan.se');
  second = await launch({ server: host.base });
  await pair(page, second.page, 'Andra datorn', 'Bo');
  await expect(second.page.getByTestId('status')).toHaveText(/^Synkad$/, { timeout: 5_000 });
  await superMode(page);
  await openAdmin(page, 'Användare');
  await page.getByRole('list', { name: 'Användare' }).getByRole('link', { name: /Bo/ }).click();
  const row = page.getByRole('list', { name: 'Sessioner' }).getByRole('listitem').filter({ hasText: 'Andra datorn' });
  await expect(row).toContainText('Parad enhet');
  await expect(row.getByLabel('Aktiv nu')).toBeVisible();

  // Act
  await row.getByRole('button', { name: 'Logga ut' }).click();
  await page.getByRole('dialog', { name: 'Logga ut' }).getByRole('button', { name: 'Logga ut' }).click();

  // Assert
  // The pairing goes with it, as when Bo signs it out himself: the computer learns it at its next sync (SYNC-A15).
  await expect(row).toHaveCount(0);
  await createSong(second.page, 'Efter utloggningen', [['Verse 1', 'Text']]);
  await expect(second.page.getByTestId('sync-warnings')).toContainText('inte längre ansluten till kyrkans dator', { timeout: 10_000 });
  await second.page.getByTestId('sync-warnings').getByRole('button', { name: 'Anslut igen' }).click();
  await expect(second.page.getByRole('heading', { name: 'Anslut till kyrkans dator' })).toBeVisible();
});

test('Alla organisationer says how many are active now in each organisation', async () => {
  // Arrange
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await superMode(page);

  // Act
  await openAdmin(page, 'Alla organisationer');

  // Assert
  await expect(page.getByRole('list', { name: 'Organisationer' }).getByRole('link', { name: /Lilla Kyrkan/ })).toContainText('1 aktiva nu');
});

test("Alla organisationer lists the Superadmin's own sign-in as Den här enheten, with no Logga ut", async () => {
  // Arrange
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await superMode(page);

  // Act
  await openAdmin(page, 'Alla organisationer');

  // Assert
  const own = page.getByRole('list', { name: 'Sessioner' }).getByRole('listitem').filter({ hasText: 'Den här enheten' });
  await expect(own.getByRole('button', { name: 'Logga ut' })).toHaveCount(0);
});

test("an organisation's page says who is active now", async () => {
  // Arrange
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await superMode(page);
  await openAdmin(page, 'Alla organisationer');

  // Act
  await page.getByRole('list', { name: 'Organisationer' }).getByRole('link', { name: /Lilla Kyrkan/ }).click();

  // Assert
  await expect(page.getByRole('list', { name: 'Aktiva nu (1)' })).toHaveText('Anna');
});
