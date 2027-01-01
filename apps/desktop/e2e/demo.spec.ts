// The demo (docs/demo.md): the web app built with VITE_GP_DEMO=1, served as Cloudflare's asset serving serves it at
// demo.gospelpresenter.com (apps/server/wrangler.demo.toml: its files, index.html for any other address) by a plain
// file server here: no Gospel Presenter server.
import { execFileSync } from 'node:child_process';
import { readFile, stat } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, expect, test, type Browser, type Page } from '@playwright/test';
import { MUTED, testPort } from './apps.ts';
import { writeDemoSources } from './demo-sources.ts';
import { pickItem } from './flows.ts';
import { testDir } from './temp.ts';

const ROOT = fileURLToPath(new URL('../../..', import.meta.url));
const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.wasm': 'application/wasm', '.zip': 'application/zip' };

let server: Server | undefined;
let browser: Browser | undefined;
let base = '';
let dist = '';

/** Cloudflare's asset serving in small (`not_found_handling = "single-page-application"`): a file, else index.html. */
function assets(): Server {
  return createServer((req, res) => {
    const file = join(dist, decodeURIComponent(new URL(req.url!, 'http://x').pathname));
    void (async () => {
      const at = (await stat(file).catch(() => null))?.isFile() ? file : join(dist, 'index.html');
      res.writeHead(200, { 'content-type': TYPES[extname(at)] ?? 'application/octet-stream' }).end(await readFile(at));
    })();
  });
}

test.beforeAll(async () => {
  // The demo is not part of turbo's build: built here, a second or two, in a directory of its own with made-up Bibles.
  const dir = testDir('demo-');
  writeDemoSources(dir);
  // Piped, so that what the build wrote on stderr is in the error of a test that fails on it.
  execFileSync('pnpm', ['--filter', '@gp/web', 'build:demo'], { cwd: ROOT, env: { ...process.env, GP_DEMO_DIR: dir }, stdio: 'pipe' });
  dist = join(dir, 'dist-demo');
  const port = testPort();
  server = assets();
  await new Promise<void>((resolve) => server!.listen(port, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${port}`;
  browser = await chromium.launch({ args: MUTED });
});

test.afterAll(async () => {
  await browser?.close();
  // No server when the build failed: nothing to wait for.
  if (server) await new Promise((resolve) => server!.close(resolve));
});

/** A new visitor (a browser profile of its own, so an empty OPFS) in Swedish, and every address the page asks for. */
async function visitor(locale = 'sv-SE'): Promise<{ page: Page; asked: string[] }> {
  const context = await browser!.newContext({ locale });
  const asked: string[] = [];
  context.on('request', (r) => void asked.push(r.url()));
  return { page: await context.newPage(), asked };
}

/** The demo's start page, once its content is in: today's Familjegudstjänst. */
async function openDemo(page: Page, path = '/') {
  await page.goto(base + path);
  await expect(page.getByTestId('demo-band')).toContainText('Demo. Allt sparas bara i den här webbläsaren.');
}

const today = (page: Page) => page.getByRole('link', { name: /Familjegudstjänst Idag · 11:00/ });

test('the demo opens with no server and no sign-in: the band, and today’s service with its people', async () => {
  // Arrange
  const { page, asked } = await visitor();

  // Act
  await openDemo(page);

  // Assert
  await expect(today(page)).toContainText('Mötesledare: Anna · Predikan: Per Andersson');
  expect(asked.filter((url) => !url.startsWith(`${base}/`) && !url.startsWith('blob:') && !url.startsWith('data:'))).toEqual([]);
});

test('the band offers no account, only Börja om and the way back to the website', async () => {
  // Arrange
  const { page } = await visitor();

  // Act
  await openDemo(page);

  // Assert
  const band = page.getByTestId('demo-band');
  await expect(band.getByRole('link', { name: 'Till webbplatsen' })).toHaveAttribute('href', 'https://gospelpresenter.com');
  await expect(band.getByRole('link', { name: 'Till webbplatsen' })).not.toHaveAttribute('target');
  await expect(band).not.toContainText('konto');
});

test('on a phone the band leaves the presentation’s bar uncovered', async () => {
  // Arrange
  const { page } = await visitor();
  await page.setViewportSize({ width: 390, height: 844 });
  await openDemo(page);

  // Act
  await page.getByRole('link', { name: 'Presentation Familjegudstjänst' }).click();

  // Assert
  const back = page.getByRole('link', { name: 'Tillbaka till presentationerna' });
  await back.waitFor();
  const band = (await page.getByTestId('demo-band').boundingBox())!;
  expect((await back.boundingBox())!.y).toBeGreaterThanOrEqual(band.y + band.height);
});

test('a song of today’s service is presented live to an output window', async () => {
  // Arrange
  const { page } = await visitor();
  await openDemo(page);
  await page.getByRole('link', { name: 'Presentation Familjegudstjänst' }).click();
  await page.getByRole('button', { name: 'Starta presentation' }).click();
  const [output] = await Promise.all([page.context().waitForEvent('page'), page.getByRole('checkbox', { name: 'Annan skärm' }).check()]);
  await output.getByTestId('output').waitFor();

  // Act
  await pickItem(page, 'Härlig är jorden');
  await page.getByRole('button', { name: 'Härlig är jorden 1' }).click();

  // Assert
  expect(new URL(output.url()).pathname).toBe('/output');
  await expect(output.getByTestId('slide-text')).toContainText('Härlig är jorden');
});

test('the Bible picker fetches the demo’s Bibles the first time and opens on Svenska 1917, naming its source', async () => {
  // Arrange
  const { page, asked } = await visitor();
  await openDemo(page);
  await page.getByRole('link', { name: 'Presentation Familjegudstjänst' }).click();
  expect(asked.some((url) => url.includes('/bibles/'))).toBe(false);

  // Act
  await page.getByRole('button', { name: 'Lägg till', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Bibeltext', exact: true }).click();

  // Assert
  const dialog = page.getByRole('dialog', { name: 'Lägg till' });
  await expect(dialog.locator('select')).toHaveValue('bible:sv1917', { timeout: 30_000 });
  await expect(dialog.locator('select')).toContainText('World English Bible Classic');
  await expect(dialog).toContainText('Här finns sju böcker');
  await expect(dialog).toContainText('Svenska 1917: text från Språkbanken (CC BY 4.0)');
});

test('in English a Bible reading is named with English book names, today’s and one added (BIBLE-R13)', async () => {
  // Arrange: a visitor in English, as the synthetic Sunday's visitor was (docs/synthetic-sunday.md).
  const { page } = await visitor('en-GB');
  await page.goto(base + '/');
  await page.getByRole('link', { name: 'Presentation Family Service' }).click();
  const items = page.getByRole('list', { name: 'Items' });
  await expect(items.getByRole('button', { name: /^John 1:1-5/ })).toBeVisible();

  // Act
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Bible passage', exact: true }).click();
  await page.getByPlaceholder(/^Search book/).fill('John 3:16');
  await page.getByRole('button', { name: 'Add John 3:16', exact: true }).click();

  // Assert
  await expect(items.getByRole('button', { name: /^John 3:16/ })).toBeVisible();
});

test('the demo’s Svenska 1917 shows the corpus’s words and marks as running text', async () => {
  // Arrange
  const { page } = await visitor();
  await openDemo(page);
  await page.getByRole('link', { name: 'Presentation Familjegudstjänst' }).click();
  await page.getByRole('button', { name: 'Lägg till', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Bibeltext', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Lägg till' });
  await expect(dialog.locator('select')).toHaveValue('bible:sv1917', { timeout: 30_000 });

  // Act
  await dialog.getByLabel('Sök bok, kapitel och vers (t.ex. Joh 3:16 eller Psaltaren 23)').fill('Joh 1:2-3');

  // Assert
  await expect(dialog).toContainText('Den här versen är påhittad, och den är kort.');
  await expect(dialog).toContainText('Är nästa vers också påhittad? Ja, det är den.');
});

test('a language to translate the songs to is chosen in the demo, and is then on a song’s page', async () => {
  // Arrange
  const { page } = await visitor();
  await openDemo(page, '/admin/settings');

  // Act
  await page.getByRole('button', { name: 'Lägg till språk' }).click();
  await page.getByRole('dialog', { name: 'Lägg till språk' }).getByRole('button', { name: 'Ukrainska' }).click();
  await expect(page.getByTestId('translation-language')).toHaveText('UkrainskaУкраїнська');
  await page.goto(`${base}/admin/songs`);
  await page.getByRole('link', { name: 'Härlig är jorden' }).click();

  // Assert
  await expect(page.getByTestId('translation-row')).toHaveText(/Ukrainska.*Ingen/);
});

/** The demo's pages that need the server, and how many "not in the demo" lines each has. */
const SERVER_PAGES: [string, number][] = [
  ['/account', 1],
  ['/calendar-links', 1],
  ['/mcp-keys', 1],
  ['/logins', 1],
  ['/my-reports', 1],
  ['/admin/users', 1],
  ['/admin/devices', 1],
  ['/admin/displays', 1],
  ['/admin/videos', 1],
  ['/admin/organizations', 1],
  ['/admin/reports', 1],
  ['/admin/settings', 3],
  ['/admin/calendars', 1],
];

test('each page that needs the server says in one line that it is not in the demo', async () => {
  // Arrange
  const { page } = await visitor();
  await openDemo(page);

  for (const [path, lines] of SERVER_PAGES) {
    // Act
    await page.goto(base + path);

    // Assert
    await expect(page.getByTestId('not-in-demo'), path).toHaveCount(lines);
    await expect(page.getByTestId('not-in-demo').first(), path).toHaveText('Ingår inte i demo: det kräver ett konto.');
  }
});

test('while presenting, remote control and a temporary output say they are not in the demo', async () => {
  // Arrange
  const { page } = await visitor();
  await openDemo(page);
  await page.getByRole('link', { name: 'Presentation Familjegudstjänst' }).click();
  await page.getByRole('button', { name: 'Starta presentation' }).click();

  // Act
  await page.locator('[data-testid="presentation-info"]:visible').first().click();

  // Assert
  await expect(page.getByTestId('not-in-demo')).toHaveCount(2);
});

test('Börja om asks first, then starts a new demo and deletes the old one', async () => {
  // Arrange
  const { page } = await visitor();
  await openDemo(page);
  await expect(today(page)).toBeVisible();

  // Act
  await page.getByTestId('demo-band').getByRole('button', { name: 'Börja om' }).click();
  // The question's own button, its default: the band, above every dialog, is in the dialog's layer too (ui/TopLine.tsx).
  await page.getByRole('dialog', { name: 'Börja om?' }).getByRole('button', { name: 'Börja om' }).and(page.locator('[data-default="true"]')).click();

  // Assert
  await expect(today(page)).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('gp.demoGeneration'))).toBe('1');
  const files = await page.evaluate(async () => {
    const names: string[] = [];
    for await (const name of (await navigator.storage.getDirectory()).keys()) names.push(name);
    return names;
  });
  expect(files.filter((name) => name.startsWith('gp-demo-user-demo-0'))).toEqual([]);
  expect(files).toContain('gp-demo-user-demo-1.db');
});

test('a browser that keeps the database in memory gets the demo’s content at every start', async () => {
  // Arrange: in memory, as where OPFS is missing (Safari's private browsing)
  const { page } = await visitor();
  await openDemo(page, '/?storage=memory');
  await expect(today(page)).toBeVisible();

  // Act: a new start in memory, then one on OPFS (the address keeps no ?storage once the app has opened)
  await openDemo(page, '/?storage=memory');
  await expect(today(page)).toBeVisible();
  await openDemo(page);

  // Assert: the database on OPFS got its content too, as the ones in memory marked none as added
  await expect(today(page)).toBeVisible();
});

test('a sign-in’s address opens the demo’s start page, as the demo has no sign-in', async () => {
  // Arrange
  const { page } = await visitor();

  // Act
  await openDemo(page, '/signin');

  // Assert
  await expect(page).toHaveURL(`${base}/`);
  await expect(today(page)).toBeVisible();
});
