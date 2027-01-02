// A server, or a network, that takes the sync's requests and never answers (SYNC-R54, issue 152): the built app gives
// them up by itself. The waits are the app's own limits, 30 s of quiet and 5 s in a hurry. Its sync without the app, and
// its rules: apps/server/test/sync-quiet.test.ts, patience.test.ts and packages/core/test/node/sync-driver.test.ts.
import { expect, test, type Page } from '@playwright/test';
import { launch, type Desktop } from './apps.ts';
import { createPresentation, createUser, openAdmin, openPresentations, pair, setUpHost, startRow } from './flows.ts';
import { link, type Link } from './network.ts';
import { solidPng } from './png.ts';

let host: Desktop | undefined;
let laptop: Desktop | undefined;
let net: Link | undefined;
test.afterEach(async () => {
  await laptop?.app.close();
  await net?.close();
  await host?.app.close();
  host = laptop = net = undefined;
});

/** The host, and Bo's laptop on a network of its own, signed in and synced. */
async function hostAndLaptop() {
  host = await launch();
  await setUpHost(host);
  await createUser(host.page, 'Bo', 'bo@example.org', 'Admin');
  net = await link(host.base);
  laptop = await launch({ server: net.base });
  await pair(host.page, laptop.page, 'Bos dator', 'Bo');
  await expect(laptop.page.getByTestId('status')).toHaveText(/^Synkad$/, { timeout: 10_000 });
  await openPresentations(laptop.page);
  return { page: laptop.page, other: host.page, network: net };
}

/** The presentation is on the start page within `timeout`. */
const arrives = async (page: Page, name: string, timeout: number) => expect(await startRow(page, name, timeout)).toBeVisible({ timeout });

/** The next request of `path` is taken and never answered; answers whether it has come. */
async function swallowNext(page: Page, path: string): Promise<() => boolean> {
  let swallowed = false;
  await page.route(path, (route) => {
    if (swallowed) return route.continue();
    swallowed = true;
  });
  return () => swallowed;
}

test('a change made elsewhere arrives by itself though the server never answered the sync that was to fetch it', async () => {
  test.setTimeout(150_000);
  const { page, other } = await hostAndLaptop();
  const swallowed = await swallowNext(page, '**/api/sync/pull');

  await createPresentation(other, 'Kvällsandakt');
  await expect.poll(swallowed).toBe(true);

  // 30 s of quiet, then 5 to 7.5 s before the next try (SYNC-R48).
  await arrives(page, 'Kvällsandakt', 50_000);
  await expect(page.getByTestId('status')).toHaveText(/^Synkad$/);
});

test('Synka nu does not wait out a sync the server never answers', async () => {
  test.setTimeout(120_000);
  const { page, other } = await hostAndLaptop();
  const swallowed = await swallowNext(page, '**/api/sync/push');
  await createPresentation(page, 'Kvällsandakt');
  await expect.poll(swallowed).toBe(true);

  // The bar's cloud, there once the change has waited a moment.
  await page.getByRole('button', { name: /Synka nu/ }).click();

  await expect(page.getByTestId('status')).toHaveText(/^Synkad$/, { timeout: 12_000 });
  await openPresentations(other);
  await arrives(other, 'Kvällsandakt', 10_000);
});

test('a network that goes quiet without a word is told of as Offline, and once it is back every change is there, once', async () => {
  test.setTimeout(180_000);
  const { page, other, network } = await hostAndLaptop();
  const status = page.getByTestId('status');

  network.silence();
  await createPresentation(page, 'Gjord i tystnaden');
  await createPresentation(other, 'Kvällsandakt');
  // 30 s of quiet, and 15 s before a fault is said (SYNC-R49).
  await expect(status).toContainText('Offline', { timeout: 60_000 });
  network.restore();

  await openPresentations(page);
  await arrives(page, 'Kvällsandakt', 60_000);
  await expect(status).toHaveText(/^Synkad$/, { timeout: 60_000 });
  await openPresentations(other);
  await arrives(other, 'Gjord i tystnaden', 10_000);
  await expect(other.getByRole('link', { name: 'Gjord i tystnaden' })).toHaveCount(1);
});

test('a picture whose upload is never answered is sent again by itself, and the sync goes on', async () => {
  test.setTimeout(150_000);
  const { page, other } = await hostAndLaptop();
  await openAdmin(page, 'Bilder');
  const swallowed = await swallowNext(page, '**/api/media/*');

  await page.getByTestId('image-file').setInputFiles({ name: 'Logotyp.png', mimeType: 'image/png', buffer: solidPng(640, 360, [14, 165, 233]) });
  await expect.poll(swallowed).toBe(true);

  await openAdmin(other, 'Bilder');
  await expect(other.getByTestId('image-card')).toHaveCount(1, { timeout: 60_000 });
});
