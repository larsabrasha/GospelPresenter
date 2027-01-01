// Flytta upp and Flytta ned in Markera (issue 81, PRES-R44; WCAG 2.5.7): the ticked items moved without a drag, one step a
// press, on a computer and a phone, in an event's Program and in a low window; what is shown stays shown.
import { expect, test, type Locator, type Page } from '@playwright/test';
import { launch, type Desktop } from './apps.ts';
import { addSongs, createPresentation, createSong, createUser, openEventOf, openPresentations, pair, pickItem, setUpHost, startRow } from './flows.ts';

let host: Desktop | undefined;
let second: Desktop | undefined;
test.afterEach(async () => {
  await second?.app.close();
  await host?.app.close();
  host = undefined;
  second = undefined;
});

const PHONE = { width: 390, height: 844 };
const FIVE = ['Sång A', 'Sång B', 'Sång C', 'Sång D', 'Sång E'];

const list = (page: Page) => page.getByRole('list', { name: 'Programpunkter' });
const rows = (page: Page) => list(page).getByRole('listitem');
const row = (page: Page, name: string) => list(page).getByRole('button', { name, exact: true });
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const up = (page: Page) => page.getByRole('button', { name: 'Flytta upp', exact: true });
const down = (page: Page) => page.getByRole('button', { name: 'Flytta ned', exact: true });
/** "Ta bort markerade (2)", or "Ta bort (2)" where there is no room for it, whose name says the rest after what is seen. */
const remove = (page: Page, n = '\\d') => page.getByRole('button', { name: new RegExp(`^Ta bort (markerade \\(${n}\\)|\\(${n}\\) markerade)$`) });
const ordered = (page: Page, letters: string) => expect(rows(page)).toHaveText([...letters].map((l) => `Sång ${l}`));

/** Söndag with its songs, open on a computer. */
async function prepared(songs = FIVE, date?: string): Promise<Page> {
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  for (const name of songs) await createSong(page, name, [['Verse 1', `${name} ett`]]);
  await createPresentation(page, 'Söndag', date);
  await addSongs(page, songs);
  return page;
}

/** The same, and another device's page that has Söndag open too. */
async function preparedBesideAnother(): Promise<[Page, Page]> {
  const page = await prepared();
  await createUser(page, 'Bo', 'bo@example.com');
  second = await launch({ server: host!.base });
  const other = second.page;
  await pair(page, other, 'Andra datorn', 'Bo');
  for (const p of [page, other]) {
    await openPresentations(p);
    await (await startRow(p, 'Söndag')).click();
    await expect(rows(p)).toHaveCount(5);
  }
  return [page, other];
}

/** The window too low for the list, which scrolls. */
async function lower(page: Page) {
  await page.setViewportSize({ width: 1024, height: 260 });
  const hidden = () => list(page).evaluate((e) => e.parentElement!.scrollHeight - e.parentElement!.clientHeight);
  await expect.poll(hidden).toBeGreaterThan(40);
}

/** Markera from the first one's menu, and the others ticked. */
async function tickOnComputer(page: Page, [first, ...others]: string[]) {
  await rows(page).filter({ hasText: first! }).click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Markera' }).click();
  for (const name of others) await row(page, name).click();
}

async function tickOnPhone(page: Page, [first, ...others]: string[]) {
  await page.getByRole('button', { name: `Mer om ${first}` }).click();
  await page.getByRole('button', { name: 'Markera', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  for (const name of others) await row(page, name).click();
}

/** Whole in the window, and a press in its middle meets it and not what is over it; one dimmed too, which a trial click refuses. */
async function reached(l: Locator) {
  await expect(l).toBeInViewport({ ratio: 0.97 });
  const met = await l.evaluate((el) => {
    const b = el.getBoundingClientRect();
    return el.contains(document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2));
  });
  expect(met, String(l)).toBe(true);
}

async function footReached(page: Page) {
  for (const l of [up(page), down(page), remove(page)]) await reached(l);
}

test('one ticked item moves a step a press, and stays ticked with the focus on the button', async () => {
  const page = await prepared();
  await tickOnComputer(page, ['Sång D']);

  await up(page).click();
  await ordered(page, 'ABDCE');
  await page.keyboard.press('Enter');
  await ordered(page, 'ADBCE');

  await expect(up(page)).toBeFocused();
  await expect(row(page, 'Sång D')).toHaveAttribute('aria-pressed', 'true');
  await expect(remove(page, '1')).toBeVisible();
});

test('several ticked items apart from each other move a step each and keep their distance', async () => {
  const page = await prepared();
  await tickOnComputer(page, ['Sång D', 'Sång B']);

  await down(page).click();
  await ordered(page, 'ACBED');
  await up(page).click();
  await ordered(page, 'ABCDE');

  for (const name of ['Sång B', 'Sång D']) await expect(row(page, name)).toHaveAttribute('aria-pressed', 'true');
  await expect(remove(page, '2')).toBeVisible();
});

test('the first item cannot be moved up nor the last down, and the focus stays on the button', async () => {
  const page = await prepared();
  await tickOnComputer(page, ['Sång B', 'Sång D']);

  await up(page).click();
  await ordered(page, 'BADCE');
  await expect(up(page)).toHaveAttribute('aria-disabled', 'true');
  await expect(down(page)).toHaveAttribute('aria-disabled', 'false');
  await page.keyboard.press('Enter');
  await expect(up(page)).toBeFocused();
  await ordered(page, 'BADCE');

  await row(page, 'Sång B').click();
  await row(page, 'Sång E').click();
  await expect(up(page)).toHaveAttribute('aria-disabled', 'false');
  await expect(down(page)).toHaveAttribute('aria-disabled', 'true');
});

test('presses in quick succession each move the ticked items a step, in their order', async () => {
  const page = await prepared();
  await tickOnComputer(page, ['Sång D', 'Sång E']);

  await up(page).evaluate((el: HTMLButtonElement) => {
    for (let i = 0; i < 5; i++) el.click();
  });

  await ordered(page, 'DEABC');
});

test('a move is told to a screen reader with the place it came to', async () => {
  const page = await prepared();
  await tickOnComputer(page, ['Sång C']);

  await up(page).click();
  await expect(page.getByRole('status').getByText('Sång C flyttad till plats 2 av 5')).toBeAttached();
  await up(page).click();
  await expect(page.getByRole('status').getByText('Sång C flyttad till plats 1 av 5')).toBeAttached();

  await row(page, 'Sång D').click();
  await down(page).click();
  await expect(page.getByRole('status').getByText('2 objekt flyttade, det första till plats 2 av 5')).toBeAttached();
});

test('in a list longer than the window the item moved stays in view, above the buttons', async () => {
  const page = await prepared();
  await lower(page);
  await tickOnComputer(page, ['Sång A']);

  for (const order of ['BACDE', 'BCADE', 'BCDAE', 'BCDEA']) {
    await down(page).click();
    await ordered(page, order);
    await reached(row(page, 'Sång A'));
  }
  await footReached(page);
});

test('on a phone the slide shown stays shown while the items around it are moved', async () => {
  const page = await prepared();
  await page.setViewportSize(PHONE);
  await page.getByRole('button', { name: 'Starta presentation' }).click();
  await page.keyboard.press('Space');
  const picture = page.getByTestId('phone-live-picture');
  await expect(picture).toContainText('Sång A ett');
  await tickOnPhone(page, ['Sång B', 'Sång D']);

  await up(page).click();

  await ordered(page, 'BADCE');
  await expect(picture).toContainText('Sång A ett');
  await expect(rows(page).nth(1).getByTestId('live-dot')).toBeVisible();
  await footReached(page);
});

test('the list stays where another device has scrolled it while ticked items are moved', async () => {
  const [page, other] = await preparedBesideAnother();
  await pickItem(other, 'Sång E');
  await lower(other);
  await list(other).evaluate((e) => e.parentElement!.scrollTo({ top: 1000, behavior: 'instant' }));
  const top = () => row(other, 'Sång E').evaluate((e) => Math.round(e.getBoundingClientRect().top));
  const before = await top();
  // The first row whole in view there is the one a browser keeps in place by itself (scroll anchoring): moved, the
  // others went after it.
  const first = await list(other).evaluate((e) => [...e.children].find((li) => li.getBoundingClientRect().top >= e.parentElement!.getBoundingClientRect().top)!.textContent!);
  expect(['Sång B', 'Sång C', 'Sång D']).toContain(first);

  await tickOnComputer(page, [first]);
  await up(page).click();

  await expect(rows(other).filter({ hasText: first })).toHaveCount(1);
  await ordered(other, { 'Sång B': 'BACDE', 'Sång C': 'ACBDE', 'Sång D': 'ABDCE' }[first]!);
  expect(await top()).toBe(before);
  await expect(row(other, 'Sång E')).toHaveAttribute('aria-pressed', 'true');
});

test('a ticked item that another device removes is no longer counted or moved', async () => {
  const [page, other] = await preparedBesideAnother();
  await tickOnComputer(page, ['Sång A', 'Sång C']);

  await pickItem(other, 'Sång A');
  await other.keyboard.press('Delete');
  await other.getByRole('dialog', { name: 'Ta bort' }).getByRole('button', { name: 'Ta bort' }).click();

  await ordered(page, 'BCDE');
  await expect(remove(page, '1')).toBeVisible();
  await up(page).click();
  await ordered(page, 'CBDE');
});

test('320 px wide, on a phone and in a window zoomed in, every button of the foot is reached', async () => {
  const page = await prepared();
  await page.setViewportSize({ width: 320, height: 640 });
  await tickOnPhone(page, ['Sång C']);
  await footReached(page);
  expect(await remove(page).evaluate((e) => e.scrollWidth <= e.clientWidth), 'the words whole').toBe(true);

  await page.setViewportSize({ width: 320, height: 256 });
  await row(page, 'Sång C').scrollIntoViewIfNeeded();
  await up(page).click();
  await ordered(page, 'ACBDE');
  await footReached(page);
  await reached(row(page, 'Sång C'));
});

test('zoomed to 400 % no row that Tab reaches is hidden behind the foot', async () => {
  const page = await prepared();
  await page.setViewportSize({ width: 320, height: 256 });
  await tickOnPhone(page, ['Sång A']);
  await button(page, 'Klar').focus();

  for (const name of FIVE) {
    await page.keyboard.press('Tab');
    await expect(row(page, name)).toBeFocused();
    await reached(row(page, name));
  }
});

test("where Ta bort markerade has no room it is Ta bort with the trash and the number, and its name has all of it", async () => {
  const page = await prepared();
  await tickOnComputer(page, ['Sång B', 'Sång C']);

  const narrow = button(page, 'Ta bort (2) markerade');
  await expect(narrow.getByText('Ta bort (2)')).toBeVisible();
  await expect(narrow.locator('svg')).toBeVisible();
  await expect(narrow.getByText('Ta bort markerade (2)')).toBeHidden();

  await page.setViewportSize(PHONE);
  await tickOnPhone(page, ['Sång B', 'Sång C']);
  const wide = button(page, 'Ta bort markerade (2)');
  await expect(wide.getByText('Ta bort markerade (2)')).toBeVisible();
  await expect(wide.locator('svg')).toBeVisible();
});

/** Presented on a phone, Sång A's slide shown, with Sång C ticked in Markera. */
async function presentedAndTicked(): Promise<[Page, Locator]> {
  const page = await prepared();
  await page.setViewportSize(PHONE);
  await button(page, 'Starta presentation').click();
  await page.keyboard.press('Space');
  const picture = page.getByTestId('phone-live-picture');
  await expect(picture).toContainText('Sång A ett');
  await tickOnPhone(page, ['Sång C']);
  return [page, picture];
}

/** Tab from Klar, above the list, until `l` has the focus. */
async function tabTo(page: Page, l: Locator) {
  await button(page, 'Klar').focus();
  for (let i = 0; i < 20 && !(await l.evaluate((e) => e === document.activeElement)); i++) await page.keyboard.press('Tab');
  await expect(l).toBeFocused();
}

test('on a phone Space presses the button that Tab went to in Markera and leaves the slide shown', async () => {
  const [page, picture] = await presentedAndTicked();

  await tabTo(page, up(page));
  await page.keyboard.press('Space');
  await ordered(page, 'ACBDE');
  await expect(picture).toContainText('Sång A ett');

  await tabTo(page, remove(page));
  await page.keyboard.press('Space');
  await expect(page.getByRole('dialog', { name: 'Ta bort' })).toBeVisible();
  await expect(picture).toContainText('Sång A ett');
});

test("on a phone a clicker's Space shows the next slide after Ta bort and Avbryt were tapped, and removes nothing", async () => {
  const [page, picture] = await presentedAndTicked();
  await remove(page).click();
  const question = page.getByRole('dialog', { name: 'Ta bort' });
  await question.getByRole('button', { name: 'Avbryt' }).click();
  await expect(question).toHaveCount(0);

  await page.keyboard.press('Space');
  await expect(picture).toContainText('Sång B ett');
  await page.keyboard.press('Space');
  await expect(picture).toContainText('Sång C ett');

  await expect(question).toHaveCount(0);
  await ordered(page, 'ABCDE');
});

test("on a phone a clicker's Space shows the next slide after Flytta upp was tapped, and moves nothing more", async () => {
  const [page, picture] = await presentedAndTicked();
  await up(page).click();
  await ordered(page, 'ACBDE');

  await page.keyboard.press('Space');
  await expect(picture).toContainText('Sång C ett');
  await page.keyboard.press('Space');
  await expect(picture).toContainText('Sång B ett');

  await ordered(page, 'ACBDE');
});

test('on a phone Space shows the next slide in Markera when no button has the focus, nor a row tapped to tick it', async () => {
  const [page, picture] = await presentedAndTicked();

  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.keyboard.press('Space');
  await expect(picture).toContainText('Sång B ett');

  await row(page, 'Sång D').click();
  await page.keyboard.press('Space');
  await expect(picture).toContainText('Sång C ett');
  await expect(row(page, 'Sång D')).toHaveAttribute('aria-pressed', 'true');
});

test('the focus goes to what to do next when another device removes the last ticked item', async () => {
  const [page, other] = await preparedBesideAnother();
  await tickOnComputer(page, ['Sång C']);
  await tabTo(page, up(page));

  await pickItem(other, 'Sång C');
  await other.keyboard.press('Delete');
  await other.getByRole('dialog', { name: 'Ta bort' }).getByRole('button', { name: 'Ta bort' }).click();

  await ordered(page, 'ABDE');
  await expect(page.getByText('Välj objekt att flytta eller ta bort')).toBeFocused();
});

test("in an event's Program the ticked item is moved as in the presentation", async () => {
  const page = await prepared(FIVE, '2099-06-07');
  await openEventOf(page);
  await expect(rows(page)).toHaveCount(5);
  await page.setViewportSize({ width: 1024, height: 420 });
  await tickOnComputer(page, ['Sång A']);

  await down(page).click();
  await ordered(page, 'BACDE');

  await footReached(page);
  await reached(row(page, 'Sång A'));
});
