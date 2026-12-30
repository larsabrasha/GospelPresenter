// What a device tells the server's log of an error nothing caught (docs/cloudflare.md, "Logs"): what kind it was and
// where in the code, never its text. The page is a phone's browser, signed in at the host.
import { chromium, expect, test, type Browser, type Page, type Request } from '@playwright/test';
import { type Desktop, launch, MUTED } from './apps.ts';
import { pair, setUpHost } from './flows.ts';

let host: Desktop | undefined;
let browser: Browser | undefined;
test.afterEach(async () => {
  await browser?.close();
  await host?.app.close();
  host = browser = undefined;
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
