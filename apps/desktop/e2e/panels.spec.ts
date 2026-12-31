// A presentation's columns and its info sheet (docs/layout-2-0.md, "The info sheet"; Lars, 2026-11-29): the running
// order and the live column always out, with no buttons to fold them; the bar's name opens one sheet with the rest.
import { expect, test } from '@playwright/test';
import { launch, type Desktop } from './apps.ts';
import { addSongs, closeInfo, createPresentation, createSong, openInfo, setUpHost } from './flows.ts';

let host: Desktop | undefined;

test.afterEach(async () => {
  await host?.app.close();
  host = undefined;
});

test('the running order and the live column are out while presenting, even where a device had folded them before', async () => {
  // Arrange: the choice an older app kept, both columns folded.
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await createSong(page, 'Sång A', [['Verse 1', 'A ett']]);
  await createPresentation(page, 'Söndag');
  await addSongs(page, ['Sång A']);
  await page.evaluate(() => localStorage.setItem('gp.sidePanels', JSON.stringify({ left: false, right: false })));
  await page.reload();

  // Act
  await page.getByRole('button', { name: 'Starta presentation' }).click();

  // Assert
  await expect(page.getByRole('list', { name: 'Programpunkter' })).toBeVisible();
  await expect(page.getByTestId('live-panel')).toBeVisible();
  await expect(page.getByTestId('offline-status')).toHaveCount(0);
});

test('the bar’s name opens the info sheet; Fjärrstyrning and Anslut tillfällig utgång are in it only while presenting', async () => {
  // Arrange
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await createSong(page, 'Sång A', [['Verse 1', 'A ett']]);
  await createPresentation(page, 'Söndag');
  await addSongs(page, ['Sång A']);

  // Act and assert: before, what the menu had and to the trash.
  let info = await openInfo(page);
  await expect(info.getByRole('button', { name: 'Noter och länkar', exact: true })).toBeVisible();
  await expect(info.getByRole('button', { name: 'Radera presentation', exact: true })).toBeVisible();
  await expect(info.getByLabel('Tillåt fjärrstyrning')).toHaveCount(0);
  await expect(info.getByRole('button', { name: 'Anslut tillfällig utgång', exact: true })).toHaveCount(0);
  await closeInfo(page);

  // While presenting: Fjärrstyrning and Anslut tillfällig utgång, and no trash.
  await page.getByRole('button', { name: 'Starta presentation' }).click();
  info = await openInfo(page);
  await expect(info.getByLabel('Tillåt fjärrstyrning')).toBeVisible();
  await expect(info.getByRole('button', { name: 'Radera presentation', exact: true })).toHaveCount(0);
  await info.getByRole('button', { name: 'Anslut tillfällig utgång', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Anslut tillfällig utgång' })).toBeVisible();
});

test('the live column shows Släck under the picture and no arrows beside it', async () => {
  // Arrange
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await createSong(page, 'Sång A', [['Verse 1', 'A ett'], ['Verse 2', 'A två']]);
  await createPresentation(page, 'Söndag');
  await addSongs(page, ['Sång A']);

  // Act
  await page.getByRole('button', { name: 'Starta presentation' }).click();

  // Assert: a part is shown by a click on it or by the keys, as on a phone (Lars, 2026-11-08).
  const live = page.getByTestId('live-panel');
  await expect(live.getByRole('button', { name: 'Släck' })).toBeVisible();
  await expect(live.getByRole('button', { name: 'Nästa bild' })).toHaveCount(0);
  await expect(live.getByRole('button', { name: 'Föregående bild' })).toHaveCount(0);
});

test('the picture says Välj något att visa while blanked, also after another item is chosen, until a slide is shown', async () => {
  // Arrange: presenting, a slide shown, then Släck.
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await createSong(page, 'Sång A', [['Verse 1', 'A ett']]);
  await createSong(page, 'Sång B', [['Verse 1', 'B ett']]);
  await createPresentation(page, 'Söndag');
  await addSongs(page, ['Sång A', 'Sång B']);
  await page.getByRole('button', { name: 'Starta presentation' }).click();
  // Start leaves it blacked out, as Släck does (LIVE-R5).
  const live = page.getByTestId('live-panel');
  const blackedOut = live.getByRole('status').filter({ hasText: 'Släckt' });
  await expect(blackedOut).toBeVisible();
  await expect(live.getByText('Välj något att visa', { exact: true })).toBeVisible();
  await expect(live.getByRole('button', { name: 'Släck' })).toBeDisabled();
  await page.getByRole('button', { name: 'Sång B 1' }).click();
  await expect(blackedOut).toHaveCount(0);
  await live.getByRole('button', { name: 'Släck' }).click();

  // Act: the next item chosen in the running order.
  await page.getByRole('list', { name: 'Programpunkter' }).getByRole('button', { name: 'Sång A', exact: true }).click();

  // Assert: still said, and gone once a slide shows.
  await expect(live.getByText('Välj något att visa', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Sång A 1' }).click();
  await expect(blackedOut).toHaveCount(0);
});
