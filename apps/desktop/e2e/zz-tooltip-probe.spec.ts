// A measurement for #106, taken out again once it has run on GitHub: what takes the tooltip away on Linux when a picture
// of it is taken. It fails nothing; what it saw is printed in the run's log.
import { expect, test } from '@playwright/test';
import { launch, type Desktop } from './apps.ts';
import { adminDialog, openAdmin, setUpHost } from './flows.ts';

let host: Desktop | undefined;
test.afterEach(async () => {
  await host?.app.close();
  host = undefined;
});

type Probe = { probe: string[] };

test('what a picture does to the tooltip under the mouse', async () => {
  host = await launch();
  const { app, page } = host;
  await setUpHost(host, { name: 'Anna', org: 'Lilla Kyrkan', google: null });
  await openAdmin(page, 'Bildspel');
  const close = adminDialog(page).getByRole('button', { name: 'Stäng', exact: true }).first();
  const tip = page.getByRole('tooltip');

  // What the page is told, and what the window is told by the system (the test's own mouse goes past the window).
  await page.evaluate(() => {
    const log: string[] = [];
    (window as unknown as Probe).probe = log;
    const note = (what: string) => log.push(`${Date.now() % 100_000} ${what}`);
    document.documentElement.addEventListener('pointerleave', (e) => note(`pointerleave ${e.clientX},${e.clientY} trusted=${e.isTrusted}`));
    document.addEventListener('pointerover', (e) => note(`pointerover ${e.clientX},${e.clientY} ${(e.target as Element).tagName}`), true);
    for (const type of ['blur', 'focus', 'resize']) addEventListener(type, (e) => e.target === window && note(`${type} ${innerWidth}x${innerHeight}`));
    addEventListener('scroll', (e) => note(`scroll ${(e.target as Element).tagName ?? 'document'}`), true);
    new MutationObserver((all) => {
      for (const m of all) {
        for (const n of m.addedNodes) if ((n as Element).role === 'tooltip') note('tooltip shown');
        for (const n of m.removedNodes) if ((n as Element).role === 'tooltip') note('tooltip gone');
      }
    }).observe(document.body, { childList: true });
  });
  await app.evaluate(({ BrowserWindow }) => {
    const log: string[] = [];
    (globalThis as unknown as Probe).probe = log;
    BrowserWindow.getAllWindows()[0]!.webContents.on('input-event', (_e, input) => {
      const at = input as { x?: number; y?: number };
      log.push(`${Date.now() % 100_000} system ${input.type} ${at.x},${at.y}`);
    });
  });
  const where = await app.evaluate(({ BrowserWindow, screen }) => ({
    windows: BrowserWindow.getAllWindows().map((w) => ({ bounds: w.getContentBounds(), visible: w.isVisible(), focused: w.isFocused() })),
    cursor: screen.getCursorScreenPoint(),
  }));
  console.log('PROBE', JSON.stringify(where), JSON.stringify(await page.evaluate(() => ({ w: innerWidth, h: innerHeight, dpr: devicePixelRatio }))));

  type Box = { x: number; y: number; width: number; height: number };
  const ways: [string, (clip: Box) => Promise<unknown>][] = [
    ['no picture', async () => undefined],
    ['a picture of the tooltip', (clip) => page.screenshot({ clip })],
    ['a picture of the window', () => page.screenshot()],
    ['a picture of the tooltip, again', (clip) => page.screenshot({ clip })],
    ['the window with and without the tooltip', async () => {
      const shown = await page.screenshot();
      const hidden = await page.screenshot({ style: '[role=tooltip] { visibility: hidden }' });
      return `differ=${!shown.equals(hidden)}`;
    }],
  ];
  for (let round = 1; round <= 3; round++)
    for (const [name, take] of ways) {
      await expect(async () => {
        await page.mouse.move(1, 1);
        await close.hover();
        await expect(tip).toHaveText('Stäng', { timeout: 1500 });
      }).toPass({ timeout: 15_000 });
      const b = (await tip.boundingBox())!;
      await page.evaluate(() => void ((window as unknown as Probe).probe.length = 0));
      await app.evaluate(() => void ((globalThis as unknown as Probe).probe.length = 0));
      const before = Date.now() % 100_000;
      const got = await take({ x: b.x + 4, y: b.y + 4, width: b.width - 8, height: b.height - 8 });
      const after = Date.now() % 100_000;
      await page.waitForTimeout(300); // what comes late is to be seen too
      const left = await tip.count();
      const inPage = await page.evaluate(() => (window as unknown as Probe).probe);
      const inWindow = await app.evaluate(() => (globalThis as unknown as Probe).probe);
      console.log('PROBE', round, name, JSON.stringify({ tooltipLeft: left, before, after, got: typeof got === 'string' ? got : undefined, inPage, inWindow }));
    }
});
