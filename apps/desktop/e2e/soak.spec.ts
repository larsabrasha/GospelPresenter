// A long Sunday (docs/robustness-testing.md, "A long Sunday (soak)"): the host presents songs, a picture, a video and
// a slideshow for hours, the slide changing every few seconds, on the output window and a saved screen, with a second
// computer taking control now and then. Every so often it writes each window's heap, DOM nodes and listeners, the host's
// memory and its open sockets and files to a file: a line that keeps rising is a leak. Not in `pnpm e2e`:
//   GP_SOAK=/tmp/soak.tsv GP_SOAK_MINUTES=180 GP_SOAK_EVERY=10 pnpm --filter @gp/desktop exec playwright test e2e/soak.spec.ts
// GP_SOAK_MINUTES is the run's length (default 180), GP_SOAK_EVERY the minutes between samples (default 10).
import { execFileSync } from 'node:child_process';
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { chromium, expect, test, type Browser, type Page } from '@playwright/test';
import { type Desktop, launch, MUTED } from './apps.ts';
import { addSongs, addToSlide, allowRemote, closeAdmin, createPresentation, createSong, createUser, nameNew, openAdmin, openPresentations, pair, pickItem, setUpHost, startRow } from './flows.ts';
import { solidPng } from './png.ts';

const out = process.env.GP_SOAK;
const minutes = Number(process.env.GP_SOAK_MINUTES) || 180;
const every = Number(process.env.GP_SOAK_EVERY) || 10;
/** The time between two slide changes. */
const STEP_MS = 3_000;

test.skip(!out, 'only with GP_SOAK=<file>');

let host: Desktop | undefined;
let remote: Desktop | undefined;
let browser: Browser | undefined;
test.afterEach(async () => {
  await browser?.close();
  await remote?.app.close();
  await host?.app.close();
  host = remote = browser = undefined;
});

/** A window measured, by its name in the file. */
interface Measured {
  name: string;
  page: Page;
}

/** One window's numbers after a garbage collection, from Chrome's own counters. */
async function windowNumbers(w: Measured): Promise<Record<string, number>> {
  const cdp = await w.page.context().newCDPSession(w.page);
  try {
    await cdp.send('HeapProfiler.collectGarbage');
    await cdp.send('Performance.enable');
    const { metrics } = await cdp.send('Performance.getMetrics');
    const m: Record<string, number> = Object.fromEntries(metrics.map((x) => [x.name, x.value]));
    const at = (k: string) => m[k] ?? NaN;
    return { [`${w.name}.heapMB`]: mb(at('JSHeapUsedSize')), [`${w.name}.nodes`]: at('Nodes'), [`${w.name}.listeners`]: at('JSEventListeners'), [`${w.name}.docs`]: at('Documents') };
  } finally {
    await cdp.detach();
  }
}

/** The host's main process (where its server runs): its heap after a collection, its RSS, every process of the app, and its sockets and files. */
async function hostNumbers(d: Desktop): Promise<Record<string, number>> {
  const main = await d.app.evaluate(({ app }) => {
    try {
      const v8 = process.getBuiltinModule('node:v8');
      v8.setFlagsFromString('--expose-gc');
      (process.getBuiltinModule('node:vm').runInNewContext('gc') as () => void)();
    } catch {
      // Without a collection the heap is noisier, not wrong.
    }
    const m = process.memoryUsage();
    const all = app.getAppMetrics().reduce((sum, p) => sum + p.memory.workingSetSize, 0);
    return { heap: m.heapUsed, rss: m.rss, all: all * 1024 };
  });
  const pid = d.app.process().pid!;
  const lsof = (...args: string[]) => {
    try {
      return execFileSync('lsof', ['-nP', '-a', '-p', String(pid), ...args], { encoding: 'utf8' }).trim().split('\n').slice(1);
    } catch {
      return []; // lsof exits 1 when nothing matches
    }
  };
  const tcp = lsof('-iTCP');
  return {
    'host.heapMB': mb(main.heap),
    'host.rssMB': mb(main.rss),
    'app.allMB': mb(main.all),
    'host.tcpOpen': tcp.filter((l) => l.includes('ESTABLISHED')).length,
    'host.tcpListen': tcp.filter((l) => l.includes('LISTEN')).length,
    'host.files': lsof().length,
  };
}

const mb = (bytes: number) => Math.round((bytes / 1024 / 1024) * 10) / 10;

/** Imports a picture under Bilder. */
async function importPicture(page: Page, name: string) {
  await openAdmin(page, 'Bilder');
  await page.getByTestId('image-file').setInputFiles({ name, mimeType: 'image/png', buffer: solidPng(1920, 1080, [40, 90, 160]) });
  await expect(page.locator('[data-library-item]')).toHaveCount(1);
  await closeAdmin(page);
}

/** Makes a slideshow of one slide with a text, under Bildspel. */
async function makeSlideshow(page: Page, name: string) {
  await openAdmin(page, 'Bildspel');
  await page.getByRole('button', { name: /^(Nytt bildspel|Gör ett bildspel)$/ }).click();
  await nameNew(page, name);
  await addToSlide(page, 'Text');
  await expect(page.getByTestId('saved')).toBeVisible();
  await page.getByRole('link', { name: 'Tillbaka' }).click();
  await closeAdmin(page);
}

/** Opens Lägg till on a tab, picks `name` there and adds it, and closes the dialog. */
async function addFromTab(page: Page, tab: 'Bild' | 'Video' | 'Bildspel', name: string, file?: Buffer) {
  await page.getByRole('button', { name: 'Lägg till', exact: true }).click();
  await page.getByRole('menuitem', { name: tab, exact: true }).click(); // + is a menu (spec 03 2f)
  const picker = page.getByRole('dialog', { name: 'Lägg till' });
  if (file) await picker.getByTestId('video-tab-file').setInputFiles({ name, mimeType: 'video/mp4', buffer: file });
  await picker.getByRole(tab === 'Bildspel' ? 'checkbox' : 'button', { name, exact: true }).click({ timeout: 15_000 });
  await picker.getByRole('button', { name: `Lägg till ${name}` }).click();
  await picker.getByRole('button', { name: 'Stäng' }).click();
}

/** A saved screen made on Utgångar, opened in a browser as a TV would. */
async function savedScreen(page: Page, name: string): Promise<Page> {
  await openAdmin(page, 'Utgångar');
  await page.getByRole('button', { name: 'Lägg till utgång', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Lägg till utgång' });
  await dialog.getByLabel('Namn').fill(name);
  await dialog.getByRole('button', { name: 'Lägg till' }).click();
  const shown = page.getByRole('dialog', { name });
  const url = await shown.getByLabel('Länk').inputValue();
  await shown.getByRole('button', { name: 'Stäng' }).click();
  await closeAdmin(page);
  browser = await chromium.launch({ args: MUTED });
  const tv = await browser.newPage({ locale: 'sv-SE' });
  await tv.goto(url);
  await expect(tv.getByTestId('display-idle')).toBeVisible();
  return tv;
}

test('a long Sunday: hours of presenting on two screens with a remote, sampled for leaks', async () => {
  test.setTimeout((minutes + 15) * 60_000);
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await createUser(page, 'Bo', 'bo@kyrkan.se');
  remote = await launch({ server: host.base });
  await pair(page, remote.page, 'Bos dator', 'Bo');

  // The running order: a song, a picture, a video, a slideshow and another song.
  await createSong(page, 'Morgonpsalm', [
    ['Verse 1', 'Morgon ett'],
    ['Verse 2', 'Morgon två'],
    ['Verse 3', 'Morgon tre'],
  ]);
  await createSong(page, 'Kvällspsalm', [
    ['Verse 1', 'Kväll ett'],
    ['Chorus', 'Kväll två'],
  ]);
  await importPicture(page, 'Välkommen.png');
  await makeSlideshow(page, 'Kollekt');
  await createPresentation(page, 'Söndag');
  await addSongs(page, ['Morgonpsalm']);
  await addFromTab(page, 'Bild', 'Välkommen.png');
  await addFromTab(page, 'Video', 'Dop.mp4', readFileSync(new URL('../../../packages/core/test/fixtures/h264.mp4', import.meta.url)));
  await addFromTab(page, 'Bildspel', 'Kollekt');
  await addSongs(page, ['Kvällspsalm']);
  await expect(page.getByRole('list', { name: 'Programpunkter' }).getByRole('listitem')).toHaveText([/Morgonpsalm/, /Välkommen/, /Dop/, /Kollekt/, /Kvällspsalm/]);

  // Two screens: the output window and a saved screen in the hall; Bo's computer takes control.
  const tv = await savedScreen(page, 'Kyrksal');
  await openPresentations(page);
  await (await startRow(page, 'Söndag')).click();
  await page.getByRole('button', { name: 'Starta presentation' }).click();
  const [projector] = await Promise.all([host.app.waitForEvent('window'), page.getByRole('checkbox', { name: 'Utgångsfönster' }).check()]);
  await projector.getByTestId('output').waitFor();
  await page.getByRole('list', { name: 'Utgångar' }).getByLabel('Kyrksal').check();
  await allowRemote(page);
  await pickItem(page, 'Morgonpsalm');
  await page.getByRole('button', { name: 'Morgonpsalm 1' }).click();
  await expect(tv.getByTestId('slide-text')).toHaveText('Morgon ett', { timeout: 5_000 });
  await openPresentations(remote.page);
  await remote.page.getByRole('list', { name: 'Visas just nu' }).getByRole('listitem').getByRole('link', { name: 'Ta kontroll' }).click({ timeout: 10_000 });
  await expect(remote.page.getByText('Fjärrstyrningsläge – du styr en aktiv presentation')).toBeVisible();
  const ctrl = remote.page;

  const windows: Measured[] = [
    { name: 'live', page },
    { name: 'output', page: projector },
    { name: 'screen', page: tv },
    { name: 'remote', page: ctrl },
  ];
  // Why a window went away, should one: <file>.events, from the test's side and from each app's main process.
  const events = `${out}.events`;
  const note = (what: string) => appendFileSync(events, `${new Date().toISOString()}\t${what}\n`);
  for (const w of windows) {
    w.page.on('close', () => note(`${w.name} closed`));
    w.page.on('crash', () => note(`${w.name} crashed`));
  }
  for (const [name, d] of [['host', host], ['remote', remote]] as const) {
    d.app.process().on('exit', (code, signal) => note(`${name} exited: ${code} ${signal}`));
    await d.app.evaluate(({ app, BrowserWindow }, [file, who]) => {
      const write = (what: string) => process.getBuiltinModule('node:fs').appendFileSync(file, `${new Date().toISOString()}\t${who} ${what}\n`);
      app.on('render-process-gone', (_e, wc, details) => write(`render-process-gone ${wc.getURL()} ${JSON.stringify(details)}`));
      app.on('child-process-gone', (_e, details) => write(`child-process-gone ${JSON.stringify(details)}`));
      const watch = (win: Electron.BrowserWindow) => {
        const url = win.webContents.getURL();
        win.on('closed', () => write(`window closed ${url}`));
        win.webContents.on('did-start-navigation', (e) => e.isMainFrame && !e.isSameDocument && write(`navigation ${e.url}`));
      };
      BrowserWindow.getAllWindows().forEach(watch);
      app.on('browser-window-created', (_e, win) => watch(win));
      app.on('before-quit', () => write('before-quit'));
    }, [events, name] as const);
  }
  let header: string[] | undefined;
  let steps = 0;
  const start = Date.now();
  const sample = async () => {
    const row: Record<string, number> = { minute: Math.round((Date.now() - start) / 6_000) / 10, steps };
    for (const w of windows) Object.assign(row, await windowNumbers(w));
    Object.assign(row, await hostNumbers(host!));
    if (!header) {
      header = Object.keys(row);
      writeFileSync(out!, header.join('\t') + '\n');
    }
    appendFileSync(out!, header.map((k) => row[k]).join('\t') + '\n');
  };

  // One round of the running order, a step each STEP_MS: Bo picks a slide and blacks the screen, Anna goes on.
  const round: (() => Promise<unknown>)[] = [
    async () => {
      await pickItem(page, 'Morgonpsalm');
      await page.getByRole('button', { name: 'Morgonpsalm 1' }).click();
      await expect(projector.getByTestId('slide-text')).toHaveText('Morgon ett');
    },
    () => ctrl.getByRole('button', { name: 'Morgonpsalm 2' }).click(),
    () => ctrl.getByRole('button', { name: 'Släck' }).click(),
    async () => {
      await page.getByRole('button', { name: 'Morgonpsalm 3' }).click();
      await expect(tv.getByTestId('slide-text')).toHaveText('Morgon tre', { timeout: 5_000 });
    },
    () => page.keyboard.press('PageDown'), // the picture
    () => page.keyboard.press('PageDown'), // the video
    () => page.keyboard.press('PageDown'), // the slideshow
    () => page.keyboard.press('PageDown'), // Kvällspsalm 1
    async () => {
      await page.keyboard.press('PageDown');
      await expect(projector.getByTestId('slide-text')).toHaveText('Kväll två');
    },
  ];

  await sample();
  const end = start + minutes * 60_000;
  let next = start + every * 60_000;
  while (Date.now() < end) {
    const due = Date.now() + STEP_MS;
    await round[steps % round.length]!();
    steps++;
    await page.waitForTimeout(Math.max(0, due - Date.now())); // the pace of a Sunday: a slide every few seconds
    if (Date.now() >= next) {
      await sample();
      next += every * 60_000;
    }
  }
  await sample();
  expect(host.events.filter((e) => e.event === 'blocked-request')).toEqual([]);
});
