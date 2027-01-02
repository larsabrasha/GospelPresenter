// What a search on the start page finds in Lista and Tabell (docs/planning.md, "Visa tidigare"; issue 156): what is to
// come first, the nearest first, then under Tidigare what has been, the latest first.
import { expect, test, type Page } from '@playwright/test';
import { launch, type Desktop } from './apps.ts';
import { checkAccessibility } from './flows.ts';
import { churchWith, coming, inWeek, old, PAST, row } from './past-events.ts';

let host: Desktop | undefined;
test.afterEach(async () => {
  await host?.app.close();
  host = undefined;
});

const ahead = (page: Page) => page.getByRole('heading', { name: 'Idag och framåt', exact: true });
const behind = (page: Page) => page.getByRole('heading', { name: 'Tidigare', exact: true });
const search = (page: Page, text: string) => page.getByRole('searchbox', { name: 'Sök' }).fill(text);
/** The titles of the events shown, in their order. */
const titles = async (page: Page) => (await page.locator('[data-event]').allInnerTexts()).map((text) => /(Förra|Kommande) \d+/.exec(text)?.[0]);

for (const view of ['Lista', 'Tabell']) {
  test(`a search in ${view} finds what is to come first, then under Tidigare what has been, the latest first`, async () => {
    // Arrange
    host = await launch();
    const page = await churchWith(host, [...coming(3), ...PAST].map((e) => ({ ...e, fields: { Predikan: 'Anna Ek' } })));
    await page.getByRole('radio', { name: view }).click();

    // Act
    await search(page, 'anna');

    // Assert
    await expect(old(page)).toHaveCount(9);
    expect(await titles(page)).toEqual(['Kommande 0', 'Kommande 1', 'Kommande 2', 'Förra 1', 'Förra 2', 'Förra 4', 'Förra 5', 'Förra 6', 'Förra 7', 'Förra 8', 'Förra 9', 'Förra 10']);
    await expect(ahead(page)).toBeVisible();
    await expect(behind(page)).toBeVisible();

    // Act: what only has been, then what is only to come.
    await search(page, 'förra');

    // Assert: no heading without anything under it.
    await expect(ahead(page)).toHaveCount(0);
    await expect(behind(page)).toBeVisible();
    await search(page, 'kommande');
    await expect(behind(page)).toHaveCount(0);
    await expect(ahead(page)).toBeVisible();

    // Act: emptied.
    await search(page, '');

    // Assert
    await expect(ahead(page)).toHaveCount(0);
    await expect(old(page)).toHaveCount(0);
    await expect(row(page, 'Kommande 0')).toBeVisible();
  });
}

test('an event over several days that is still going on is found as one to come', async () => {
  // Arrange: from last week until after today.
  host = await launch();
  const page = await churchWith(host, [{ id: 'l', title: 'Förra 1', date: inWeek(-1, 0), endDate: inWeek(1, 0) }]);

  // Act
  await search(page, 'förra');

  // Assert
  await expect(ahead(page)).toBeVisible();
  await expect(behind(page)).toHaveCount(0);
});

test('with Datum on a search looks in the month only, in its order, without the headings', async () => {
  // Arrange: two events of last month.
  const month = new Date(new Date().getFullYear(), new Date().getMonth() - 1, 1);
  const day = (n: number) => new Date(month.getFullYear(), month.getMonth(), n).toLocaleDateString('sv-SE');
  host = await launch();
  const page = await churchWith(host, [...coming(1), { id: 'a', title: 'Förra 1', date: day(5) }, { id: 'b', title: 'Förra 2', date: day(12) }]);
  await page.getByRole('button', { name: 'Datum', exact: true }).click();
  await page.getByRole('dialog', { name: 'Datum' }).getByRole('button', { name: 'Föregående månad' }).click();
  await page.getByRole('dialog', { name: 'Datum' }).getByRole('button', { name: /^Hela / }).click();

  // Act
  await search(page, 'förra');

  // Assert
  await expect.poll(() => titles(page)).toEqual(['Förra 1', 'Förra 2']);
  await expect(behind(page)).toHaveCount(0);
});

test('↓ runs from what is to come on through what has been, and axe finds nothing new', async () => {
  // Arrange
  host = await launch();
  const page = await churchWith(host, [...coming(1), ...PAST]);
  await search(page, 'a');
  await expect(old(page)).toHaveCount(9);
  await row(page, 'Kommande 0').focus();

  // Act
  await page.keyboard.press('ArrowDown');

  // Assert
  await expect(row(page, 'Förra 1')).toBeFocused();
  await checkAccessibility(page, 'start page, search');
});
