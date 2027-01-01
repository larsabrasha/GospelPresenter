// The menu bar (apps/desktop/src/menu.ts): its choices do what the page's own keys do, and Inställningar… opens the dialog.
import { expect, test, type Page } from '@playwright/test';
import { launch, type Desktop } from './apps.ts';
import { addSongs, adminDialog, createPresentation, createSong, setUpHost } from './flows.ts';

let host: Desktop | undefined;
test.afterEach(async () => {
  await host?.app.close();
  host = undefined;
});

/** Clicks a choice of the app's menu bar, found by its id. */
async function choose(app: Desktop['app'], id: string) {
  await app.evaluate(({ Menu }, menuId) => Menu.getApplicationMenu()?.getMenuItemById(menuId)?.click(), id);
}

/** A host presenting Sång A, its first slide on an output. */
async function presenting(): Promise<{ app: Desktop['app']; page: Page; output: Page }> {
  host = await launch();
  const { app, page } = host;
  await setUpHost(host);
  await createSong(page, 'Sång A', [
    ['Verse 1', 'A ett'],
    ['Chorus', 'A två'],
  ]);
  await createPresentation(page, 'Söndag');
  await addSongs(page, ['Sång A']);
  await page.getByRole('button', { name: 'Starta presentation' }).click();
  const [output] = await Promise.all([app.waitForEvent('window'), page.getByRole('checkbox', { name: 'Annan skärm' }).check()]);
  await output.getByTestId('output').waitFor();
  await page.getByRole('button', { name: 'Sång A 1' }).click();
  await expect(output.getByTestId('slide-text')).toHaveText('A ett');
  return { app, page, output };
}

/** From now on no request of this type whose address has `part` in it is answered, as by a server that hangs. */
const neverAnswer = (app: Desktop['app'], type: string, part: string) =>
  app.evaluate(
    ({ session }, held) =>
      session.defaultSession.webRequest.onBeforeRequest((request, answer) => {
        if (request.resourceType !== held.type || !request.url.includes(held.part)) answer({});
      }),
    { type, part },
  );

/** Waits until the app's window, not the output's, is loading its page. */
const untilLoading = (app: Desktop['app'], page: Page) =>
  expect
    .poll(() => app.evaluate(({ webContents }, url) => webContents.getAllWebContents().some((w) => w.getURL() === url && w.isLoadingMainFrame()), page.url()))
    .toBe(true);

test('the menu bar steps through the slides and blacks the output as the keys do', async () => {
  const { app, output } = await presenting();

  await choose(app, 'next-slide');
  await expect(output.getByTestId('slide-text')).toHaveText('A två');
  await choose(app, 'previous-slide');
  await expect(output.getByTestId('slide-text')).toHaveText('A ett');
  await choose(app, 'black');
  await expect(output.getByTestId('slide-text')).toHaveCount(0);
});

test('Rensa in the menu bar blacks the output while the page is reloaded from a server that does not answer', async () => {
  const { app, page, output } = await presenting();
  await neverAnswer(app, 'mainFrame', '');
  await page.evaluate(() => void setTimeout(() => location.reload(), 0)); // the page stays, and works, until an answer comes
  await untilLoading(app, page);

  await choose(app, 'black');

  await expect(output.getByTestId('slide-text')).toHaveCount(0);
});

test('Rensa in the menu bar blacks the output while the page still loads', async () => {
  const { app, page, output } = await presenting();
  await neverAnswer(app, 'image', 'never-answered');
  await page.addInitScript(() =>
    addEventListener('DOMContentLoaded', () => document.body.append(Object.assign(new Image(), { src: '/never-answered.png' }))),
  );
  await page.reload({ waitUntil: 'commit' });
  await expect(page.getByTestId('live-panel')).toBeVisible();
  await untilLoading(app, page);

  await choose(app, 'black');

  await expect(output.getByTestId('slide-text')).toHaveCount(0);
});

test('Inställningar… in the Mac’s menu opens the dialog', async () => {
  test.skip(process.platform !== 'darwin', 'Inställningar… is only in the Mac menu, src/menu.ts (#107)');
  host = await launch();
  await setUpHost(host);

  await choose(host.app, 'settings');

  await expect(adminDialog(host.page)).toBeVisible();
});
