// Programme points and comments in the running order (spec 03 2f, PRES-A38, A39): + is a menu with Programpunkt under
// the kinds, an item's Lägg till efter › Programpunkt puts a point right after it, the arrows land on a point and
// nothing shows it, the clicker stepping over it (Lars, 2026-11-29), and a
// comment never reaches a screen.
import { expect, test } from '@playwright/test';
import { launch, type Desktop } from './apps.ts';
import { addSongs, createPresentation, createSong, pickItem, setUpHost } from './flows.ts';

let host: Desktop | undefined;
test.afterEach(async () => {
  await host?.app.close();
  host = undefined;
});

test("a programme point from + and one from an item's Lägg till efter stand in the running order, and presenting lands on one without showing it (PRES-A38)", async () => {
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await createSong(page, 'Sång A', [['Verse 1', 'A ett']]);
  await createSong(page, 'Sång B', [['Verse 1', 'B ett']]);
  await createPresentation(page, 'Söndag');
  await addSongs(page, ['Sång A', 'Sång B']);
  const rows = page.getByRole('list', { name: 'Programpunkter' }).getByRole('listitem');

  await page.getByRole('button', { name: 'Lägg till', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Programpunkt' }).click();
  const named = page.getByRole('dialog', { name: 'Ny programpunkt' });
  await named.getByLabel('Till exempel Kollekt eller Bön').fill('Kollekt');
  await named.getByRole('button', { name: 'Lägg till' }).click();
  await rows.nth(0).click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Lägg till efter…' }).click();
  await page.getByRole('menu', { name: 'Lägg till efter…' }).getByRole('menuitem', { name: 'Programpunkt' }).click();
  await named.getByLabel('Till exempel Kollekt eller Bön').fill('Predikan');
  await named.getByRole('button', { name: 'Lägg till' }).click();

  await expect(rows).toHaveText([/Sång A/, /Predikan/, /Sång B/, /Kollekt/]);
  // The last one added is the one selected.
  await expect(page.getByRole('list', { name: 'Programpunkter' }).getByRole('button', { name: 'Predikan', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('live-slides').getByRole('region', { name: 'Predikan' })).toBeVisible();

  await page.getByRole('button', { name: 'Starta presentation' }).click();
  const [output] = await Promise.all([host.app.waitForEvent('window'), page.getByRole('checkbox', { name: 'Annan skärm' }).check()]);
  await output.getByTestId('output').waitFor();
  await pickItem(page, 'Sång A');
  await page.getByRole('button', { name: 'Sång A 1' }).click();
  await expect(output.getByTestId('slide-text')).toHaveText('A ett');
  // → lands on Predikan, its row selected and its name over the slide list: the output stays as it is, and ↵ there
  // shows nothing.
  await page.keyboard.press('ArrowRight');
  await expect(page.getByTestId('live-slides').getByRole('heading', { name: 'Predikan' })).toBeVisible();
  if (process.env.GP_SHOTS) await page.screenshot({ path: `${process.env.GP_SHOTS}/stop-landed.png` });
  await expect(rows.nth(1).locator('[aria-pressed="true"]')).toHaveCount(1);
  await page.keyboard.press('Enter');
  await expect(output.getByTestId('slide-text')).toHaveText('A ett');
  // → goes on to Sång B's first slide, ↵ shows it; the clicker's PageDown steps over a point, from A to B.
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  await expect(output.getByTestId('slide-text')).toHaveText('B ett');
  await pickItem(page, 'Sång A');
  await page.getByRole('button', { name: 'Sång A 1' }).click();
  await expect(output.getByTestId('slide-text')).toHaveText('A ett');
  await page.keyboard.press('PageDown');
  await expect(output.getByTestId('slide-text')).toHaveText('B ett');
});

test('on a phone a new programme point is typed at once, its field in view over the keyboard', async () => {
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await createPresentation(page, 'Söndag');
  await page.setViewportSize({ width: 375, height: 667 });
  const live = page.getByTestId('phone-live');

  await live.getByRole('button', { name: 'Lägg till', exact: true }).click();
  await page.getByRole('dialog', { name: 'Lägg till' }).getByRole('button', { name: 'Programpunkt', exact: true }).click();

  const named = page.getByRole('dialog', { name: 'Ny programpunkt' });
  const field = named.getByLabel('Till exempel Kollekt eller Bön');
  await expect(field).toBeFocused();
  // The keyboard makes the phone app's page lower (docs/phone-app.md).
  await page.setViewportSize({ width: 375, height: 407 });
  await page.keyboard.type('Kollekt');
  await expect(field).toHaveValue('Kollekt');
  await expect(field).toBeInViewport({ ratio: 1 });
  await expect(named.getByRole('button', { name: 'Lägg till' })).toBeInViewport({ ratio: 1 });
  await page.keyboard.press('Enter');
  await expect(live.getByTestId('live-order').getByRole('region', { name: 'Kollekt' })).toBeVisible();
});

test("an item's comment shows under its name and not on the output (PRES-A39)", async () => {
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await createSong(page, 'Sång A', [['Verse 1', 'A ett']]);
  await createPresentation(page, 'Söndag');
  await addSongs(page, ['Sång A']);

  await page.getByRole('list', { name: 'Programpunkter' }).getByRole('listitem').first().click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Kommentar' }).click();
  const noting = page.getByRole('dialog', { name: 'Kommentar' });
  await noting.getByLabel('Kommentar').fill('Solosång, men texten ska visas ändå');
  await noting.getByRole('button', { name: 'Spara' }).click();
  await expect(page.getByRole('region', { name: 'Sång A' }).getByTestId('item-note')).toHaveText('Solosång, men texten ska visas ändå');

  await page.getByRole('button', { name: 'Starta presentation' }).click();
  const [output] = await Promise.all([host.app.waitForEvent('window'), page.getByRole('checkbox', { name: 'Annan skärm' }).check()]);
  await page.getByRole('button', { name: 'Sång A 1' }).click();
  await expect(output.getByTestId('slide-text')).toHaveText('A ett');
  await expect(output.getByText('Solosång')).toHaveCount(0);
});
