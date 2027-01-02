// Switching organisation and signing out in a browser with something not saved (issue 150; spec 06 DESK-R18): asked
// once, before anything is done, so the one who stays is where they were, and signed in as they were.
import type { ChildProcess } from 'node:child_process';
import { expect, test, type Page, type Route } from '@playwright/test';
import { passkeyBrowser, type PasskeyBrowser } from './apps.ts';
import { closeAdmin, createSong, newEventFrom, openAdmin, superMode } from './flows.ts';
import { serve, setUpAdmin } from './served.ts';

let server: ChildProcess | undefined;
let browser: PasskeyBrowser | undefined;
test.afterEach(async () => {
  await browser?.close();
  server?.kill();
  server = browser = undefined;
});

/** The first Admin in a browser of their own, its database in memory. */
async function adminInBrowser(): Promise<{ page: Page; url: string }> {
  const started = await serve();
  server = started.server;
  browser = await passkeyBrowser();
  return { page: await setUpAdmin(browser, started.url), url: started.url };
}

/** The organisation the page's calls to the server are made in; null once signed out. */
const sessionOrg = (page: Page) => page.evaluate(() => (JSON.parse(localStorage.getItem('gp.session') ?? 'null') as { me: { orgName: string } } | null)?.me.orgName ?? null);

/** Answers the page's questions with `stay` or not, and counts them. */
function answerQuestions(page: Page, stay: boolean): string[] {
  const asked: string[] = [];
  page.on('dialog', (d) => {
    asked.push(d.type());
    void (stay ? d.dismiss() : d.accept());
  });
  return asked;
}

/** Holds back what the page sends of its changes, until `release`: what is typed now is not saved. */
async function holdSaving(page: Page) {
  const held: Route[] = [];
  let open = false;
  await page.context().route('**/api/sync/push', (r) => (open ? r.continue() : void held.push(r)));
  return {
    release: async () => {
      open = true;
      await Promise.all(held.map((r) => r.continue().catch(() => undefined)));
    },
  };
}

/** A song's page in Lilla Kyrkan, with its authors typed and held back. */
async function unsavedSong(page: Page) {
  await createSong(page, 'Blott en dag', [['Verse 1', 'Blott en dag']]);
  await expect(page.getByTestId('status')).toHaveText(/^Synkad$/);
  const saving = await holdSaving(page);
  await page.getByLabel('Upphovspersoner').fill('Lina Sandell');
  await closeAdmin(page);
  return saving;
}

/** In Lilla Kyrkan, with Annexet to switch to. */
async function twoOrganisations(page: Page, url: string) {
  await superMode(page);
  await openAdmin(page, 'Alla organisationer');
  await page.getByRole('button', { name: 'Skapa', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Skapa organisation' });
  await dialog.getByLabel('Namn').fill('Annexet');
  await dialog.getByRole('button', { name: 'Skapa', exact: true }).click();
  await expect(page.getByTestId('me')).toHaveAttribute('aria-label', 'Anna · Annexet');
  await closeAdmin(page);
  await switchTo(page, 'Lilla Kyrkan');
  await expect(page.getByTestId('me')).toHaveAccessibleName('Anna · Lilla Kyrkan');
  await page.goto(`${url}/?storage=memory`); // the app's own reload went on without it
}

async function switchTo(page: Page, org: string) {
  await page.getByTestId('me').click();
  await page.getByRole('menuitem', { name: 'Byt organisation' }).click();
  await page.getByRole('menuitem', { name: org }).click();
}

async function signOut(page: Page) {
  await page.getByTestId('me').click();
  await page.getByRole('menuitem', { name: 'Logga ut' }).click();
}

test('switching organisation in a browser with something not saved, and staying, changes nothing', async () => {
  const { page, url } = await adminInBrowser();
  await twoOrganisations(page, url);
  const saving = await unsavedSong(page);
  const asked = answerQuestions(page, true);

  await switchTo(page, 'Annexet');

  // Still in Lilla Kyrkan, the page and its calls, and what was typed is saved there.
  await expect.poll(() => asked.length).toBe(1);
  expect(await sessionOrg(page)).toBe('Lilla Kyrkan');
  await expect(page.getByTestId('me')).toHaveAccessibleName('Anna · Lilla Kyrkan');
  const pushed = page.waitForResponse('**/api/sync/push');
  await saving.release();
  expect((await pushed).ok()).toBe(true);
});

test('switching organisation in a browser with something not saved, and leaving, asks once and switches', async () => {
  const { page, url } = await adminInBrowser();
  await twoOrganisations(page, url);
  await unsavedSong(page);
  const asked = answerQuestions(page, false);

  await switchTo(page, 'Annexet');

  await expect(page.getByTestId('me')).toHaveAccessibleName('Anna · Annexet');
  expect(await sessionOrg(page)).toBe('Annexet');
  expect(asked).toHaveLength(1);
});

test('signing out in a browser with something not saved, and staying, keeps one signed in', async () => {
  const { page } = await adminInBrowser();
  const saving = await unsavedSong(page);
  const asked = answerQuestions(page, true);

  await signOut(page);

  // The server still takes the session's changes.
  await expect.poll(() => asked.length).toBe(1);
  expect(await sessionOrg(page)).toBe('Lilla Kyrkan');
  const pushed = page.waitForResponse('**/api/sync/push');
  await saving.release();
  expect((await pushed).ok()).toBe(true);
});

test('signing out in a browser with something not saved, and leaving, asks once and signs out', async () => {
  const { page } = await adminInBrowser();
  await unsavedSong(page);
  const asked = answerQuestions(page, false);

  await signOut(page);

  await expect(page.getByTestId('me')).toHaveCount(0);
  await expect.poll(() => sessionOrg(page)).toBe(null);
  expect(asked).toHaveLength(1);
});

test("a name typed in an event's field and not added yet has a browser ask before the page is loaded again", async () => {
  const { page } = await adminInBrowser();
  await page.getByRole('button', { name: 'Ny händelse' }).first().click();
  await newEventFrom(page, /^Gudstjänst/);
  const field = page.getByRole('combobox', { name: 'Mötesledning' });
  await field.fill('Berit Ek');
  const asked = answerQuestions(page, true);

  await page.evaluate(() => location.reload());

  // Asked, and added meanwhile, so nothing is lost for the one who stays.
  await expect.poll(() => asked).toEqual(['beforeunload']);
  await expect(page.getByRole('button', { name: 'Ta bort Berit Ek' })).toBeVisible();
});
