// The videos a device keeps whole (docs/media-and-files.md, "Videos kept whole"): each account and organisation has its
// own files, so what one of them cleans up never takes another's (issue 161). In a browser, where several of them share
// one private storage; the files that were shared by all, before, are moved to where they belong.
import { readFileSync } from 'node:fs';
import { chromium, expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { browserSignIn, launch, MUTED, type Desktop } from './apps.ts';
import { closeInfo, createPresentation, createUser, openAdmin, openInfo, openPresentations, pair, pickItem, setUpHost, startRow, superMode } from './flows.ts';

let host: Desktop | undefined;
let browser: Browser | undefined;
test.afterEach(async () => {
  await browser?.close();
  await host?.app.close();
  host = undefined;
  browser = undefined;
});

/** What the app keeps in localStorage for someone signed in: an account in one organisation. */
type SignedIn = string;
const sessionOf = (page: Page): Promise<SignedIn> => page.evaluate(() => localStorage.getItem('gp.session')!);

/** A host with Anna in two organisations and Bo in the first, each signed in, and a browser paired with it. */
async function church(): Promise<{ context: BrowserContext; home: SignedIn; annex: SignedIn; bo: SignedIn }> {
  host = await launch();
  const { page } = host;
  await setUpHost(host);
  browser = await chromium.launch({ args: MUTED });
  const context = await browser.newContext();
  const device = await context.newPage();
  await device.goto(host.base);
  await pair(page, device, 'Surfplattan');
  await device.close();
  await superMode(page);
  // The second organisation and the session in it asked of the server, as the pages do (orgs.spec.ts tries them).
  const sessions = await page.evaluate(async () => {
    const { token, me } = JSON.parse(localStorage.getItem('gp.session')!) as { token: string; me: { orgId: string } };
    const post = async (path: string, body: object) =>
      (await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: JSON.stringify(body) })).json() as Promise<{ id: string }>;
    const { id } = await post('/api/orgs', { name: 'Annexet' });
    return { home: JSON.stringify(await post('/api/auth/switch', { orgId: me.orgId })), annex: JSON.stringify(await post('/api/auth/switch', { orgId: id })) };
  });
  await createUser(page, 'Bo', 'bo@kyrkan.se');
  await page.getByTestId('invite').getByRole('button', { name: 'Logga in som Bo här' }).click();
  await page.getByRole('button', { name: 'Logga in med Google' }).click();
  await browserSignIn(host, { sub: 'google-bo', email: 'bo@kyrkan.se' });
  await expect(page.getByTestId('me')).toHaveAccessibleName('Bo · Lilla Kyrkan');
  const bo = await sessionOf(page);
  return { context, ...sessions, bo };
}

/** Opens the app in `page` as `who`, in the browser's one private storage. */
async function enter(page: Page, who: SignedIn) {
  await page.goto(host!.base);
  await page.evaluate((s) => localStorage.setItem('gp.session', s), who);
  await page.goto(host!.base);
  await expect(page.getByTestId('status')).toHaveText(/^Synkad$/, { timeout: 15_000 });
}

/** Makes a presentation with the video in it, and keeps it on this device. */
async function keepWithVideo(page: Page, name: string, file: string) {
  await createPresentation(page, name);
  await page.getByRole('button', { name: 'Lägg till', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Video', exact: true }).click();
  const picker = page.getByRole('dialog', { name: 'Lägg till' });
  const buffer = readFileSync(new URL(`../../../packages/core/test/fixtures/${file}`, import.meta.url));
  await picker.getByTestId('video-tab-file').setInputFiles({ name: 'Dop.mp4', mimeType: 'video/mp4', buffer });
  await picker.getByRole('button', { name: 'Dop.mp4', exact: true }).click({ timeout: 15_000 });
  await picker.getByRole('button', { name: 'Lägg till Dop.mp4' }).click();
  await picker.getByRole('button', { name: 'Stäng' }).click();
  await keepOpen(page);
}

/** Keeps the open presentation on this device until all of it is here. */
async function keepOpen(page: Page) {
  const kept = (await openInfo(page)).getByTestId('offline-status');
  await kept.getByRole('checkbox', { name: 'Spara på den här enheten' }).check();
  await expect(kept).toContainText('Allt finns på enheten', { timeout: 15_000 });
  await closeInfo(page);
}

/** Opens a presentation kept here, which says all of it is, and plays its video from this device's own file. */
async function playsFromDevice(page: Page, name: string) {
  await openPresentations(page);
  await (await startRow(page, name)).click();
  await expect((await openInfo(page)).getByTestId('offline-status')).toContainText('Allt finns på enheten');
  await closeInfo(page);
  await pickItem(page, 'Dop.mp4');
  const preview = page.getByTestId('video-preview');
  await expect(preview).toHaveAttribute('src', /^blob:/);
  await preview.evaluate((v: HTMLVideoElement) => v.play());
  await expect.poll(() => preview.evaluate((v: HTMLVideoElement) => v.currentTime), { timeout: 10_000 }).toBeGreaterThan(0.3);
  return preview;
}

/** No video comes from the server any more, as with the network gone; the addresses asked for meanwhile. */
async function withoutVideos(context: BrowserContext): Promise<string[]> {
  const asked: string[] = [];
  await context.route(/\/api\/(media|play)\//, (route) => {
    asked.push(route.request().url());
    return route.abort();
  });
  return asked;
}

test('a video kept in one organisation is still here after the same account, and another, used this device elsewhere', async () => {
  const { context, home, annex, bo } = await church();
  const page = await context.newPage();
  await enter(page, home);
  await keepWithVideo(page, 'Konsert', 'h264-long.mp4');

  // Anna's other organisation keeps a video of its own; Bo, in the first one, keeps none. Each cleans up after itself.
  await enter(page, annex);
  await keepWithVideo(page, 'Övning', 'h264.mp4');
  await enter(page, bo);
  await openAdmin(page, 'Videor');
  await expect(page.locator('[data-library-item]')).toHaveCount(1);

  await withoutVideos(context);
  await enter(page, home);
  await playsFromDevice(page, 'Konsert');
  await enter(page, annex);
  await playsFromDevice(page, 'Övning');
});

/** The video files in the browser's private storage, as `folder/file` with the hash cut short. */
const videoFiles = (page: Page) =>
  page.evaluate(async () => {
    type Folder = FileSystemDirectoryHandle & { entries(): AsyncIterable<[string, FileSystemHandle]> };
    const files: string[] = [];
    for await (const [folder, dir] of ((await navigator.storage.getDirectory()) as Folder).entries()) {
      if (dir.kind === 'directory' && /^videos$|\.videos$/.test(folder)) for await (const [name] of (dir as Folder).entries()) files.push(`${folder}/${name.replace(/^([0-9a-f]{6})[0-9a-f]+/, '$1')}`);
    }
    return files.toSorted();
  });

/** Puts every video back in the one folder all shared before issue 161, and one that is no one's, with the app closed. */
async function shareAsBefore(page: Page) {
  await page.goto(`${host!.base}/display`); // a page that opens no database
  await page.evaluate(async () => {
    type Folder = FileSystemDirectoryHandle & { entries(): AsyncIterable<[string, FileSystemHandle]> };
    type Movable = { move(dir: FileSystemDirectoryHandle, name: string): Promise<void> };
    const root = (await navigator.storage.getDirectory()) as Folder;
    const shared = (await root.getDirectoryHandle('videos', { create: true })) as Folder;
    await shared.getFileHandle('e'.repeat(64), { create: true });
    for await (const [folder] of root.entries()) {
      if (!folder.endsWith('.videos')) continue;
      const own = (await root.getDirectoryHandle(folder)) as Folder;
      for await (const [name, file] of own.entries()) await (file as unknown as Movable).move(shared, name);
      await root.removeEntry(folder);
    }
  });
}

test('the videos all shared before are moved to each that keeps them, unfetched, once no tab of an older build may play them', async () => {
  const { context, home, annex, bo } = await church();
  const page = await context.newPage();
  await enter(page, home);
  await keepWithVideo(page, 'Konsert', 'h264-long.mp4');
  await enter(page, bo);
  await openPresentations(page);
  await (await startRow(page, 'Konsert')).click();
  await keepOpen(page);
  await enter(page, annex);
  await keepWithVideo(page, 'Övning', 'h264.mp4');
  const apart = await videoFiles(page);
  expect(apart).toHaveLength(3);
  await shareAsBefore(page);
  expect(await videoFiles(page)).toHaveLength(3); // two, as Anna's and Bo's is one file, and no one's
  const asked = await withoutVideos(context);

  // A tab of the build before: its SQLite holds a lock of this name, and nothing says it holds what it plays.
  const older = await context.newPage();
  await older.goto(`${host!.base}/display`);
  await older.evaluate(() => void navigator.locks.request('.ahp-older', () => new Promise(() => {})));
  await enter(page, home);
  await playsFromDevice(page, 'Konsert');
  expect((await videoFiles(page)).filter((f) => f.startsWith('videos/'))).toHaveLength(3);

  // That tab closed, the next start moves them, for the others too, and the folder goes.
  await older.close();
  await enter(page, annex);
  await expect.poll(() => videoFiles(page), { timeout: 10_000 }).toEqual(apart);
  await playsFromDevice(page, 'Övning');
  await enter(page, bo);
  await playsFromDevice(page, 'Konsert');
  await enter(page, home);
  await playsFromDevice(page, 'Konsert');
  const hashes = new Set(apart.map((f) => f.split('/')[1]!));
  expect(asked.filter((url) => hashes.has(url.split('/').at(-1)!.slice(0, 6)))).toEqual([]);
});

test('a video that plays in one tab stays on the device while another tab empties the cache, and goes the next time', async () => {
  const { context, home } = await church();
  const one = await context.newPage();
  await enter(one, home);
  await keepWithVideo(one, 'Konsert', 'h264-long.mp4');
  const preview = await playsFromDevice(one, 'Konsert');
  const two = await context.newPage();
  await two.goto(host!.base);
  await openAdmin(two, 'Mina inställningar');
  await two.getByRole('link', { name: /^Lagring/ }).click();
  const storage = two.getByTestId('storage');
  await storage.getByRole('button', { name: 'Sluta spara' }).click();
  await expect(storage.getByText('Inga presentationer.')).toBeVisible();
  const empty = storage.getByRole('button', { name: 'Rensa cache' });

  await empty.click();
  await expect(empty).toBeEnabled();
  await preview.evaluate((v: HTMLVideoElement) => void (v.currentTime = 15));
  await expect.poll(() => preview.evaluate((v: HTMLVideoElement) => v.currentTime), { timeout: 10_000 }).toBeGreaterThan(15.3);
  expect(await videoFiles(one)).toHaveLength(1);

  await openPresentations(one); // the player is gone
  await empty.click();
  await expect.poll(() => videoFiles(one)).toEqual([]);
  await expect(storage.getByTestId('storage-cache')).toHaveText('0 B');
});
