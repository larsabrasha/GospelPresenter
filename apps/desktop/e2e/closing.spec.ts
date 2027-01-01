// What was typed or changed last is there again after the window is closed, the app quit or the page left at once
// (issue 150; docs/desktop-app.md, "Closing"; spec 06 DESK-R18), and the app always closes.
import { chromium, expect, test, type Browser, type Page } from '@playwright/test';
import { launch, MUTED, type Desktop } from './apps.ts';
import { addSongs, addToSlide, createPresentation, createSong, nameNew, openAdmin, pair, setUpHost } from './flows.ts';

let host: Desktop | undefined;
let second: Desktop | undefined;
let browser: Browser | undefined;
test.afterEach(async () => {
  await browser?.close();
  await second?.app.close();
  await host?.app.close();
  host = second = browser = undefined;
});

const SONG = 'Blott en dag';
const author = (page: Page) => page.getByLabel('Upphovspersoner');

/** A host with a song's page open, everything about it saved. */
async function hostWithSong(): Promise<Desktop> {
  const d = await launch();
  await setUpHost(d);
  await createSong(d.page, SONG, [['Verse 1', 'Blott en dag']]);
  await expect(d.page.getByTestId('saved')).toBeVisible();
  return d;
}

/** Closes the main window or quits, as its button and Cmd+Q do; `exited` once the app is gone. */
async function leave(d: Desktop, how: 'close' | 'quit'): Promise<{ exited: Promise<number> }> {
  const from = Date.now();
  const exited = new Promise<number>((resolve) => d.app.process().once('exit', () => resolve(Date.now() - from)));
  await d.app
    .evaluate(({ app, BrowserWindow }, quit) => {
      // Once this answer is out, as the app may be gone before it otherwise.
      setImmediate(() => (quit ? app.quit() : BrowserWindow.getAllWindows().find((w) => !w.webContents.getURL().includes('/output'))!.close()));
    }, how === 'quit')
    .catch(() => undefined);
  return { exited };
}

/** The app started again on the same data, at the page it was on. */
async function startAgain(d: Desktop, server?: string): Promise<Desktop> {
  const url = d.page.url();
  const again = await launch({ dataDir: d.dataDir, port: d.port, server });
  await again.page.goto(url);
  return again;
}

/** The page's changes never reach the server, which answers nothing: as with no network, or a server in trouble. */
const cutSync = (d: Desktop) => d.app.context().route('**/api/sync/push', (r) => r.abort());

/** Has the question "Allt är inte sparat" wait for `answer` rather than show; the questions asked are counted. */
async function takeQuestions(d: Desktop) {
  type Asked = { gpAsked?: number; gpAnswer?: (response: number) => void };
  await d.app.evaluate(({ dialog }) => {
    const g = globalThis as Asked;
    g.gpAsked = 0;
    dialog.showMessageBox = (() => {
      g.gpAsked!++;
      return new Promise((resolve) => (g.gpAnswer = (response) => resolve({ response, checkboxChecked: false })));
    }) as unknown as typeof dialog.showMessageBox;
  });
  return {
    asked: () => d.app.evaluate(() => (globalThis as Asked).gpAsked),
    answer: (choice: 'Fortsätt redigera' | 'Stäng ändå') => d.app.evaluate((_, n) => (globalThis as Asked).gpAnswer!(n), choice === 'Stäng ändå' ? 1 : 0).catch(() => undefined),
  };
}

for (const how of ['close', 'quit'] as const)
  test(`text typed in the host's window is kept when the app ${how === 'quit' ? 'quits' : 'is closed'} at once`, async () => {
    host = await hostWithSong();
    await author(host.page).fill('Lina Sandell');

    const { exited } = await leave(host, how);
    await exited;

    host = await startAgain(host);
    await expect(author(host.page)).toHaveValue('Lina Sandell');
  });

test('text typed on a computer whose server does not answer is kept when the window is closed at once', async () => {
  host = await hostWithSong();
  second = await launch({ server: host.base });
  await pair(host.page, second.page, 'Andra datorn');
  await openAdmin(second.page, 'Sånger');
  await second.page.getByRole('link', { name: SONG }).click();
  await cutSync(second);
  await author(second.page).fill('Lina Sandell');

  const { exited } = await leave(second, 'close');
  await exited;

  // Kept in the computer's own file, so there was nothing to ask about; the server never had it.
  expect(second.events.find((e) => e.event === 'closing')).toMatchObject({ answer: 'saved' });
  second = await startAgain(second, host.base);
  await expect(author(second.page)).toHaveValue('Lina Sandell');
});

test('a slideshow and a theme changed just before the window is closed are kept', async () => {
  // Arrange: a slideshow with a rectangle on it, half a second before it would save.
  host = await launch();
  await setUpHost(host);
  await openAdmin(host.page, 'Bildspel');
  await host.page.getByRole('button', { name: /^(Nytt bildspel|Gör ett bildspel)$/ }).click();
  await nameNew(host.page, 'Kollekt');
  await expect(host.page.getByTestId('saved')).toHaveCount(0, { timeout: 5_000 });
  await addToSlide(host.page, 'Rektangel');

  // Act
  await (await leave(host, 'close')).exited;
  host = await startAgain(host);

  // Assert
  await expect(host.page.getByTestId('slide-canvas').locator('[data-element]')).toHaveCount(1);

  // Arrange: a theme the same.
  await openAdmin(host.page, 'Teman');
  await host.page.getByRole('button', { name: 'Nytt tema' }).click();
  await nameNew(host.page, 'Söndag');
  const text = (d: Desktop) => d.page.getByTestId('theme-canvas').getByTestId('slide-text');
  await text(host).click();
  const capitals = host.page.getByRole('switch', { name: 'Versaler' }).filter({ visible: true });
  if (!(await capitals.count())) await host.page.getByRole('button', { name: 'Format', exact: true }).click();
  await capitals.click();

  // Act
  await (await leave(host, 'close')).exited;
  host = await startAgain(host);

  // Assert
  await expect(text(host)).toHaveCSS('text-transform', 'uppercase');
});

test('with text that cannot be saved the app asks: Fortsätt redigera keeps it and its output, Stäng ändå closes', async () => {
  // Arrange: presenting on an output, then a text the server does not take.
  host = await hostWithSong();
  const page = host.page;
  const song = page.url();
  await createPresentation(page, 'Söndag');
  await addSongs(page, [SONG]);
  await page.getByRole('button', { name: 'Starta presentation' }).click();
  const [output] = await Promise.all([host.app.waitForEvent('window'), page.getByRole('checkbox', { name: 'Annan skärm' }).check()]);
  await output.getByTestId('output').waitFor();
  await openAdmin(page, 'Sånger');
  await page.getByRole('link', { name: SONG }).click();
  expect(page.url()).toBe(song);
  await cutSync(host);
  await author(page).fill('Lina Sandell');
  const questions = await takeQuestions(host);

  // Act
  const { exited } = await leave(host, 'quit');
  await expect.poll(questions.asked).toBe(1);

  // Assert: the output shows on while it asks, and after.
  expect(output.isClosed()).toBe(false);
  await questions.answer('Fortsätt redigera');
  await expect(author(page)).toHaveValue('Lina Sandell');
  expect(output.isClosed()).toBe(false);

  // Act: asked again at the next try.
  await leave(host, 'close');
  await expect.poll(questions.asked).toBe(2);
  await questions.answer('Stäng ändå');

  // Assert
  await exited;
});

test('the computer being turned off closes the app without a question, though text could not be saved', async () => {
  host = await hostWithSong();
  await cutSync(host);
  await author(host.page).fill('Lina Sandell');
  const questions = await takeQuestions(host);
  await host.app.evaluate(({ powerMonitor }) => void powerMonitor.emit('shutdown', { preventDefault() {} }));
  expect(await questions.asked()).toBe(0);

  const { exited } = await leave(host, 'quit');

  // The page's 2 s for saving, and some for the app to go.
  expect(await exited).toBeLessThan(6_000);
});

for (const how of ['close', 'quit'] as const)
  test(`a page that hangs does not keep the app from ${how === 'quit' ? 'quitting' : 'closing'}`, async () => {
    host = await hostWithSong();
    void host.page.evaluate(() => { for (;;); }).catch(() => undefined);

    const { exited } = await leave(host, how);

    // closing.ts waits 3 s for an answer.
    expect(await exited).toBeLessThan(7_000);
  });

test('with nothing to save the app closes at once', async () => {
  host = await hostWithSong();

  const { exited } = await leave(host, 'close');

  expect(await exited).toBeLessThan(2_000);
  expect(host.events.find((e) => e.event === 'closing')).toMatchObject({ answer: 'saved' });
});

test('the app loading its page again, for a language chosen, waits for a change on its way to the server', async () => {
  host = await hostWithSong();
  const page = host.page;
  const song = page.url();
  await host.app.context().route('**/api/sync/push', async (r) => {
    await new Promise((resolve) => setTimeout(resolve, 1_500)); // a server that takes its time
    await r.continue().catch(() => undefined);
  });
  await author(page).fill('Lina Sandell');
  await openAdmin(page, 'Mina inställningar');

  await page.getByRole('combobox', { name: 'Språk' }).selectOption({ label: 'English' });

  await expect(page.getByRole('heading', { name: 'My settings' })).toBeVisible();
  await page.goto(song);
  await expect(page.getByLabel('Authors')).toHaveValue('Lina Sandell');
});

test('a browser tab closed just after typing asks first, and has saved meanwhile; with nothing to save it asks nothing', async () => {
  host = await hostWithSong();
  browser = await chromium.launch({ args: MUTED });
  const context = await browser.newContext();
  const tab = await context.newPage();
  await tab.goto(`${host.base}/songs`);
  await pair(host.page, tab, 'Fliken');
  await openAdmin(tab, 'Sånger');
  await tab.getByRole('link', { name: SONG }).click();
  await author(tab).fill('Lina Sandell');

  // Act: closed, and the question answered with Avbryt.
  const asked = tab.waitForEvent('dialog');
  await tab.close({ runBeforeUnload: true });
  const question = await asked;
  expect(question.type()).toBe('beforeunload');
  await question.dismiss();

  // Assert: saved though nothing more was done, so the tab now closes without a word.
  await openAdmin(host.page, 'Sånger');
  await host.page.getByRole('link', { name: SONG }).click();
  await expect(author(host.page)).toHaveValue('Lina Sandell');
  const questions: string[] = [];
  tab.on('dialog', (d) => {
    questions.push(d.type());
    void d.accept();
  });
  const closed = tab.waitForEvent('close');
  await tab.close({ runBeforeUnload: true });
  await closed;
  expect(questions).toEqual([]);
});
