// The sync in the bar (docs/layout-2-0.md): a cloud only while something is wrong, which syncs now; the picture's
// menu says how it stands; a change the server refused is told in a toast.
import { chromium, expect, test, type Browser } from '@playwright/test';
import { launch, MUTED, type Desktop } from './apps.ts';
import { addScreen, addSongs, closeAdmin, createPresentation, createSong, createUser, newPresentation, openAdmin, openPresentations, pair, setUpHost, startRow } from './flows.ts';

/** What the host's own window says in place of Synkad: it syncs with its own computer alone (issue 153). */
const SAVED_HERE = 'Sparat på den här datorn';

let host: Desktop | undefined;
let laptop: Desktop | undefined;
let browser: Browser | undefined;
test.afterEach(async () => {
  await browser?.close();
  await laptop?.app.close();
  await host?.app.close();
  host = laptop = browser = undefined;
});

test('the cloud shows in the bar only while changes wait past a moment, and the menu behind the picture says how the sync stands', async () => {
  host = await launch();
  await setUpHost(host);
  const page = host.page;
  const status = page.getByTestId('status');
  await expect(status).toHaveText(SAVED_HERE, { timeout: 5_000 });
  const cloud = page.getByRole('button', { name: /Synka nu/ });
  await expect(cloud).toHaveCount(0);
  // Every push from here on takes 4 s.
  await page.route('**/api/sync/push', async (route) => {
    await new Promise((r) => setTimeout(r, 4000)); // a slow network, not a wait in the test
    await route.continue();
  });

  await newPresentation(page);
  await page.getByRole('dialog', { name: 'Skapa presentation' }).getByLabel('Namn').press('Enter');

  // The new presentation's bar shows the cloud; the picture's menu is on the start page.
  await expect(cloud).toBeVisible();
  await expect(status).toContainText(/ändringa?r? väntar/);
  await openPresentations(page);
  await page.getByTestId('me').click();
  await expect(page.getByTestId('sync-state')).toContainText(/ändringa?r? väntar/);
  await expect(page.getByRole('menuitem', { name: 'Synka nu' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(status).toHaveText(SAVED_HERE, { timeout: 10_000 });
  await expect(cloud).toHaveCount(0);
});

test('a change whose push fails for a moment is sent by itself within ten seconds, with the connection open all along', async () => {
  host = await launch();
  await setUpHost(host);
  const page = host.page;
  const status = page.getByTestId('status');
  await expect(status).toHaveText(SAVED_HERE, { timeout: 5_000 });
  // The next push is lost on the way; the poke socket is another connection, and stays.
  let pushes = 0;
  await page.route('**/api/sync/push', (route) => (pushes++ === 0 ? route.abort() : route.continue()));

  await newPresentation(page);
  await page.getByRole('dialog', { name: 'Skapa presentation' }).getByLabel('Namn').press('Enter');

  await expect(status).toContainText(/ändringa?r? väntar/);
  await expect(status).toHaveText(SAVED_HERE, { timeout: 10_000 });
  expect(pushes).toBe(2);
});

test('a server that answers each sync with an error is never Synkad: once it has lasted the bar says so calmly, the outputs go on, and it is Synkad again by itself', async () => {
  test.setTimeout(180_000); // two starts, the 15 s before it is said and up to 30 s before the next try (SYNC-R48)
  host = await launch();
  await setUpHost(host);
  await createUser(host.page, 'Bo', 'bo@example.org', 'Admin');
  browser = await chromium.launch({ args: MUTED });
  const tv = await browser.newPage({ locale: 'sv-SE' });
  await tv.goto(`${host.base}/display`);
  await openAdmin(host.page, 'Utgångar');
  await addScreen(host.page, tv, 'Kyrksal');
  await closeAdmin(host.page);
  await createSong(host.page, 'Sång A', [['Verse 1', 'Vers ett'], ['Verse 2', 'Vers två']]);
  await createPresentation(host.page, 'Söndag');
  await addSongs(host.page, ['Sång A']);
  laptop = await launch({ server: host.base });
  const page = laptop.page;
  await pair(host.page, page, 'Bos dator', 'Bo');
  const status = page.getByTestId('status');
  await expect(status).toHaveText(/^Synkad$/, { timeout: 10_000 });
  await openPresentations(page);
  await (await startRow(page, 'Söndag')).click();
  await page.getByRole('button', { name: 'Starta presentation' }).click();
  await page.getByRole('button', { name: 'Sång A 1' }).click();
  await page.getByRole('list', { name: 'Utgångar' }).getByLabel('Kyrksal').check();
  await expect(tv.getByTestId('slide-text')).toHaveText('Vers ett', { timeout: 5_000 });
  await expect(status).toHaveText(/^Synkad$/, { timeout: 10_000 });

  // The laptop's syncs are answered with an error from here on, its connection open all along; the host's change wakes it.
  await page.route('**/api/sync/p*', (route) => route.fulfill({ status: 503, json: { error: 'unavailable' } }));
  await createPresentation(host.page, 'Kvällsandakt');

  // Nothing waits here, and it is not Synkad for that; nor is a single failure told of.
  await expect(status).toHaveText('Synkar…', { timeout: 10_000 });
  await expect(status).toHaveText('Kan inte synka just nu', { timeout: 25_000 });
  await expect(page.getByTestId('sync-line')).toHaveCount(0);
  await addSongs(page, ['Sång A']);
  await expect(page.getByTestId('sync-line')).toHaveText('Kan inte synka just nu · 1 ändring är sparad på enheten');
  await page.keyboard.press('PageDown');
  await expect(tv.getByTestId('slide-text')).toHaveText('Vers två');
  await expect(tv.getByText(/synka/i)).toHaveCount(0);

  await page.unroute('**/api/sync/p*');

  await expect(status).toHaveText(/^Synkad$/, { timeout: 45_000 });
  await expect(page.getByTestId('sync-line')).toHaveCount(0);
  await expect(tv.getByTestId('slide-text')).toHaveText('Vers två');
});

test('a change the server refuses is told in a toast, and the bar shows no warning for it', async () => {
  host = await launch();
  await setUpHost(host);
  const page = host.page;
  await expect(page.getByTestId('status')).toHaveText(SAVED_HERE, { timeout: 5_000 });
  // The next push reaches the server with a name over 200 characters, which the server refuses.
  await page.route('**/api/sync/push', async (route) => {
    const body = route.request().postDataJSON() as { mutations: { name: string; args: Record<string, unknown> }[] };
    for (const m of body.mutations) if (m.name === 'createPresentation') m.args.name = 'x'.repeat(201);
    await route.continue({ postData: JSON.stringify(body) });
  });

  await openPresentations(page);
  await newPresentation(page);
  const dialog = page.getByRole('dialog', { name: 'Skapa presentation' });
  await dialog.getByLabel('Namn').fill('Gudstjänst');
  await dialog.getByLabel('Namn').press('Enter');

  await expect(page.getByRole('alert').getByText('En ändring kunde inte synkas.')).toBeVisible({ timeout: 10_000 });
  await expect(page.getByTestId('sync-warnings')).toHaveCount(0);
  await openPresentations(page);
  await expect(page.getByRole('link', { name: 'Gudstjänst' })).toHaveCount(0);
});
