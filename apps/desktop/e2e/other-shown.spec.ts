// While another presentation is shown by this browser, Starta presentation is not offered: in its place the page says
// which one is shown, a link to it, where Avsluta is (issue 170, LIVE-R85). Behind a new feature's name
// (docs/new-features.md), so with it off the page is as before.
import { chromium, expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { type Desktop, launch, MUTED } from './apps.ts';
import { checkAccessibility, closeAdmin, createPresentation, editInfo, endPresentation, fromInfo, openAdmin, openPresentations, pair, setUpHost, startPage, startRow, superMode } from './flows.ts';

let host: Desktop | undefined;
let browser: Browser | undefined;
test.afterEach(async () => {
  await browser?.close();
  await host?.app.close();
  host = undefined;
  browser = undefined;
});

const PHONE = { width: 390, height: 844 };
const LONG = 'Julkonsert med barnkören, ungdomskören och storbandet';

const start = (page: Page) => page.getByRole('button', { name: 'Starta presentation' });
/** The line in Starta's place, whatever it names. */
const line = (page: Page) => page.getByRole('link', { name: /^En annan presentation visas/ });

/** A browser with a tab at Torsdag, which is not shown, and one that presents `shown`. */
async function twoTabs({ shown = 'Söndag', viewport, env }: { shown?: string; viewport?: typeof PHONE; env?: Record<string, string> } = {}): Promise<{ context: BrowserContext; presenting: Page; waiting: Page }> {
  host = await launch({ env });
  await setUpHost(host);
  await createPresentation(host.page, 'Torsdag');
  const torsdag = host.page.url();
  await createPresentation(host.page, shown);
  const shownAt = host.page.url();
  browser = await chromium.launch({ args: MUTED });
  const context = await browser.newContext({ locale: 'sv-SE', viewport });
  const presenting = await context.newPage();
  await presenting.goto(host.base);
  await pair(host.page, presenting, 'Datorn');
  await expect(startPage(presenting)).toBeVisible();
  await closeAdmin(host.page);
  await presenting.goto(shownAt);
  const waiting = await context.newPage();
  await waiting.goto(torsdag);
  await expect(start(waiting)).toBeVisible();
  await start(presenting).click();
  await expect(start(waiting)).toHaveCount(0);
  return { context, presenting, waiting };
}

/** Marks the page, to see afterwards that it was not loaded again. */
const mark = (page: Page) => page.evaluate(() => void ((window as { notReloaded?: boolean }).notReloaded = true));
const notReloaded = (page: Page) => page.evaluate(() => (window as { notReloaded?: boolean }).notReloaded === true);

test('the line names the presentation another tab shows, and Starta comes back in every tab once it is ended there', async () => {
  const { context, presenting, waiting } = await twoTabs();
  const third = await context.newPage();
  await third.goto(waiting.url());
  await expect(line(waiting)).toHaveAccessibleName('En annan presentation visas Söndag');
  await expect(line(third)).toHaveAccessibleName('En annan presentation visas Söndag');
  await mark(waiting);
  await mark(third);

  await endPresentation(presenting);

  for (const page of [waiting, third]) {
    await expect(start(page)).toBeVisible();
    await expect(line(page)).toHaveCount(0);
    expect(await notReloaded(page)).toBe(true);
  }
});

test('the line leads to the presentation shown, which goes on until Avsluta is chosen there', async () => {
  const { presenting, waiting } = await twoTabs();

  await line(waiting).click();

  await expect(waiting.getByRole('heading', { name: 'Söndag', exact: true })).toBeVisible();
  await expect(waiting.getByTestId('live-panel')).toBeVisible();
  await expect(presenting.getByTestId('live-panel')).toBeVisible();
  await endPresentation(waiting);
  await waiting.goBack();
  await expect(waiting.getByRole('heading', { name: 'Torsdag', exact: true })).toBeVisible();
  await expect(start(waiting)).toBeVisible();
});

test('the line follows a new name given on another device', async () => {
  const { waiting } = await twoTabs();
  await expect(line(waiting)).toHaveAccessibleName('En annan presentation visas Söndag');

  const name = (await editInfo(host!.page)).getByRole('textbox', { name: 'Namn' });
  await name.fill('Påskdagen');
  await name.blur();

  await expect(line(waiting)).toHaveAccessibleName('En annan presentation visas Påskdagen');
});

test('the line names the next presentation shown', async () => {
  const { presenting, waiting } = await twoTabs();
  await createPresentation(host!.page, 'Fredag');
  await endPresentation(presenting);
  await openPresentations(presenting);
  await (await startRow(presenting, 'Fredag')).click();
  await start(presenting).click();

  await expect(line(waiting)).toHaveAccessibleName('En annan presentation visas Fredag');
});

test('on a phone the line stands under the bar, a long name cut short within the screen', async () => {
  const { waiting } = await twoTabs({ shown: LONG, viewport: PHONE });

  await expect(line(waiting)).toHaveAccessibleName(`En annan presentation visas ${LONG}`);
  const box = (await line(waiting).boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(PHONE.width);
  expect(box.height).toBeGreaterThanOrEqual(44);
  await line(waiting).click();
  await expect(waiting.getByRole('button', { name: 'Avsluta presentation' })).toBeVisible();
});

test('the line is readable and named for a screen reader, light and dark, on a computer and a phone', async () => {
  const { waiting } = await twoTabs({ shown: LONG });
  await expect(line(waiting)).toBeVisible();

  await checkAccessibility(waiting, 'the line of another presentation shown', '[data-testid="other-shown"]');
});

test('without a network the line still comes and goes', async () => {
  const { context, presenting, waiting } = await twoTabs();
  await expect(line(waiting)).toBeVisible();
  await context.setOffline(true);

  await endPresentation(presenting);
  await expect(start(waiting)).toBeVisible();
  await start(presenting).click();

  await expect(line(waiting)).toHaveAccessibleName('En annan presentation visas Söndag');
});

test('a presentation put in the trash while it is shown can still be ended, from the page the line leads to', async () => {
  const { presenting, waiting } = await twoTabs();
  await fromInfo(host!.page, 'Radera presentation');
  await host!.page.getByRole('dialog', { name: 'Radera' }).getByRole('button', { name: 'Radera', exact: true }).click();
  await expect(presenting.getByText('Presentationen hittades inte')).toBeVisible();

  await line(waiting).click();
  await expect(waiting.getByText('Presentationen hittades inte')).toBeVisible();
  await waiting.getByRole('button', { name: 'Avsluta presentation' }).click();
  await waiting.getByRole('dialog', { name: 'Avsluta presentation' }).getByRole('button', { name: 'Avsluta presentation' }).click();

  await expect(waiting.getByRole('button', { name: 'Avsluta presentation' })).toHaveCount(0);
  await waiting.goBack();
  await expect(start(waiting)).toBeVisible();
});

test('a presentation this device does not have is told of without a name, and can be ended', async () => {
  const { presenting, waiting } = await twoTabs();
  // As another window that shows one not synced here yet, or deleted for good.
  await presenting.evaluate(() => {
    const key = Object.keys(sessionStorage).find((k) => /^gp\.live:[^:]+$/.test(k))!;
    const pointer = JSON.parse(sessionStorage.getItem(key)!) as { rev: number };
    new BroadcastChannel(key.replace('gp.live', 'gp-live')).postMessage({ type: 'pointer', pointer: { ...pointer, presentationId: crypto.randomUUID(), rev: pointer.rev + 1 } });
  });

  await expect(line(waiting)).toHaveAccessibleName('En annan presentation visas');
  await line(waiting).click();
  await waiting.getByRole('button', { name: 'Avsluta presentation' }).click();
  await waiting.getByRole('dialog', { name: 'Avsluta presentation' }).getByRole('button', { name: 'Avsluta presentation' }).click();
  await waiting.goBack();

  await expect(start(waiting)).toBeVisible();
});

test('what is shown in one organisation is not named in another, where Starta is offered', async () => {
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await createPresentation(page, 'Söndag');
  await start(page).click();
  await expect(page.getByTestId('live-panel')).toBeVisible();
  await openPresentations(page);
  await superMode(page);
  await openAdmin(page, 'Alla organisationer');
  await page.getByRole('button', { name: 'Skapa', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Skapa organisation' });
  await dialog.getByLabel('Namn').fill('Annexet');
  await dialog.getByRole('button', { name: 'Skapa', exact: true }).click();
  await expect(page.getByTestId('me')).toHaveAttribute('aria-label', 'Anna · Annexet');
  await closeAdmin(page);

  await createPresentation(page, 'Torsdag');

  await expect(start(page)).toBeVisible();
  await expect(line(page)).toHaveCount(0);
});

test('with the new features off the page has neither Starta nor the line, as before', async () => {
  const { waiting } = await twoTabs({ env: { GP_NEW_FEATURES: 'off' } });
  await waiting.reload();
  await expect(waiting.getByRole('heading', { name: 'Torsdag', exact: true })).toBeVisible();
  const answered = waiting.waitForResponse('**/api/auth/state');
  await waiting.evaluate(() => dispatchEvent(new Event('online'))); // asks the server for the new features again
  await answered;

  await expect(start(waiting)).toHaveCount(0);
  await expect(line(waiting)).toHaveCount(0);
});
