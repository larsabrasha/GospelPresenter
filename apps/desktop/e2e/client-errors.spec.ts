// What a device tells the server's log of an error nothing caught (docs/cloudflare.md, "Logs"): what kind it was and
// where in the code, never its text. The page is a phone's browser, signed in at the host.
import { readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, expect, test, type Browser, type Page, type Request } from '@playwright/test';
import { safeReport } from '@gp/core';
import { type Desktop, launch, MUTED } from './apps.ts';
import { pair, setUpHost } from './flows.ts';
import { link, type Link } from './network.ts';

let host: Desktop | undefined;
let browser: Browser | undefined;
let net: Link | undefined;
test.afterEach(async () => {
  await browser?.close();
  await host?.app.close();
  await net?.close();
  host = browser = net = undefined;
});

/** A browser's page signed in at `base`, the host's own address unless told, in step with it. */
async function phone(base = host!.base): Promise<Page> {
  browser = await chromium.launch({ args: MUTED });
  // No service worker, so the page's files are asked for where a test can refuse them.
  const page = await (await browser.newContext({ locale: 'sv-SE', serviceWorkers: 'block' })).newPage();
  await page.goto(base);
  await pair(host!.page, page, 'Telefonen');
  await expect(page.getByTestId('status')).toHaveText(/^Synkad$/, { timeout: 10_000 });
  return page;
}

const isReport = (r: Request) => r.method() === 'POST' && r.url().endsWith('/api/client-errors');

/** An error nothing caught, whose text quotes a song. */
const fail = (page: Page) => page.evaluate(() => void setTimeout(() => Promise.reject(new TypeError('Härlig är jorden is not a function'))));

test('an error while the network is away is sent once it is back, with how old it is and without its text', async () => {
  test.setTimeout(120_000); // a reconnect may wait 30 s (LIVE-R51), and the report half a minute more
  host = await launch();
  await setUpHost(host);
  net = await link(host.base);
  const page = await phone(net.base);
  net.cut();
  await expect(page.getByTestId('status')).toContainText('Offline', { timeout: 10_000 });
  const failed = page.waitForEvent('requestfailed', isReport);
  await fail(page);
  await failed;
  await page.waitForTimeout(2_000); // the age the report has to tell

  const answered = page.waitForResponse((r) => isReport(r.request()), { timeout: 90_000 });
  net.restore();
  const response = await answered;

  const sent = response.request().postData()!;
  expect(response.status()).toBe(200);
  expect(JSON.parse(sent)).toMatchObject({ message: 'TypeError: not-a-function', where: '/' });
  expect((JSON.parse(sent) as { ageMs: number }).ageMs).toBeGreaterThan(2_000);
  expect(sent).not.toContain('jorden');
  await expect.poll(() => page.evaluate(() => localStorage.getItem('gp.errorQueue'))).toBeNull();
});

test('an error whose report still waits for a silent network as the app is closed is sent the next time it opens', async () => {
  test.setTimeout(90_000); // the report waits up to half a minute after the contact
  host = await launch();
  await setUpHost(host);
  const page = await phone();
  await page.route('**/api/client-errors', () => undefined); // neither answered nor refused
  const asked = page.waitForRequest(isReport);
  await fail(page);
  await asked;

  await page.close({ runBeforeUnload: false });
  const again = await page.context().newPage();
  const answered = again.waitForResponse((r) => isReport(r.request()), { timeout: 60_000 });
  await again.goto(host.base);

  const response = await answered;
  expect(response.status()).toBe(200);
  expect(response.request().postDataJSON()).toMatchObject({ message: 'TypeError: not-a-function' });
});

test('a device whose every sync the server fails tells so after ten minutes, though it is connected', async () => {
  host = await launch();
  await setUpHost(host);
  const page = await phone();
  await page.route('**/api/sync/pull', (route) => route.fulfill({ status: 500, contentType: 'application/json', body: '{"error":"internal"}' }));
  await page.clock.install(); // the page's clock is the test's; its database's worker keeps its own
  await page.reload();
  await expect(page.getByTestId('status')).toBeVisible();

  const reports: Request[] = [];
  page.on('request', (r) => void (isReport(r) && reports.push(r)));
  const report = page.waitForRequest(isReport);
  // Ten minutes and a little; more of them where a busy computer's worker answers late, as a look is then passed over.
  for (let minute = 0; minute < 40 && reports.length === 0; minute++) {
    await page.clock.runFor(60_000);
    await page.waitForTimeout(50); // the worker's answer to that minute's look
  }

  const sent = (await report).postDataJSON() as { numbers: { minutes: number } };
  expect(sent).toMatchObject({ kind: 'sync-stalled', message: 'sync-stalled: failing', numbers: { pending: 0 } });
  expect(sent.numbers.minutes).toBeGreaterThanOrEqual(10);
  expect((await (await report).response())!.status()).toBe(200);
});

test('a report the server refused as the session had ended still waits after "Logga in igen"', async () => {
  host = await launch();
  await setUpHost(host);
  const page = await phone();
  const ended = { status: 401, contentType: 'application/json', body: '{"error":"unauthenticated"}' };
  await page.route('**/api/sync/pull', (route) => route.fulfill(ended));
  await page.route('**/api/client-errors', (route) => route.fulfill(ended));
  await page.reload();
  const again = page.getByTestId('sync-warnings').getByRole('button', { name: 'Logga in igen' });
  await expect(again).toBeVisible();
  const refused = page.waitForResponse((r) => isReport(r.request()));
  await fail(page);
  await refused;

  await again.click();

  await expect.poll(() => page.evaluate(() => localStorage.getItem('gp.session'))).toBeNull();
  expect(await page.evaluate(() => localStorage.getItem('gp.errorQueue'))).toContain('TypeError: not-a-function');
});

test('the log knows every file of the build a report may name', () => {
  const assets = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'web', 'dist', 'assets');
  const files = readdirSync(assets).filter((f) => /\.m?js$/.test(f));

  const said = files.map((f) => safeReport({ message: 'Error: other', stack: `${f}:1:2`, where: '/', version: null }).stack);

  // Without its hash; one that comes out as `other` is added to BUILT (packages/core/src/safe-error.ts).
  expect(said).toEqual(files.map((f) => `${f.replace(/-[\w-]{8}(?=\.m?js$)/, '')}:1:2`));
  expect(new Set(said).size).toBe(files.length);
});

test('a device whose database does not open says so to the server, as what stopped it is shown', async () => {
  host = await launch();
  await setUpHost(host);
  const page = await phone();
  await page.route(/\/worker-[^/]*\.js$/, (route) => route.fulfill({ status: 200, contentType: 'text/javascript', body: 'throw new Error("Härlig är jorden")' }));

  const report = page.waitForRequest(isReport);
  await page.reload();

  await expect(page.getByText('Appen startar inte')).toBeVisible();
  const sent = (await report).postData()!;
  expect(JSON.parse(sent)).toMatchObject({ message: 'Error: other', where: '/' });
  expect(sent).not.toContain('jorden');
  expect((await (await report).response())!.status()).toBe(200);
});
