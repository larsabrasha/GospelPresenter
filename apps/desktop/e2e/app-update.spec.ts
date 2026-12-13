// A newer desktop app in the bar (spec 06 DESK-R13, DESK-A1, DESK-A2; apps/web/src/AppUpdateButton.tsx). The
// updater itself is stood in for (`GP_TEST_UPDATE`, apps/desktop/src/updates.ts): it reads GitHub only when packaged.
import { expect, test } from '@playwright/test';
import { launch, type Desktop } from './apps.ts';
import { addSongs, createPresentation, createSong, createUser, endPresentation, openPresentations, pair, setUpHost } from './flows.ts';

let host: Desktop | undefined;
let second: Desktop | undefined;
test.afterEach(async () => {
  await second?.app.close();
  await host?.app.close();
  host = undefined;
  second = undefined;
});

test('a downloaded version is offered in the bar, hidden while presenting, and the click restarts into it', async () => {
  host = await launch({ env: { GP_TEST_UPDATE: 'ready:9.9.9' } });
  await setUpHost(host);
  const page = host.page;
  const restart = page.getByRole('button', { name: 'Starta om för att uppdatera' });
  await expect(restart).toBeVisible();
  await createSong(page, 'Härlig är jorden', [['Verse 1', 'Härlig är jorden']]);
  await createPresentation(page, 'Söndag');
  await addSongs(page, ['Härlig är jorden']);
  await page.getByRole('button', { name: 'Starta presentation' }).click();
  await expect(page.getByTestId('presentation-bar')).toBeVisible();

  await openPresentations(page);
  await expect(page.getByTestId('church-name')).toBeVisible();
  await expect(restart).toHaveCount(0);

  await page.getByRole('link', { name: /Söndag/ }).first().click();
  await endPresentation(page);
  await openPresentations(page);
  await restart.click();
  await expect.poll(() => host!.events.some((e) => e.event === 'update-install' && e.version === '9.9.9')).toBe(true);
});

test('the host offers no restart while another computer presents through it, and refuses one asked for', async () => {
  host = await launch({ env: { GP_TEST_UPDATE: 'ready:9.9.9' } });
  await setUpHost(host);
  await createUser(host.page, 'Bo', 'bo@kyrkan.se');
  second = await launch({ server: host.base });
  await pair(host.page, second.page, 'Andra datorn', 'Bo');
  await expect(second.page.getByTestId('status')).toHaveText(/^Synkad$/, { timeout: 5_000 });
  await createSong(second.page, 'Härlig är jorden', [['Verse 1', 'Härlig är jorden']]);
  await createPresentation(second.page, 'Söndag');
  await addSongs(second.page, ['Härlig är jorden']);
  const restart = host.page.getByRole('button', { name: 'Starta om för att uppdatera' });
  await openPresentations(host.page);
  await expect(restart).toBeVisible();

  await second.page.getByRole('button', { name: 'Starta presentation' }).click();
  await expect(second.page.getByTestId('presentation-bar')).toBeVisible();
  await expect(restart).toHaveCount(0);
  // The main process asks the server itself, whatever the page shows.
  expect(await host.page.evaluate(() => (window as unknown as { gpDesktop: { installUpdate(): Promise<boolean> } }).gpDesktop.installUpdate())).toBe(false);

  await endPresentation(second.page);
  await expect(restart).toBeVisible();
  expect(host.events.some((e) => e.event === 'update-install')).toBe(false);
});

test("a version this installation cannot install itself links to its release", async () => {
  host = await launch({ env: { GP_TEST_UPDATE: 'available:9.9.9' } });
  await setUpHost(host);

  const link = host.page.getByRole('link', { name: 'Ny version' });

  await expect(link).toHaveAttribute('href', 'https://github.com/larsabrasha/GospelPresenter/releases/tag/v9.9.9');
});
