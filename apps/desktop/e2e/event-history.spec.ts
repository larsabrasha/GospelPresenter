// Historik of an event (docs/planning.md, "History"; Lars, 2026-12-10): the server keeps an event as it was before a
// change; its history names who changed what, and a version is restored, which keeps the event as it was before that too.
import { expect, test, type Page } from '@playwright/test';
import { launch, type Desktop } from './apps.ts';
import { newEventFrom, openPresentations, setUpHost, startPage } from './flows.ts';

let host: Desktop | undefined;
test.afterEach(async () => {
  await host?.app.close();
  host = undefined;
});

test('a changed event is kept in its history, with what changed, and restored', async () => {
  // Arrange
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await openPresentations(page);
  await startPage(page).click();
  await newEventFrom(page, /^Tom händelse/, 'Gudstjänst');
  await page.getByRole('link', { name: 'Historik' }).click();
  await expect(page.getByText('Ingen historik än.', { exact: false })).toBeVisible();
  await page.goBack();
  await page.getByLabel('Titel').fill('Högmässa');
  await page.getByLabel('Titel').blur();
  await page.getByRole('link', { name: 'Historik' }).click();

  // Act: the history, once the server has kept the version and it has come back with the sync.
  const versions = page.getByTestId('event-version');
  await expect(versions).toHaveCount(1);
  const current = page.getByTestId('event-version-current');

  // Assert: the event as it is now heads the list, with the change that made it; the version kept before it is restorable.
  await expect(current).toContainText('Nuvarande version');
  await expect(current).toContainText('Titel: Gudstjänst → Högmässa');
  await expect(page.getByRole('heading', { name: 'Idag' })).toBeVisible();
  await expect(current.getByRole('button', { name: 'Återställ' })).toHaveCount(0);
  await versions.getByRole('button', { name: 'Återställ' }).click();
  await page.getByRole('dialog', { name: 'Återställ version' }).getByRole('button', { name: 'Återställ' }).click();

  await expect(page.getByLabel('Titel')).toHaveValue('Gudstjänst');
  await page.getByRole('link', { name: 'Historik' }).click();
  await expect(versions).toHaveCount(2);
  await expect(current).toContainText('Titel: Högmässa → Gudstjänst');
  await shots(page);
});

/** Pictures of the history, light and dark, wide and a phone's 390 px, for whoever checks the look by eye, when GP_SHOTS names a folder. */
async function shots(page: Page) {
  const dir = process.env.GP_SHOTS;
  if (!dir) return;
  for (const [scheme, width] of [['light', 1280], ['dark', 390]] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.setViewportSize({ width, height: 800 });
    await page.screenshot({ path: `${dir}/event-history-${scheme}-${width}.png` });
  }
}
