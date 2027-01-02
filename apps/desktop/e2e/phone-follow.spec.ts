// A phone's running order while presenting, as items come and go (issue 138, LIVE-R83): it goes on following the slide
// shown, goes to what was added here, and stays where it is when another device changes the running order.
import { expect, test, type Page } from '@playwright/test';
import { launch, type Desktop } from './apps.ts';
import { addSongs, allowRemote, createPresentation, createSong, createUser, dragTo, openPresentations, pair, pickItem, setUpHost, startRow } from './flows.ts';
import { link, type Link } from './network.ts';

let host: Desktop | undefined;
let second: Desktop | undefined;
let phoneNet: Link | undefined;
test.afterEach(async () => {
  await second?.app.close();
  await phoneNet?.close();
  await host?.app.close();
  host = undefined;
  second = undefined;
  phoneNet = undefined;
});

const PHONE = { width: 390, height: 844 };

const order = (page: Page) => page.getByTestId('live-order');
/** An item's row by its title, a slide by its title and number. */
const inOrder = (page: Page, name: string) => order(page).getByRole('button', { name, exact: true });
/** Seen whole; a scroll stops at a whole pixel, up to half a one short. */
const WHOLE = { ratio: 0.97 };
const inView = (page: Page, name: string) => expect(inOrder(page, name)).toBeInViewport(WHOLE);
const top = (page: Page, name: string) => inOrder(page, name).evaluate((el) => el.getBoundingClientRect().top);

/** The list has stopped scrolling: its place the same for ten frames in a row. */
const still = (page: Page) =>
  order(page).evaluate(
    (el) =>
      new Promise<void>((done) => {
        let [same, last] = [0, el.scrollTop];
        const frame = () => {
          same = el.scrollTop === last ? same + 1 : 0;
          last = el.scrollTop;
          if (same >= 10) done();
          else requestAnimationFrame(frame);
        };
        requestAnimationFrame(frame);
      }),
  );

/** Shows the next slide with the keys, as a clicker does, and waits for the list to rest. */
async function showNext(page: Page, name: string) {
  await page.keyboard.press('Space');
  await expect(inOrder(page, name)).toContainText('VISAS');
  await still(page);
}

/** Söndag with Sång A of six parts, then Sång B, C and D of `parts`, in the host's window; Ny sång is in the library. */
async function prepared(parts = 1): Promise<Page> {
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await createSong(page, 'Sång A', Array.from({ length: 6 }, (_, i): [string, string] => [`Verse ${i + 1}`, `A rad ${i + 1}`]));
  for (const name of ['Sång B', 'Sång C', 'Sång D', 'Ny sång']) await createSong(page, name, Array.from({ length: parts }, (_, i): [string, string] => [`Verse ${i + 1}`, `${name} rad ${i + 1}`]));
  await createPresentation(page, 'Söndag');
  await addSongs(page, ['Sång A', 'Sång B', 'Sång C', 'Sång D']);
  return page;
}

/** The window as a phone that presents, Sång A's first slide shown by the keys, so no item was opened by a tap. */
async function presentOnPhone(page: Page) {
  await page.setViewportSize(PHONE);
  await page.reload();
  await page.getByRole('button', { name: 'Starta presentation' }).click();
  await expect(page.getByTestId('phone-live-picture')).toBeVisible();
  await showNext(page, 'Sång A 1');
}

/** The same, with another device beside it that has Söndag open and does not control it: its page is the second. */
async function presentedBesideAnother(): Promise<[Page, Page]> {
  const page = await prepared();
  await createUser(page, 'Bo', 'bo@kyrkan.se');
  second = await launch({ server: host!.base });
  const other = second.page;
  await pair(page, other, 'Andra datorn', 'Bo');
  await openPresentations(page);
  await (await startRow(page, 'Söndag')).click();
  await presentOnPhone(page);
  // As Safari on an iPhone, which does not keep what is in view in place by itself, as Chromium does.
  await order(page).evaluate((el) => (el.style.overflowAnchor = 'none'));
  await openPresentations(other);
  await (await startRow(other, 'Söndag')).click();
  await expect(other.getByRole('list', { name: 'Programpunkter' }).getByRole('listitem')).toHaveCount(4);
  return [page, other];
}

const removal = (page: Page) => page.getByRole('dialog', { name: 'Ta bort' }).getByRole('button', { name: 'Ta bort' });

async function removeOnComputer(page: Page, name: string) {
  await pickItem(page, name);
  await page.keyboard.press('Delete');
  await removal(page).click();
}

async function addOnPhone(page: Page, name: string) {
  await page.getByTestId('phone-live').getByRole('button', { name: 'Lägg till', exact: true }).click();
  await page.getByRole('dialog', { name: 'Lägg till' }).getByRole('button', { name: 'Sång', exact: true }).click();
  const picker = page.getByRole('dialog', { name: 'Lägg till sång' });
  await picker.getByRole('list', { name: 'Sånger' }).getByRole('button', { name: new RegExp(name) }).click();
  await page.getByRole('dialog', { name, exact: true }).getByRole('button', { name: `Lägg till ${name}` }).click();
  await expect(page.getByRole('dialog', { name, exact: true })).toBeHidden();
  await picker.getByRole('button', { name: 'Stäng' }).click();
  await expect(picker).toBeHidden();
  await expect(inOrder(page, name)).toBeAttached();
  await still(page);
}

async function removeOnPhone(page: Page, name: string) {
  await page.getByRole('button', { name: `Mer om ${name}` }).click();
  await page.getByRole('button', { name: 'Ta bort', exact: true }).click();
  await removal(page).click();
  await expect(inOrder(page, name)).toHaveCount(0);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await still(page);
}

test('on a phone a song added while presenting comes into view, and what is shown stays', async () => {
  const page = await prepared();
  await presentOnPhone(page);

  await addOnPhone(page, 'Ny sång');

  await inView(page, 'Ny sång');
  await expect(inOrder(page, 'Sång A 1')).toContainText('VISAS');
  await expect(page.getByTestId('phone-live-picture')).toContainText('A rad 1');
});

test('on a phone the list follows the slide shown after a song was added', async () => {
  const page = await prepared();
  await presentOnPhone(page);
  await addOnPhone(page, 'Ny sång');

  for (const n of [2, 3, 4, 5]) await showNext(page, `Sång A ${n}`);

  await inView(page, 'Sång A 5');
});

test('on a phone the list follows the slide shown after an added song was removed', async () => {
  const page = await prepared();
  await presentOnPhone(page);
  await addOnPhone(page, 'Ny sång');
  await removeOnPhone(page, 'Ny sång');

  for (const n of [2, 3, 4, 5]) await showNext(page, `Sång A ${n}`);

  await inView(page, 'Sång A 5');
});

test('on a phone the list follows the slide shown after an item opened by a tap was removed', async () => {
  const page = await prepared();
  await presentOnPhone(page);
  await inOrder(page, 'Sång D').click();
  await removeOnPhone(page, 'Sång D');

  await showNext(page, 'Sång A 2');

  await inView(page, 'Sång A 2');
});

test('on a phone the list stays at an item opened by a tap while the slide shown changes', async () => {
  const page = await prepared();
  await presentOnPhone(page);
  await inOrder(page, 'Sång D').click();
  await inOrder(page, 'Sång D 1').scrollIntoViewIfNeeded();
  await still(page);
  const before = await top(page, 'Sång D');

  await showNext(page, 'Sång A 2');

  expect(Math.abs((await top(page, 'Sång D')) - before)).toBeLessThan(2);
});

test('on a phone Klar in Markera goes back to the slide shown, not to a song added before', async () => {
  const page = await prepared();
  await presentOnPhone(page);
  await addOnPhone(page, 'Ny sång');
  await page.getByRole('button', { name: 'Mer om Sång B' }).click();
  await page.getByRole('button', { name: 'Markera', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await page.getByRole('button', { name: 'Klar' }).click();

  await still(page);
  await inView(page, 'Sång A 1');
});

test('on a phone what the user scrolled to stays in place while another device adds, moves and removes items', async () => {
  const [page, other] = await presentedBesideAnother();
  // Every item open, so Sång A, which the changes are made beside, is above what is in view at the foot of the list.
  await page.getByRole('button', { name: 'Fäll ihop alla' }).click();
  await page.getByRole('button', { name: 'Fäll ut alla' }).click();
  await order(page).evaluate((el) => el.scrollTo({ top: el.scrollHeight, behavior: 'instant' }));
  await still(page);
  await expect(inOrder(page, 'Sång A 6')).not.toBeInViewport();
  const before = await top(page, 'Sång D');
  const moved = async () => Math.abs((await top(page, 'Sång D')) - before);
  const rows = other.getByRole('list', { name: 'Programpunkter' }).getByRole('listitem');

  await pickItem(other, 'Sång A');
  await addSongs(other, ['Ny sång']);
  await expect(inOrder(page, 'Ny sång')).toBeAttached();
  await still(page);
  expect(await moved(), 'a song added above').toBeLessThan(2);

  await dragTo(other, rows.nth(1), rows.nth(0), 'above');
  await expect(order(page).locator('section').first()).toHaveAttribute('aria-label', 'Ny sång');
  await still(page);
  expect(await moved(), 'an item moved up').toBeLessThan(2);

  await removeOnComputer(other, 'Ny sång');
  await expect(inOrder(page, 'Ny sång')).toHaveCount(0);
  await still(page);
  expect(await moved(), 'an item above removed').toBeLessThan(2);
  await expect(inOrder(page, 'Sång A 1')).toContainText('VISAS');
});

test('on a phone the slide shown stays in view when another device moves its item', async () => {
  const [page, other] = await presentedBesideAnother();
  const rows = other.getByRole('list', { name: 'Programpunkter' }).getByRole('listitem');

  await dragTo(other, rows.nth(0), rows.nth(3), 'below');
  await expect(order(page).locator('section').last()).toHaveAttribute('aria-label', 'Sång A');
  for (const n of [2, 3, 4]) await showNext(page, `Sång A ${n}`);

  await dragTo(other, rows.nth(3), rows.nth(0), 'above');

  await expect(order(page).locator('section').first()).toHaveAttribute('aria-label', 'Sång A');
  await still(page);
  await expect(inOrder(page, 'Sång A 4')).toContainText('VISAS');
  await inView(page, 'Sång A 4');
});

/**
 * A phone that controls what the host's window presents, Sång A's first slide, over a network of its own (`phoneNet`):
 * the phone's page, then the host's.
 */
async function controlledFromPhone(): Promise<[Page, Page]> {
  const page = await prepared(4);
  await createUser(page, 'Bo', 'bo@kyrkan.se');
  phoneNet = await link(host!.base);
  second = await launch({ server: phoneNet.base });
  const phone = second.page;
  await pair(page, phone, 'Telefonen', 'Bo');
  await openPresentations(page);
  await (await startRow(page, 'Söndag')).click();
  await page.getByRole('button', { name: 'Starta presentation' }).click();
  await allowRemote(page);
  await pickItem(page, 'Sång A');
  await page.getByRole('button', { name: 'Sång A 1' }).click();
  await openPresentations(phone);
  await phone.setViewportSize(PHONE);
  await phone.getByRole('link', { name: 'Ta kontroll' }).click();
  await expect(inOrder(phone, 'Sång A 1')).toContainText('VISAS');
  await order(phone).evaluate((el) => (el.style.overflowAnchor = 'none')); // as Safari, which anchors nothing by itself
  await still(phone);
  return [phone, page];
}

/** The computer shows the first slide of `song`, and the phone that controls it has it and rests. */
async function showOnComputer(computer: Page, phone: Page, song: string) {
  await pickItem(computer, song);
  await computer.getByRole('button', { name: `${song} 1` }).click();
  await expect(inOrder(phone, `${song} 1`)).toContainText('VISAS');
  await still(phone);
}

/** Scrolls the list so that `name`'s slide has its top `below` px under its item's row (above it: half hidden). */
async function placeUnderRow(page: Page, name: string, below: number) {
  await inOrder(page, name).evaluate((el, by) => {
    const list = el.closest('[data-testid="live-order"]')!;
    const row = el.closest('section')!.querySelector<HTMLElement>('[data-heading]')!;
    list.scrollBy({ top: el.getBoundingClientRect().top - list.getBoundingClientRect().top - row.offsetHeight - by, behavior: 'instant' });
  }, below);
  await still(page);
}

/** How much of a slide's top its item's row, which sticks at the list's top, lies over. */
const underRow = (page: Page, name: string) =>
  inOrder(page, name).evaluate((el) => Math.round(Math.max(0, el.closest('section')!.querySelector('[data-heading]')!.getBoundingClientRect().bottom - el.getBoundingClientRect().top)));

/** Taps a slide at its foot, where it is seen, without the test scrolling to it first. */
async function tapFoot(page: Page, name: string) {
  const box = (await inOrder(page, name).boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height - 20);
  await expect(inOrder(page, name)).toContainText('VISAS');
  await still(page);
}

test('on a phone a slide tapped in the next song stays in place as the song before it closes', async () => {
  const page = await prepared(4);
  await presentOnPhone(page);
  await order(page).evaluate((el) => (el.style.overflowAnchor = 'none')); // as Safari, which anchors nothing by itself
  await inOrder(page, 'Sång B').click();
  await placeUnderRow(page, 'Sång B 1', 20);
  const before = await top(page, 'Sång B 1');

  await tapFoot(page, 'Sång B 1');

  await expect(inOrder(page, 'Sång A 1')).toHaveCount(0);
  expect(Math.abs((await top(page, 'Sång B 1')) - before)).toBeLessThan(2);
  await inView(page, 'Sång B 1');
});

test("on a phone a slide tapped half under its song's row is shown whole", async () => {
  const page = await prepared(4);
  await presentOnPhone(page);
  await inOrder(page, 'Sång B').click();
  await placeUnderRow(page, 'Sång B 1', -60);
  expect(await underRow(page, 'Sång B 1')).toBeGreaterThan(50);

  await tapFoot(page, 'Sång B 1');

  expect(await underRow(page, 'Sång B 1')).toBe(0);
  await inView(page, 'Sång B 1');
});

test('on a phone that controls, a slide tapped in the next song stays in place, and the list rests while the shown one is in view', async () => {
  const [phone, computer] = await controlledFromPhone();
  await inOrder(phone, 'Sång B').click();
  await placeUnderRow(phone, 'Sång B 1', 20);
  const before = await top(phone, 'Sång B 1');

  await tapFoot(phone, 'Sång B 1');

  await expect(inOrder(phone, 'Sång A 1')).toHaveCount(0);
  expect(Math.abs((await top(phone, 'Sång B 1')) - before), 'tapped').toBeLessThan(2);

  await computer.keyboard.press('Space');
  await expect(inOrder(phone, 'Sång B 2')).toContainText('VISAS');
  await still(phone);
  expect(Math.abs((await top(phone, 'Sång B 1')) - before), 'the next shown from the computer').toBeLessThan(2);
});

test('on a phone that controls, a song opened and shown by a tap stays in place as the computer goes back to the one before', async () => {
  const [phone, computer] = await controlledFromPhone();
  await inOrder(phone, 'Sång B').click();
  await placeUnderRow(phone, 'Sång B 1', 20);
  await tapFoot(phone, 'Sång B 1');
  await expect(inOrder(phone, 'Sång A 1')).toHaveCount(0);
  const before = await top(phone, 'Sång B 2');

  await showOnComputer(computer, phone, 'Sång A');

  expect(Math.abs((await top(phone, 'Sång B 2')) - before)).toBeLessThan(2);
});

test('on a phone that controls, what the user scrolled to stays in place as the computer goes back, the song they opened out of view', async () => {
  const [phone, computer] = await controlledFromPhone();
  for (const song of ['Sång D', 'Sång C', 'Sång B']) await inOrder(phone, song).click();
  await placeUnderRow(phone, 'Sång B 1', 20);
  await tapFoot(phone, 'Sång B 1');
  await placeUnderRow(phone, 'Sång D 2', 20);
  await expect(inOrder(phone, 'Sång B 4')).not.toBeInViewport();
  const before = await top(phone, 'Sång D 2');

  await showOnComputer(computer, phone, 'Sång A');

  expect(Math.abs((await top(phone, 'Sång D 2')) - before)).toBeLessThan(2);
});

test('on a phone that controls in a low window, Släck stays in place as the computer goes back from a song opened and tapped', async () => {
  const [phone, computer] = await controlledFromPhone();
  await phone.setViewportSize({ width: 390, height: 340 }); // the whole page scrolls
  await inOrder(phone, 'Sång B').click();
  await inOrder(phone, 'Sång B 1').click();
  await expect(inOrder(phone, 'Sång B 1')).toContainText('VISAS');
  const black = phone.getByRole('button', { name: 'Släck' });
  await order(phone).evaluate((list) => {
    list.parentElement!.style.overflowAnchor = 'none'; // as Safari
    list.parentElement!.scrollTo({ top: 0, behavior: 'instant' });
  });
  await expect(order(phone).getByRole('region', { name: 'Sång B' })).toBeInViewport();
  const before = (await black.boundingBox())!.y;

  await showOnComputer(computer, phone, 'Sång A');

  await expect(black).toBeInViewport(WHOLE);
  expect(Math.abs((await black.boundingBox())!.y - before)).toBeLessThan(2);
});

test('on a phone the slide already shown, tapped half out of view, is shown whole', async () => {
  const page = await prepared(4);
  await presentOnPhone(page);
  await placeUnderRow(page, 'Sång A 1', -60);
  expect(await underRow(page, 'Sång A 1')).toBeGreaterThan(50);

  await tapFoot(page, 'Sång A 1');

  expect(await underRow(page, 'Sång A 1')).toBe(0);
  await inView(page, 'Sång A 1');
});

/** Taps on a phone that controls which show no other slide than before. */
const TAPS_WITHOUT_CHANGE: Record<string, (phone: Page) => Promise<void>> = {
  'on the slide already shown': (phone) => tapFoot(phone, 'Sång A 1'),
  'on the slide shown before Släck': async (phone) => {
    await phone.getByRole('button', { name: 'Släck' }).click();
    await expect(inOrder(phone, 'Sång A 1')).not.toContainText('VISAS');
    await tapFoot(phone, 'Sång A 1');
  },
  'that was never sent': async (phone) => {
    const noContact = phone.getByText('Ingen kontakt', { exact: false });
    phoneNet!.cut();
    await expect(noContact.first()).toBeVisible({ timeout: 5_000 });
    await inOrder(phone, 'Sång A 2').click();
    await expect(phone.getByText('Ändringen nådde inte skärmen.')).toBeVisible();
    phoneNet!.restore();
    await expect(noContact).toHaveCount(0, { timeout: 10_000 });
  },
};
for (const [name, tap] of Object.entries(TAPS_WITHOUT_CHANGE)) {
  test(`on a phone that controls, after a tap ${name}, a song opened stays in place as the computer shows another`, async () => {
    const [phone, computer] = await controlledFromPhone();
    await tap(phone);
    await inOrder(phone, 'Sång D').click();
    await still(phone);
    const before = await top(phone, 'Sång D');

    await showOnComputer(computer, phone, 'Sång B');

    expect(Math.abs((await top(phone, 'Sång D')) - before)).toBeLessThan(2);
  });
}

test('on a phone the list follows again after another device removed the item shown', async () => {
  const [page, other] = await presentedBesideAnother();
  await removeOnComputer(other, 'Sång A');
  await expect(inOrder(page, 'Sång A')).toHaveCount(0);
  await still(page);

  await page.keyboard.press('Space');

  await still(page);
  await expect(order(page).locator('[data-current="true"]')).toBeInViewport(WHOLE);
});
