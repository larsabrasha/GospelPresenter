// The app's tooltips (apps/web/src/ui/tooltips.ts): one on a button inside a modal dialog is seen over it, not drawn
// under it (2026-12-10: Inställningar's ✕ showed none).
import { expect, test } from '@playwright/test';
import { launch, type Desktop } from './apps.ts';
import { adminDialog, openAdmin, setUpHost } from './flows.ts';

let host: Desktop | undefined;
test.afterEach(async () => {
  await host?.app.close();
  host = undefined;
});

test('a tooltip on a button in Inställningar is seen over the dialog', async () => {
  // Arrange
  host = await launch();
  const page = host.page;
  await setUpHost(host, { name: 'Anna', org: 'Lilla Kyrkan', google: null });
  await openAdmin(page, 'Bildspel');
  const close = adminDialog(page).getByRole('button', { name: 'Stäng', exact: true }).first();
  const tip = page.getByRole('tooltip');

  // Act: the window as drawn without the tooltip, with it, and without it again, the mouse resting on the button all the
  // while. The first and the last are the same once the window stands still, so the tooltip alone can make the one
  // between them differ. The pictures are of the whole window: for one of a part (`clip`), Chromium makes the window's
  // view that small for a moment, and on Linux the system then says the mouse has left, which takes the tooltip away
  // before the picture (#106). The mouse is laid there again if it is lost: on GitHub the windows of two tests share a
  // screen (#120).
  const style = '[role=tooltip] { visibility: hidden }';
  let shown!: Buffer;
  let without!: Buffer;
  await expect(async () => {
    await page.mouse.move(1, 1);
    await close.hover();
    await expect(tip).toHaveText('Stäng', { timeout: 1500 });
    without = await page.screenshot({ style });
    shown = await page.screenshot();
    expect(without.equals(await page.screenshot({ style }))).toBe(true);
    expect(await tip.count()).toBe(1);
  }).toPass({ timeout: 15_000 });

  // Assert: drawn under the dialog, the two would be the same pixels.
  expect(shown.equals(without)).toBe(false);
  await page.mouse.move(1, 1);
  await expect(tip).toHaveCount(0);
});
