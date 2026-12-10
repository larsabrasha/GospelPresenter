// Historik of a presentation (docs/planning.md, "History"; Lars, 2026-12-10): the server keeps a presentation as it was
// before a change to its running order; its history, from the info sheet, names what changed, and a version is
// restored, which keeps the presentation as it was before that too.
import { expect, test, type Page } from '@playwright/test';
import { launch, type Desktop } from './apps.ts';
import { createPresentation, fromInfo, setUpHost } from './flows.ts';

let host: Desktop | undefined;
test.afterEach(async () => {
  await host?.app.close();
  host = undefined;
});

test('a changed running order is kept in the history, with what changed, and restored', async () => {
  // Arrange
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await createPresentation(page, 'Söndag');
  await fromInfo(page, 'Historik');
  await expect(page.getByText('Ingen historik än.', { exact: false })).toBeVisible();
  await page.goBack();
  await page.getByRole('button', { name: 'Lägg till', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Programpunkt' }).click();
  const named = page.getByRole('dialog', { name: 'Ny programpunkt' });
  await named.getByLabel('Till exempel Kollekt eller Bön').fill('Välkommen');
  await named.getByRole('button', { name: 'Lägg till' }).click();
  const rows = page.getByRole('list', { name: 'Programpunkter' }).getByRole('listitem');
  await expect(rows).toHaveText([/Välkommen/]);

  // Act: the history, once the server has kept the version and it has come back with the sync.
  await fromInfo(page, 'Historik');
  const versions = page.getByTestId('presentation-version');
  await expect(versions).toHaveCount(1);
  const current = page.getByTestId('presentation-version-current');

  // Assert: the presentation as it is now heads the list, with the change that made it; the version before it is restorable.
  await expect(current).toContainText('Nuvarande version');
  await expect(current).toContainText('Lagt till: Välkommen');
  await expect(current.getByRole('button', { name: 'Återställ' })).toHaveCount(0);
  await versions.getByRole('button', { name: 'Återställ' }).click();
  await page.getByRole('dialog', { name: 'Återställ version' }).getByRole('button', { name: 'Återställ' }).click();

  await expect(page.getByRole('heading', { name: 'Söndag', exact: true })).toBeVisible();
  await expect(rows).toHaveCount(0);
  await fromInfo(page, 'Historik');
  await expect(versions).toHaveCount(2);
  await expect(current).toContainText('Tagit bort: Välkommen');
  await shots(page);
});

/** Pictures of the history, light and dark, wide and a phone's 390 px, for whoever checks the look by eye, when GP_SHOTS names a folder. */
async function shots(page: Page) {
  const dir = process.env.GP_SHOTS;
  if (!dir) return;
  for (const [scheme, width] of [['light', 1280], ['dark', 390]] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.setViewportSize({ width, height: 800 });
    await page.screenshot({ path: `${dir}/presentation-history-${scheme}-${width}.png` });
  }
}
