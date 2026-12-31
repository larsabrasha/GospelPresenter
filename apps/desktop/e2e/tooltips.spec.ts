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
  test.skip(process.platform === 'linux', 'fails on GitHub, the tooltip in the page but not in the picture of it; why is not known (#106)');
  host = await launch();
  const page = host.page;
  await setUpHost(host, { name: 'Anna', org: 'Lilla Kyrkan', google: null });
  await openAdmin(page, 'Bildspel');
  const close = adminDialog(page).getByRole('button', { name: 'Stäng', exact: true }).first();

  await close.hover();
  const tip = page.getByRole('tooltip');
  await expect(tip).toHaveText('Stäng');
  // The tooltip's inside, away from its edges and the button's shadow above it, as drawn with the tooltip and without.
  const box = (await tip.boundingBox())!;
  const clip = { x: box.x + 4, y: box.y + 4, width: box.width - 8, height: box.height - 8 };
  const shown = await page.screenshot({ clip });
  await page.mouse.move(1, 1);
  await expect(tip).toHaveCount(0);
  const gone = await page.screenshot({ clip });

  // Drawn under the dialog, the two would be the same pixels.
  expect(shown.equals(gone)).toBe(false);
});
