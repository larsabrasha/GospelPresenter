// The computer used without an account says so, and shows the way to one (issue 153; spec 06 DESK-R19): on the start
// page, in the picture's menu and in the sync's words. Changing server never closes an output unasked.
import type { ChildProcess } from 'node:child_process';
import { createServer, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { expect, test, type Page } from '@playwright/test';
import { launch, passkeyBrowser, type Desktop } from './apps.ts';
import { addSongs, adminDialog, createPresentation, createSong, createUser, exported, openPresentations, pair, setUpHost, startPage, startRow } from './flows.ts';
import { serve, setUpAdmin } from './served.ts';

let apps: Desktop[] = [];
let server: ChildProcess | undefined;
let slow: Server | undefined;
test.afterEach(async () => {
  for (const d of apps) await d.app.close();
  server?.kill();
  slow?.closeAllConnections();
  slow?.close();
  apps = [];
  server = slow = undefined;
});

/** A computer set up without an account, its start page open; `cloud` stands in for our cloud (none answers without). */
async function computer(opts: { cloud?: string; lan?: boolean } = {}): Promise<Desktop> {
  const d = await launch({ lan: opts.lan, env: opts.cloud ? { GP_CLOUD: opts.cloud } : {} });
  apps.push(d);
  await setUpHost(d, { name: 'Anna', org: 'Lilla Kyrkan', google: null });
  await openPresentations(d.page);
  return d;
}

/** A server with sign-in, as our cloud's, set up by someone else. */
async function cloud(): Promise<string> {
  const started = await serve();
  server = started.server;
  const browser = await passkeyBrowser();
  await setUpAdmin(browser, started.url);
  await browser.close();
  return started.url;
}

const hereOnly = (page: Page) => page.getByRole('button', { name: 'Bara på den här datorn' });
const accountDialog = (page: Page) => page.getByRole('dialog', { name: 'Använd med ett konto' });
const question = (page: Page) => page.getByRole('dialog', { name: 'En presentation visas' });
const OFFLINE = 'Det går inte att nå servern. Kontrollera uppkopplingen och försök igen.';
const signInPage = (page: Page) => page.getByRole('button', { name: 'Använd utan konto' });

async function askToSignIn(page: Page) {
  await hereOnly(page).click();
  await accountDialog(page).getByRole('button', { name: 'Logga in', exact: true }).click();
}

/** Söndag presented from `d`, and the start page opened again. */
async function present(d: Desktop) {
  await createSong(d.page, 'Sång A', [['Verse 1', 'Vers ett']]);
  await createPresentation(d.page, 'Söndag');
  await addSongs(d.page, ['Sång A']);
  await d.page.getByRole('button', { name: 'Starta presentation' }).click();
  await expect(d.page.getByTestId('live-panel')).toBeVisible();
}

/** The same, shown on an output. */
async function presentOnOutput(d: Desktop) {
  await present(d);
  await Promise.all([d.app.waitForEvent('window'), d.page.getByRole('checkbox', { name: 'Annan skärm' }).check()]);
  await openPresentations(d.page);
}

/** A cloud that lets the app wait, until `refuse` answers that it is none. */
async function slowCloud() {
  const waiting: ServerResponse[] = [];
  const http = createServer((_req, res) => void waiting.push(res));
  slow = http;
  await new Promise<void>((r) => http.listen(0, '127.0.0.1', r));
  return {
    url: `http://127.0.0.1:${(http.address() as AddressInfo).port}`,
    asked: () => waiting.length,
    refuse: () => waiting.forEach((res) => res.writeHead(500).end()),
  };
}

const openOutputs = (page: Page) => page.evaluate(() => (window as unknown as { gpDesktop: { outputsOpen(): Promise<string[]> } }).gpDesktop.outputsOpen());

test('the start page, the menu and the sync say that everything is on this computer', async () => {
  const { page } = await computer();

  await expect(hereOnly(page)).toBeVisible();
  await expect(page.getByTestId('status')).toHaveText('Sparat på den här datorn', { timeout: 5_000 });
  await page.getByTestId('me').click();
  await expect(page.getByRole('menu')).toContainText('Appen körs utan konto');
  await page.getByRole('menuitem', { name: 'Använd med ett konto…' }).click();

  await expect(accountDialog(page)).toBeVisible();
  await expect(accountDialog(page).getByText('Det ligger kvar här, men syns inte när du är inloggad.')).toBeVisible();
  await expect(accountDialog(page).getByText('Mobiler och skärmar når inte den här datorn')).toHaveCount(0);
});

test('a computer that lets devices in says that they lose it', async () => {
  const { page } = await computer({ lan: true });

  await hereOnly(page).click();

  await expect(accountDialog(page).getByText('Mobiler och skärmar når inte den här datorn när du är inloggad.')).toBeVisible();
});

test('a copy to bring to the account is saved from the dialog', async () => {
  const { page } = await computer();
  await createSong(page, 'Sång A', [['Verse 1', 'Vers ett']]);
  await openPresentations(page);
  await hereOnly(page).click();

  const zip = await exported(page, 'Spara en kopia');

  // The file Importera takes (legacy-import.spec.ts), its content stored or packed.
  expect(zip.subarray(0, 2).toString()).toBe('PK');
  expect(zip.includes('songs')).toBe(true);
});

test("to the account's sign-in and back without an account, everything is still there", async () => {
  const url = await cloud();
  const { page } = await computer({ cloud: url });
  await createPresentation(page, 'Söndag');
  await openPresentations(page);

  await askToSignIn(page);
  await expect(signInPage(page)).toBeVisible();
  expect(page.url().startsWith(url)).toBe(true);
  await signInPage(page).click();

  await expect(hereOnly(page)).toBeVisible();
  await expect(await startRow(page, 'Söndag')).toBeVisible();
});

test('"Annan server…" opens the address though the computer was left signed in, and Avbryt goes back into the app', async () => {
  const url = await cloud();
  const { page } = await computer({ cloud: url });
  await askToSignIn(page);

  await page.getByRole('button', { name: 'Annan server…' }).click();

  await expect(page.getByLabel('Serverns adress')).toBeVisible();
  await page.getByRole('button', { name: 'Avbryt' }).click();
  await expect(startPage(page)).toBeVisible();
});

test('without a server that answers the dialog says so, and what is presented goes on', async () => {
  const d = await computer();
  await presentOnOutput(d);

  await askToSignIn(d.page);

  await expect(accountDialog(d.page).getByRole('alert')).toHaveText(OFFLINE);
  await expect(question(d.page)).toHaveCount(0);
  expect(await openOutputs(d.page)).toEqual(['window']);
});

test('while the app waits for the server the dialog stays, so nobody is taken from what they went back to', async () => {
  const late = await slowCloud();
  const { page } = await computer({ cloud: late.url });
  await askToSignIn(page);
  await expect.poll(late.asked).toBe(1);

  await page.keyboard.press('Escape');
  await page.mouse.click(5, 300); // the dimmed page beside the dialog

  await expect(accountDialog(page)).toBeVisible();
  await expect(accountDialog(page).getByRole('button', { name: 'Avbryt' })).toBeDisabled();
  await expect(accountDialog(page).getByRole('button', { name: 'Spara en kopia' })).toBeDisabled();

  // Once it has an answer the dialog closes as before.
  late.refuse();
  await expect(accountDialog(page).getByRole('alert')).toHaveText(OFFLINE);
  await page.keyboard.press('Escape');
  await expect(accountDialog(page)).toHaveCount(0);
});

test("while the app waits for the server the menu bar's choices open nothing to write in, and do again after", async () => {
  const late = await slowCloud();
  const d = await computer({ cloud: late.url });
  const { page } = d;
  const choose = (menu: string, choice: string) =>
    d.app.evaluate(({ Menu }, [m, c]) => Menu.getApplicationMenu()!.items.find((i) => i.label === m)!.submenu!.items.find((i) => i.label === c)!.click(), [menu, choice] as const);
  await askToSignIn(page);
  await expect.poll(late.asked).toBe(1);

  await choose('Gå', 'Sånger');
  await choose('Gå', 'Sök i allt');
  await page.keyboard.press('ControlOrMeta+k');

  // The answer comes the same way as the choices, after them: they have been heard by now.
  late.refuse();
  await expect(accountDialog(page).getByRole('alert')).toHaveText(OFFLINE);
  await expect(page.locator('dialog')).toHaveCount(1);
  await choose('Gå', 'Sånger');
  await expect(adminDialog(page)).toBeVisible();
});

test('a server gone while the question stands ends nothing: the presentation and its output go on', async () => {
  const d = await computer({ cloud: await cloud() });
  await presentOnOutput(d);
  await askToSignIn(d.page);
  await expect(question(d.page)).toBeVisible();
  const gone = new Promise((r) => server!.once('exit', r));
  server!.kill();
  await gone;

  await question(d.page).getByRole('button', { name: 'Avsluta presentationen och logga in' }).click();

  await expect(accountDialog(d.page).getByRole('alert')).toHaveText(OFFLINE);
  expect(await openOutputs(d.page)).toEqual(['window']);
  await accountDialog(d.page).getByRole('button', { name: 'Avbryt' }).click();
  await (await startRow(d.page, 'Söndag')).click();
  await expect(d.page.getByTestId('live-panel')).toBeVisible();
});

test('what is not saved is asked about once, also while presenting', async () => {
  const d = await computer({ cloud: await cloud() });
  await present(d);
  await expect(d.page.getByTestId('status')).toHaveText('Sparat på den här datorn', { timeout: 5_000 });
  await d.page.context().route('**/api/sync/push', () => {}); // never answered: what is changed now is not saved
  await createPresentation(d.page, 'Måndag');
  await openPresentations(d.page);
  // The page's own question, answered yes here: Electron shows it as a box of the system's, which no test reaches.
  const asked: string[] = [];
  await d.page.exposeFunction('gpAsked', (text: string) => void asked.push(text));
  await d.page.evaluate(() => {
    window.confirm = (text) => {
      (window as unknown as { gpAsked(text?: string): void }).gpAsked(text);
      return true;
    };
  });

  await askToSignIn(d.page);
  await question(d.page).getByRole('button', { name: 'Avsluta presentationen och logga in' }).click();

  await expect(signInPage(d.page)).toBeVisible();
  expect(asked).toEqual(['Allt är inte sparat. Det som inte är sparat försvinner. Fortsätta ändå?']);
});

test('in a window 320 px wide the long button of the question keeps the same room at both sides', async () => {
  const d = await computer({ cloud: await cloud() });
  const { page } = d;
  await present(d);
  await openPresentations(page);
  await askToSignIn(page);
  await page.setViewportSize({ width: 320, height: 700 });

  const button = (await question(page).getByRole('button', { name: 'Avsluta presentationen och logga in' }).boundingBox())!;
  const box = (await question(page).locator('[data-dialog-box]').boundingBox())!;

  const PADDING = 24;
  expect(button.x - box.x).toBeGreaterThanOrEqual(PADDING - 0.5);
  expect(box.x + box.width - (button.x + button.width)).toBeGreaterThanOrEqual(PADDING - 0.5);
});

test('while presenting it asks first: Avbryt leaves the output on, and the choice to end goes on to the sign-in', async () => {
  const url = await cloud();
  const d = await computer({ cloud: url });
  await presentOnOutput(d);

  await askToSignIn(d.page);
  await question(d.page).getByRole('button', { name: 'Avbryt' }).click();
  await expect(question(d.page)).toHaveCount(0);
  expect(await openOutputs(d.page)).toEqual(['window']);
  expect(d.page.url().startsWith(d.base)).toBe(true);

  await accountDialog(d.page).getByRole('button', { name: 'Logga in', exact: true }).click();
  await question(d.page).getByRole('button', { name: 'Avsluta presentationen och logga in' }).click();
  await expect(signInPage(d.page)).toBeVisible();
  await expect.poll(() => openOutputs(d.page)).toEqual([]);

  // Ended, not only out of sight: back on the computer nothing is presented.
  await signInPage(d.page).click();
  await (await startRow(d.page, 'Söndag')).click();
  await expect(d.page.getByRole('button', { name: 'Starta presentation' })).toBeVisible();
});

test('another device presenting through the computer is asked about too, and sees nothing new itself', async () => {
  const url = await cloud();
  const host = await computer({ cloud: url });
  await createUser(host.page, 'Bo', 'bo@example.org');
  const second = await launch({ server: host.base });
  apps.push(second);
  await pair(host.page, second.page, 'Andra datorn', 'Bo');
  await expect(second.page.getByTestId('status')).toHaveText(/^Synkad$/, { timeout: 5_000 });
  await expect(hereOnly(second.page)).toHaveCount(0);
  await second.page.getByTestId('me').click();
  await expect(second.page.getByRole('menuitem', { name: 'Logga ut' })).toBeVisible();
  await expect(second.page.getByRole('menuitem', { name: 'Använd med ett konto…' })).toHaveCount(0);
  await second.page.keyboard.press('Escape');
  await present(second);
  await openPresentations(host.page);

  await askToSignIn(host.page);

  await expect(question(host.page)).toBeVisible();
  await question(host.page).getByRole('button', { name: 'Avbryt' }).click();
  expect(host.page.url().startsWith(host.base)).toBe(true);
});

test("an output left open at a server's sign-in is not closed unasked by going back to the computer", async () => {
  const url = await cloud();
  const d = await computer({ cloud: url });
  await askToSignIn(d.page);
  await expect(signInPage(d.page)).toBeVisible();
  await Promise.all([d.app.waitForEvent('window'), d.page.evaluate(() => (window as unknown as { gpDesktop: { openOutput(t: string): void } }).gpDesktop.openOutput('window'))]);

  await signInPage(d.page).click();
  await question(d.page).getByRole('button', { name: 'Avbryt' }).click();
  expect(await openOutputs(d.page)).toEqual(['window']);
  expect(d.page.url().startsWith(url)).toBe(true);

  await signInPage(d.page).click();
  await question(d.page).getByRole('button', { name: 'Avsluta presentationen och fortsätt' }).click();
  await expect(hereOnly(d.page)).toBeVisible();
  await expect.poll(() => openOutputs(d.page)).toEqual([]);
});
