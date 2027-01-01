// Subscribed calendars (docs/calendars.md, "Subscriptions"): an Admin subscribes to another calendar under Kalendrar,
// the host's server fetches it at once, and its events show in the start page's Lista beside the church's own, opening
// nothing; Kalendrar leaves it out. The calendar is served here, as the server fetches it in a test build.
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { expect, test, type Page } from '@playwright/test';
import { launch, type Desktop } from './apps.ts';
import { closeAdmin, openAdmin, openPresentations, openStartSearch, setUpHost, startPage, newEventFrom } from './flows.ts';

let host: Desktop | undefined;
let files: Server | undefined;
test.afterEach(async () => {
  await host?.app.close();
  host = undefined;
  await new Promise<void>((resolve) => (files ? files.close(() => resolve()) : resolve()));
  files = undefined;
});

/** A picture for whoever checks the look by eye, when GP_SHOTS names a folder. */
async function shot(page: Page, name: string) {
  if (!process.env.GP_SHOTS) return;
  await page.waitForTimeout(400); // a dialog fades in for 300 ms: the picture once it stands still
  await page.screenshot({ path: `${process.env.GP_SHOTS}/${name}.png`, fullPage: true });
}

/** `YYYY-MM-DD` `days` from today, on this computer's clock, as the app's today. */
function inDays(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** A calendar file served on this machine: one whole-day event `title` on `date`. Its address. */
async function serveCalendar(title: string, date: string): Promise<string> {
  const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'X-WR-CALNAME:Helgdagar', 'BEGIN:VEVENT', 'UID:day-1', `DTSTART;VALUE=DATE:${date.replaceAll('-', '')}`, `SUMMARY:${title}`, 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
  files = createServer((_req, res) => void res.writeHead(200, { 'content-type': 'text/calendar' }).end(ics));
  await new Promise<void>((resolve) => files!.listen(0, '127.0.0.1', resolve));
  return `http://127.0.0.1:${(files.address() as AddressInfo).port}/helgdagar.ics`;
}

test('an Admin subscribes to a calendar, and its event shows in Lista beside the church own, opening nothing', async () => {
  // Arrange
  const url = await serveCalendar('Testhelgdag', inDays(2));
  host = await launch({ env: { GP_TEST_LOOPBACK: '1' } });
  const page = host.page;
  await setUpHost(host);
  await openPresentations(page);
  await startPage(page).click();
  await newEventFrom(page, /^Tom händelse/, 'Gudstjänst');
  await openAdmin(page, 'Kalendrar');

  // Act
  await page.getByRole('button', { name: 'Prenumerera på kalender' }).click();
  const dialog = page.getByRole('dialog', { name: 'Prenumerera på kalender' });
  await dialog.getByLabel('Namn').fill('Helgdagar');
  await dialog.getByLabel('Adress').fill(url);
  await shot(page, 'subscription-new');
  await dialog.getByRole('button', { name: 'Prenumerera', exact: true }).click();

  // Assert: the server fetched it at once; Lista has its event, a row that is no link; Kalendrar leaves it out.
  await expect(page.getByRole('list', { name: 'Prenumerationer' }).getByRole('listitem').first()).toContainText(/Helgdagar.*Hämtad .* · 1 händelse/);
  await shot(page, 'subscriptions');
  await closeAdmin(page);
  await openPresentations(page);
  const row = page.getByRole('listitem').filter({ hasText: 'Testhelgdag' });
  await expect(row).toContainText('Helgdagar');
  await expect(page.getByRole('link', { name: /^Testhelgdag/ })).toHaveCount(0);
  await expect(page.getByRole('link', { name: /^Gudstjänst/ })).toBeVisible();
  await shot(page, 'subscription-start-page');
  await openStartSearch(page);
  await page.getByRole('button', { name: /^Kalendrar:/ }).click();
  await page.getByRole('dialog', { name: 'Kalendrar' }).getByRole('checkbox', { name: 'Helgdagar' }).uncheck();
  await expect(row).toHaveCount(0);
});

test('a subscription whose address gives no calendar says so, and an Admin removes it', async () => {
  // Arrange
  files = createServer((_req, res) => void res.writeHead(200, { 'content-type': 'text/html' }).end('<html>Inte en kalender</html>'));
  await new Promise<void>((resolve) => files!.listen(0, '127.0.0.1', resolve));
  host = await launch({ env: { GP_TEST_LOOPBACK: '1' } });
  const page = host.page;
  await setUpHost(host);
  await openAdmin(page, 'Kalendrar');
  await page.getByRole('button', { name: 'Prenumerera på kalender' }).click();
  const dialog = page.getByRole('dialog', { name: 'Prenumerera på kalender' });
  await dialog.getByLabel('Namn').fill('Skollov');
  await dialog.getByLabel('Adress').fill(`http://127.0.0.1:${(files.address() as AddressInfo).port}/lov`);
  await dialog.getByRole('button', { name: 'Prenumerera', exact: true }).click();
  const list = page.getByRole('list', { name: 'Prenumerationer' });
  await expect(list.getByRole('listitem').first()).toContainText('Adressen ger ingen kalender.');

  // Act
  await list.getByRole('button', { name: /Skollov/ }).click();
  await page.getByRole('menuitem', { name: 'Ta bort' }).click();
  await page.getByRole('dialog', { name: 'Ta bort Skollov?' }).getByRole('button', { name: 'Ta bort' }).click();

  // Assert: only the row that adds one is left.
  await expect(list.getByRole('listitem')).toHaveText(['Prenumerera på kalender']);
});
