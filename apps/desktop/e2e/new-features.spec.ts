// Nya funktioner, the Superadmin's page (docs/new-features.md, "Choices"), with made-up features in the built server and
// the built app: turned on for an organisation, planned, changed and taken away, and what an open app then keeps. The
// server's rules: apps/server/test/new-feature-routes.test.ts.
import type { ChildProcess } from 'node:child_process';
import { expect, test, type Page } from '@playwright/test';
import type { NewFeatureList } from '@gp/core';
import { passkeyBrowser, type PasskeyBrowser } from './apps.ts';
import { addSongs, checkAccessibility, closeAdmin, createPresentation, createSong, endPresentation, openAdmin, superMode } from './flows.ts';
import { serveWithFeatures, setUpAdmin } from './served.ts';

const FEATURES: NewFeatureList = {
  singingFish: { title: { sv: 'Sjungande fisk', en: 'Singing fish' }, issue: 901, added: '2027-01-02' },
  paperMoon: { title: { sv: 'Pappersmåne', en: 'Paper moon' }, issue: 902, added: '2027-01-03' },
};

let server: ChildProcess | undefined;
let browser: PasskeyBrowser | undefined;
test.afterEach(async () => {
  await browser?.close();
  server?.kill();
  server = browser = undefined;
});

/** The first Admin in superadminläge, at Nya funktioner, in a window that is then `width` wide. */
async function atNewFeatures(width: number, setting?: 'on'): Promise<Page> {
  const started = await serveWithFeatures(FEATURES, setting);
  server = started.server;
  browser = await passkeyBrowser();
  const page = await setUpAdmin(browser, started.url);
  await superMode(page);
  await openAdmin(page, 'Nya funktioner');
  await page.setViewportSize({ width, height: 844 });
  return page;
}

const list = (page: Page) => page.getByRole('list', { name: 'Nya funktioner' });
const more = (page: Page, name: string) => page.getByRole('button', { name: `Fler val för ${name}` });
/** The row of whom a choice is for, found by its ⋯: a user's has the names of their organisations too. */
const choice = (page: Page, name: string) => page.getByTestId('new-feature-choice').filter({ has: more(page, name) });
const menu = async (page: Page, name: string, item: string) => {
  await more(page, name).click();
  await page.getByRole('menuitem', { name: item }).click();
};
/** The new features the app keeps with the sign-in, which is what it shows at its next start. */
const kept = (page: Page) => page.evaluate(() => (JSON.parse(localStorage.getItem('gp.session')!) as { me: { newFeatures?: string[] } }).me.newFeatures);
/** As when the network comes back: the app asks at once, rather than within ten minutes. */
const askNow = (page: Page) => page.evaluate(() => void dispatchEvent(new Event('online')));

async function turnOnPlanAndTakeAway(width: number) {
  const page = await atNewFeatures(width);
  await expect(list(page).getByRole('link', { name: /Sjungande fisk/ })).toContainText('Av');

  await test.step('on for an organisation, at once', async () => {
    await list(page).getByRole('link', { name: /Sjungande fisk/ }).click();
    await page.getByRole('button', { name: 'Lägg till organisation' }).click();
    await page.getByRole('dialog', { name: 'Lägg till organisation' }).getByRole('button', { name: 'Lilla Kyrkan' }).click();
    await page.getByRole('dialog', { name: 'Lilla Kyrkan' }).getByRole('button', { name: 'Slå på' }).click();

    await expect(choice(page, 'Lilla Kyrkan')).toContainText('På');
    await expect(page.getByText('Slog på för Lilla Kyrkan')).toBeVisible();
    await askNow(page);
    await expect.poll(() => kept(page)).toEqual(['singingFish']);
  });

  await test.step('planned for a user', async () => {
    await page.getByRole('button', { name: 'Lägg till användare' }).click();
    await page.getByRole('dialog', { name: 'Lägg till användare' }).getByRole('button', { name: /^Anna/ }).click();
    const sheet = page.getByRole('dialog', { name: 'Anna' });
    await sheet.getByRole('radio', { name: 'Vid en viss tid' }).click();
    await sheet.getByLabel('Datum').fill('2031-01-11');
    await sheet.getByLabel('Tid', { exact: true }).fill('09:00');
    await checkAccessibility(page, 'when a new feature starts', 'dialog:not([data-page-dialog])');
    await sheet.getByRole('button', { name: 'Planera' }).click();

    await expect(choice(page, 'Anna')).toContainText(/Slås på 11\sjan\.\s2031\s09:00/);
    await checkAccessibility(page, 'a new feature’s users', 'section[aria-label="Användare"]');
  });

  await test.step('the start changed', async () => {
    await menu(page, 'Anna', 'Ändra starttid');
    const sheet = page.getByRole('dialog', { name: 'Anna' });
    await sheet.getByLabel('Tid', { exact: true }).fill('10:30');
    await sheet.getByRole('button', { name: 'Spara' }).click();

    await expect(choice(page, 'Anna')).toContainText(/Slås på 11\sjan\.\s2031\s10:30/);
  });

  await test.step('the organisation taken away', async () => {
    await menu(page, 'Lilla Kyrkan', 'Ta bort');

    await expect(choice(page, 'Lilla Kyrkan')).toHaveCount(0);
    await askNow(page);
    await expect.poll(() => kept(page)).toEqual([]);
  });

  await test.step('every choice taken away', async () => {
    await page.getByRole('button', { name: 'Ta bort alla val' }).click();
    await page.getByRole('dialog', { name: 'Ta bort' }).getByRole('button', { name: 'Ta bort' }).click();

    await expect(choice(page, 'Anna')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Ta bort alla val' })).toHaveCount(0);
  });
}

test('a Superadmin turns a new feature on for an organisation, plans it for a user and takes it all away', () => turnOnPlanAndTakeAway(1280));
test('the same on a phone: a new feature on for an organisation, planned for a user and all taken away', () => turnOnPlanAndTakeAway(390));

test('a start says before it is saved whom it turns the feature off for, and that its time has been', async () => {
  // Arrange: on for everyone by the server's setting, as in the test environment.
  const page = await atNewFeatures(390, 'on');
  await list(page).getByRole('link', { name: /Sjungande fisk/ }).click();
  await page.getByRole('button', { name: 'Lägg till organisation' }).click();
  await page.getByRole('dialog', { name: 'Lägg till organisation' }).getByRole('button', { name: 'Lilla Kyrkan' }).click();
  const sheet = page.getByRole('dialog', { name: 'Lilla Kyrkan' });
  const says = sheet.getByRole('status').filter({ hasText: 'Funktionen' }); // not superadminläge's line, which is in the dialog too
  const atOnce = await says.allInnerTexts();

  // Act
  await sheet.getByRole('radio', { name: 'Vid en viss tid' }).click();
  await sheet.getByLabel('Datum').fill('2031-01-11');
  await sheet.getByLabel('Tid', { exact: true }).fill('09:00');
  const planned = [await says.innerText(), await sheet.getByRole('button', { name: 'Planera' }).count()];
  await sheet.getByLabel('Datum').fill('2026-01-11');
  const passed = [await says.innerText(), await sheet.getByRole('button', { name: 'Slå på' }).count()];

  // Assert
  expect(atOnce).toEqual(['Funktionen är på för alla nu. Den slås av direkt för alla andra.']);
  expect(planned).toEqual([expect.stringMatching(/Den slås av direkt för alla, även för Lilla Kyrkan, som får den 11\sjan\.\s2031\s09:00\./), 1]);
  expect(passed).toEqual([expect.stringMatching(/^Tiden har passerat, så funktionen slås på direkt\.\s+Funktionen är på för alla nu\. Den slås av direkt för alla andra\.$/), 1]);
});

test('a start whose time passes while the sheet is open turns the feature on at once, and says so', async () => {
  // Arrange: two minutes ahead, by the page's own clock, which is the test's.
  const page = await atNewFeatures(1280);
  await list(page).getByRole('link', { name: /Sjungande fisk/ }).click();
  await page.clock.install();
  await page.getByRole('button', { name: 'Slå på för alla' }).click();
  const sheet = page.getByRole('dialog', { name: 'Alla', exact: true });
  await sheet.getByRole('radio', { name: 'Vid en viss tid' }).click();
  const [day, time] = await page.evaluate(() => new Date(Date.now() + 120_000).toLocaleString('sv-SE').split(' '));
  await sheet.getByLabel('Datum').fill(day!);
  await sheet.getByLabel('Tid', { exact: true }).fill(time!.slice(0, 5));
  await expect(sheet.getByRole('button', { name: 'Planera' })).toBeVisible();

  // Act
  await page.clock.fastForward(125_000);

  // Assert
  await expect(sheet.getByRole('button', { name: 'Slå på' })).toBeVisible();
  await expect(sheet.getByText('Tiden har passerat, så funktionen slås på direkt.')).toBeVisible();
});

test('an app that presents gets a new feature once the presentation has ended', async () => {
  // Arrange
  const page = await atNewFeatures(1280);
  await createSong(page, 'Blott en dag', [['Verse 1', 'Blott en dag']]);
  await closeAdmin(page);
  await createPresentation(page, 'Gudstjänst');
  await addSongs(page, ['Blott en dag']);
  await page.getByRole('button', { name: 'Starta presentation' }).click();
  await expect(page.getByTestId('presentation-bar').getByRole('button', { name: 'Avsluta presentation' })).toBeVisible();
  const turnedOn = await page.evaluate(async () => {
    const { token } = JSON.parse(localStorage.getItem('gp.session')!) as { token: string };
    const headers = { authorization: `Bearer ${token}`, 'content-type': 'application/json' };
    return (await fetch('/api/new-feature-choices/singingFish', { method: 'PUT', headers, body: JSON.stringify({ kind: 'everyone', startsAt: 'now' }) })).status;
  });
  const answered = page.waitForResponse('**/api/auth/me');
  await askNow(page);
  await (await answered).finished();
  const during = await kept(page);

  // Act
  await endPresentation(page);

  // Assert
  await expect.poll(() => kept(page)).toEqual(['singingFish']);
  expect([turnedOn, during]).toEqual([200, []]);
});
