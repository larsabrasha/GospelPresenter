// The index along Sånger's edge on a touch screen (Lars, 2026-11-05: drag and swipe on it, as Contacts' on an iPhone):
// a finger kept on it and moved jumps the list to the letter under it, shown big beside the finger until it lets go.
import { expect, test } from '@playwright/test';
import { pro } from '../../../packages/core/test/node/pro-fixture.ts';
import { launch, type Desktop } from './apps.ts';
import { openAdmin, setUpHost } from './flows.ts';

let host: Desktop | undefined;
test.afterEach(async () => {
  await host?.app.close();
  host = undefined;
});

const LETTERS = 'ABCDEFGHIJKLMNOPRSTUVWYÅÄÖ'.split('');
const song = (name: string) => ({ name: `${name}.pro`, mimeType: 'application/octet-stream', buffer: Buffer.from(pro({ name, groups: [{ id: 'v', name: 'Verse 1', slides: [name] }] })) });
/** Three songs a letter: more than a long list draws at first (ui/growing.ts), so the last letters are not drawn yet. */
const SONGS = LETTERS.flatMap((letter) => [1, 2, 3].map((n) => song(`${letter}-sång ${n}`)));

test('a finger dragged down the index jumps Sånger to the letter under it, shown big while it is held', async () => {
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  // A phone with a finger: `(pointer: coarse)` matches, so the index shows.
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await page.setViewportSize({ width: 390, height: 844 });
  await openAdmin(page, 'Sånger');
  await page.getByTestId('pro-file').setInputFiles(SONGS);
  const index = page.getByRole('navigation', { name: 'Register' });
  await expect(index.getByRole('button')).toHaveCount(LETTERS.length);
  // Scrolled to the list's start, once nothing slides any more, the index stands at the top of the screen.
  await page.getByRole('heading', { name: 'A', exact: true }).evaluate((h) => h.scrollIntoView({ block: 'start' }));
  await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished)));
  const a = (await index.getByRole('button', { name: 'A', exact: true }).boundingBox())!;
  const m = (await index.getByRole('button', { name: 'M', exact: true }).boundingBox())!;
  expect(m.y + m.height).toBeLessThan(844);

  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(m.x + m.width / 2, m.y + m.height / 2, { steps: 8 });

  await expect(index.locator('[aria-hidden="true"]')).toHaveText('M'); // the big letter beside the finger
  const heading = page.getByRole('heading', { name: 'M', exact: true });
  // M's caption at the top, just under the search and its row, which stay there (Lars, 2026-11-06), not hidden by them.
  const bar = (await page.getByRole('button', { name: 'Välj', exact: true }).boundingBox())!;
  await expect.poll(async () => (await heading.boundingBox())!.y).toBeLessThan(bar.y + bar.height + 40);
  expect((await heading.boundingBox())!.y).toBeGreaterThanOrEqual(bar.y + bar.height);
  await page.mouse.up();
  await expect(index.locator('[aria-hidden="true"]')).toHaveCount(0);

  // A letter not drawn yet is drawn, and jumped to, at a finger put on it.
  const last = (await index.getByRole('button', { name: 'Ö', exact: true }).boundingBox())!;
  await page.mouse.move(last.x + last.width / 2, last.y + last.height / 2);
  await page.mouse.down();
  await page.mouse.up();
  await expect(page.getByRole('heading', { name: 'Ö', exact: true })).toBeInViewport();
  await expect(page.getByRole('link', { name: 'Ö-sång 3' })).toBeInViewport();
});
