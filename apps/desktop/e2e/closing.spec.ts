// What was typed or changed last is there again after the window is closed, the app quit or the page left at once
// (issue 150; docs/desktop-app.md, "Closing"; spec 06 DESK-R18), and the app always closes.
import { chromium, expect, test, type Browser, type Page } from '@playwright/test';
import { launch, MUTED, type Desktop } from './apps.ts';
import { addSongs, addToSlide, createPresentation, createSong, FIRST_START_MS, nameNew, newEventFrom, openAdmin, pair, setUpHost, typePastLimit } from './flows.ts';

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
  // Its data read: on a busy computer that took longer than an assertion waits.
  await again.page.getByTestId('status').waitFor({ state: 'attached', timeout: FIRST_START_MS });
  await expect(again.page.locator('.loading-line')).toHaveCount(0, { timeout: FIRST_START_MS });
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

test('text that was refused is asked about when the window is closed, and is still in its field for the one who stays', async () => {
  // Arrange: a CCLI number is at most 20 characters; past the field's own limit, the write is refused.
  host = await hostWithSong();
  const ccli = host.page.getByLabel('CCLI');
  await ccli.focus();
  await typePastLimit(ccli, '1'.repeat(21));
  await ccli.blur();
  await expect(host.page.getByRole('alert').getByText('Kunde inte spara')).toBeVisible();
  const questions = await takeQuestions(host);

  // Act
  await leave(host, 'close');
  await expect.poll(questions.asked).toBe(1);
  await questions.answer('Fortsätt redigera');

  // Assert: there, and asked about at the next try too.
  await expect(ccli).toHaveValue('1'.repeat(21));
  const { exited } = await leave(host, 'close');
  await expect.poll(questions.asked).toBe(2);
  await questions.answer('Stäng ändå');
  await exited;
});

test('a change to a slideshow that was refused is asked about when the window is closed', async () => {
  // Arrange: a text on a slide is at most 2000 characters.
  host = await launch();
  await setUpHost(host);
  await openAdmin(host.page, 'Bildspel');
  await host.page.getByRole('button', { name: /^(Nytt bildspel|Gör ett bildspel)$/ }).click();
  await nameNew(host.page, 'Kollekt');
  await addToSlide(host.page, 'Text');
  await host.page.getByTestId('slide-canvas').locator('[data-element]').dblclick();
  const text = host.page.locator('textarea[data-writing]');
  await typePastLimit(text, 'a'.repeat(2001));
  await expect(host.page.getByRole('alert').getByText('Kunde inte spara')).toBeVisible();
  const questions = await takeQuestions(host);

  // Act
  await leave(host, 'close');

  // Assert
  await expect.poll(questions.asked).toBe(1);
  await questions.answer('Stäng ändå');
});

/** A host with a new event's page open, made from Gudstjänst with its five fields. */
async function hostWithEvent(): Promise<Desktop> {
  const d = await launch();
  await setUpHost(d);
  await d.page.getByRole('button', { name: 'Ny händelse' }).first().click();
  await newEventFrom(d.page, /^Gudstjänst/);
  return d;
}

const inField = (page: Page, name: string) => page.getByRole('button', { name: `Ta bort ${name}` });

test("a name typed in an event's field and not added yet is kept when the window is closed", async () => {
  host = await hostWithEvent();
  await host.page.getByRole('combobox', { name: 'Mötesledning' }).fill('Berit Ek');

  await (await leave(host, 'close')).exited;

  host = await startAgain(host);
  await expect(inField(host.page, 'Berit Ek')).toBeVisible();
});

test("a new row's name typed on an event and not added yet is kept when the window is closed", async () => {
  host = await hostWithEvent();
  await host.page.getByRole('button', { name: 'Lägg till medverkande' }).click();
  await host.page.getByLabel('Medverkar som').fill('Kaffe');

  await (await leave(host, 'close')).exited;

  host = await startAgain(host);
  await expect(host.page.getByRole('combobox', { name: 'Kaffe' })).toBeVisible();
});

test("a name typed in an event's field and not added yet is kept when one goes back, and added once", async () => {
  host = await hostWithEvent();
  await host.page.getByRole('combobox', { name: 'Mötesledning' }).fill('Berit Ek');

  await host.page.evaluate(() => history.back());
  await expect(host.page.getByRole('combobox', { name: 'Mötesledning' })).toHaveCount(0);

  await host.page.evaluate(() => history.forward());
  await expect(inField(host.page, 'Berit Ek')).toHaveCount(1);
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

/**
 * The server takes its time with the page's changes from now on. Those before are there first: one still on its way
 * would have the next wait for it too, together longer than the page waits before it asks.
 */
async function slowSync(d: Desktop) {
  await expect(d.page.getByTestId('status')).toHaveText('Sparat på den här datorn'); // used without an account
  await d.app.context().route('**/api/sync/push', async (r) => {
    await new Promise((resolve) => setTimeout(resolve, 1_500)); // longer than a reload takes, shorter than the page waits
    await r.continue().catch(() => undefined);
  });
}

test('"Ladda om" after an unexpected error waits for a change on its way to the server', async () => {
  // On an event's page: a song's is in Inställningar's dialog, which what is under it cannot be pressed through.
  host = await hostWithEvent();
  const page = host.page;
  const description = page.getByRole('textbox', { name: 'Beskrivning' });
  const reload = page.getByRole('button', { name: 'Ladda om' });
  await slowSync(host);
  await page.evaluate(() => void setTimeout(() => { throw new Error('made by the test'); }));
  await expect(reload).toBeVisible();
  await description.fill('Kaffe efteråt');

  await reload.click();

  await expect(reload).toHaveCount(0);
  await expect(description).toHaveValue('Kaffe efteråt');
});

test('the app loading its page again, for a language chosen, waits for a change on its way to the server', async () => {
  host = await hostWithSong();
  const page = host.page;
  const song = page.url();
  await slowSync(host);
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
