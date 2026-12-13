// Inloggade enheter under Mina inställningar (D23, docs/sign-in-and-pairing.md): the devices signed in as the person,
// and signing one of them out from another. The names are made up.
import { expect, test } from '@playwright/test';
import { launch, type Desktop } from './apps.ts';
import { createSong, openAccount, pair, setUpHost } from './flows.ts';

let host: Desktop | undefined;
let second: Desktop | undefined;
test.afterEach(async () => {
  await second?.app.close();
  await host?.app.close();
  host = second = undefined;
});

test('a person signs a paired device out from Mina inställningar on the host, and that device has to pair again', async () => {
  // Arrange
  host = await launch();
  await setUpHost(host);
  second = await launch({ server: host.base });
  await pair(host.page, second.page, 'Andra datorn');
  await expect(second.page.getByTestId('me')).toHaveAccessibleName(/Anna/);
  await openAccount(host.page);
  const devices = host.page.getByRole('list', { name: 'Inloggade enheter' });
  const other = devices.getByRole('listitem').filter({ hasText: 'Andra datorn' });
  await expect(devices.getByRole('listitem').first()).toContainText('Den här enheten');
  if (process.env.GP_SHOTS) await devices.screenshot({ path: `${process.env.GP_SHOTS}/sessions.png` }); // for whoever checks the look by eye

  // Act
  // The row itself asks, with no red button on it (Lars, 2026-12-13).
  await expect(other.getByRole('button', { name: 'Logga ut' })).toHaveCount(0);
  await other.getByRole('button').click();
  await host.page.getByRole('dialog', { name: 'Logga ut' }).getByRole('button', { name: 'Logga ut' }).click();

  // Assert
  await expect(other).toHaveCount(0);
  await createSong(second.page, 'Blott en dag', [['Verse 1', 'Blott en dag']]);
  await expect(second.page.getByTestId('sync-warnings')).toContainText('Enheten är inte längre ansluten till kyrkans dator', { timeout: 10_000 });
});
