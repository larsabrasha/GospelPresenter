// Calendar feeds (docs/planning.md, "Calendar feeds"): a member makes a link of their own under Mina inställningar,
// which a calendar app fetches with no session; an Admin turns the church's public link on under Organisationen,
// which holds only the events that are Publik. The names are made up.
import { expect, test, type Page } from '@playwright/test';
import { launch, type Desktop } from './apps.ts';
import { closeAdmin, openAdmin, openPresentations, setUpHost, startPage } from './flows.ts';

let host: Desktop | undefined;
test.afterEach(async () => {
  await host?.app.close();
  host = undefined;
});

/** A picture for whoever checks the look by eye, when GP_SHOTS names a folder. */
async function shot(page: Page, name: string) {
  if (!process.env.GP_SHOTS) return;
  await page.waitForTimeout(500); // the dialogs fade in and the switches slide: the picture after, never in between
  await page.screenshot({ path: `${process.env.GP_SHOTS}/${name}.png`, fullPage: true });
}

/** Ny händelse from Gudstjänst today, Anna (the signed-in member) preaching, and Publik when `shown`. */
async function service(page: Page, shown = false) {
  await openPresentations(page);
  await startPage(page).click();
  await page.getByRole('button', { name: /^Gudstjänst/ }).click();
  await page.getByRole('combobox', { name: 'Predikan' }).fill('Ann');
  await page.getByRole('option', { name: /Anna/ }).click();
  await expect(page.getByRole('link', { name: 'Anna', exact: true })).toBeVisible();
  if (!shown) return;
  await page.getByRole('button', { name: 'Vem som ser händelsen: Intern' }).click();
  await page.getByRole('menuitemradio', { name: /^Publik/ }).click();
  await expect(page.getByRole('button', { name: 'Vem som ser händelsen: Publik' })).toBeVisible();
}

/** Ny händelse with no template, titled `title`: no one in it, and Intern. */
async function plainEvent(page: Page, title: string) {
  await openPresentations(page);
  await startPage(page).click();
  await page.getByRole('button', { name: /^Tom händelse/ }).click();
  await page.getByLabel('Titel').fill(title);
  await page.getByLabel('Titel').blur();
  // Saved once Lista has it.
  await openPresentations(page);
  await expect(page.getByRole('link', { name: new RegExp(`^${title}`) })).toBeVisible();
}

/** The titles of the events of the feed at `url`, fetched as a calendar app fetches it: no session. */
async function feedTitles(url: string): Promise<string[]> {
  const res = await fetch(url);
  expect(res.headers.get('content-type')).toBe('text/calendar; charset=utf-8');
  return [...(await res.text()).matchAll(/^SUMMARY:(.*)$/gm)].map((m) => m[1]!.trim());
}

test('a member makes a calendar link of the events they take part in, and a calendar app fetches only those', async () => {
  // Arrange
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await service(page);
  await plainEvent(page, 'Styrelsemöte');
  await openAdmin(page, 'Mina inställningar');

  // Act
  await page.getByRole('button', { name: 'Skapa kalenderlänk' }).click();
  const create = page.getByRole('dialog', { name: 'Skapa kalenderlänk' });
  await expect(create.getByRole('radio', { name: /^Där jag medverkar/ })).toHaveAttribute('aria-checked', 'true');
  await shot(page, 'calendar-feed-new');
  await create.getByRole('button', { name: 'Skapa', exact: true }).click();
  const created = page.getByRole('dialog', { name: 'Kalenderlänken är skapad' });
  const url = await created.getByRole('textbox', { name: 'Kalenderlänk' }).inputValue();
  await shot(page, 'calendar-feed-created');
  await created.getByRole('button', { name: 'Stäng', exact: true }).click();

  // Assert
  expect(await feedTitles(url)).toEqual(['Gudstjänst']);
  await expect(page.getByRole('list', { name: 'Kalenderlänkar' })).toContainText('Min kalender');
  await expect(page.getByRole('list', { name: 'Kalenderlänkar' })).toContainText('Där jag medverkar');
});

test('an Admin turns the public calendar on, and it holds only the events that are Publik', async () => {
  // Arrange
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await service(page, true);
  await plainEvent(page, 'Styrelsemöte');
  await openAdmin(page, 'Organisationen');

  // Act
  await page.getByRole('switch', { name: 'Publik kalender' }).click();
  await expect(page.getByRole('switch', { name: 'Publik kalender' })).toBeChecked();
  const url = await page.getByRole('textbox', { name: 'Kalenderlänk' }).inputValue();
  await shot(page, 'calendar-public');
  await closeAdmin(page);

  // Assert
  expect([new URL(url).pathname.startsWith('/cal/'), await feedTitles(url)]).toEqual([true, ['Gudstjänst']]);
});

test("an Admin chooses the church's time zone, and the public calendar gives its times from that zone", async () => {
  // Arrange
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await openAdmin(page, 'Organisationen');
  await page.getByRole('switch', { name: 'Publik kalender' }).click();
  const url = await page.getByRole('textbox', { name: 'Kalenderlänk' }).inputValue();

  // Act
  await page.getByRole('combobox', { name: 'Tidszon' }).selectOption('America/Chicago');
  await expect(page.getByRole('combobox', { name: 'Tidszon' })).toHaveValue('America/Chicago');
  await shot(page, 'calendar-time-zone');

  // Assert
  expect(await (await fetch(url)).text()).toContain('\r\nX-WR-TIMEZONE:America/Chicago\r\n');
});
