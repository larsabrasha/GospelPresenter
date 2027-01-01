// The room a press has round the small buttons (issue 84, PLAT-R30): 44 points where it fits, drawn no larger, and never a
// neighbour's. Measured by what a press meets, outwards from a button's middle, on a computer and a phone.
import { expect, test, type Locator, type Page } from '@playwright/test';
import { launch, type Desktop } from './apps.ts';
import { addSongs, closeAdmin, createPresentation, createSong, openAdmin, openEventOf, openLogins, setUpHost } from './flows.ts';
import { solidPng } from './png.ts';
import { toneWav } from './wav.ts';

let host: Desktop | undefined;
test.afterEach(async () => {
  await host?.app.close();
  host = undefined;
});

const DEVICES = {
  computer: { width: 1280, height: 800, touch: false },
  phone: { width: 390, height: 844, touch: true },
  'phone lying down': { width: 844, height: 390, touch: true },
};
type Device = keyof typeof DEVICES;

/** The window as that device's: its size, and a finger or a mouse. */
async function as(page: Page, device: Device) {
  const { width, height, touch } = DEVICES[device];
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: touch, maxTouchPoints: touch ? 5 : 1 });
  await page.setViewportSize({ width, height });
  await expect.poll(() => page.evaluate(() => matchMedia('(pointer: coarse)').matches)).toBe(touch);
}

/**
 * How many points wide and high the room is that a press on `l` has, through its middle, and the buttons, links and
 * fields it takes a press from: those drawn where a press meets `l`, outside what is drawn of `l` itself.
 */
const pressed = (l: Locator) =>
  l.evaluate((el) => {
    const CONTROLS = 'a, button, input, select, textarea, [role="img"][data-no-drag]';
    const own = el.getBoundingClientRect();
    const [cx, cy] = [own.x + own.width / 2, own.y + own.height / 2];
    const meets = (x: number, y: number) => {
      const at = document.elementFromPoint(x, y);
      return !!at && (el.contains(at) || at.closest('label')?.control === el);
    };
    const reach = (dx: number, dy: number) => {
      let n = 0;
      while (n < 1500 && meets(cx + dx * (n + 0.25), cy + dy * (n + 0.25))) n += 0.5;
      return n;
    };
    /** Whether `o` would have had the press but for `el`: not one scrolled in under a bar or a foot that stays. */
    const without = (x: number, y: number, o: Element) => {
      const over = [el as HTMLElement, ...document.querySelectorAll<HTMLElement>(`label[for="${CSS.escape(el.id)}"]`)];
      for (const e of over) e.style.pointerEvents = 'none';
      const at = document.elementFromPoint(x, y);
      for (const e of over) e.style.pointerEvents = '';
      return o.contains(at);
    };
    const taken = new Set<string>();
    const drawn = (x: number, y: number) => x >= own.left && x <= own.right && y >= own.top && y <= own.bottom;
    const dialog = el.closest('dialog, [role="dialog"]'); // what is under it is not beside it
    const others = [...document.querySelectorAll<HTMLElement>(CONTROLS)].filter((o) => o !== el && !o.contains(el) && !el.contains(o) && o.closest('dialog, [role="dialog"]') === dialog);
    for (const o of others) {
      const b = o.getBoundingClientRect();
      if (b.right < own.left - 40 || b.left > own.right + 40 || b.bottom < own.top - 40 || b.top > own.bottom + 40) continue;
      for (let x = b.left + 1; x < b.right; x += 2) for (let y = b.top + 1; y < b.bottom; y += 2) if (!drawn(x, y) && meets(x, y) && without(x, y, o)) taken.add(o.getAttribute('aria-label') ?? o.textContent ?? o.tagName);
    }
    return { width: reach(-1, 0) + reach(1, 0), height: reach(0, -1) + reach(0, 1), taken: [...taken] };
  });

/** At least 44 by 44, or as much as is said to fit there; what is measured is in the message. */
async function roomy(l: Locator, where: string, { width = 44, height = 44 } = {}) {
  await l.scrollIntoViewIfNeeded();
  const r = await pressed(l);
  expect.soft(r.taken, `${where}: takes no press from a neighbour`).toEqual([]);
  expect.soft(r.width, `${where}: ${r.width} x ${r.height}, as wide as ${width}`).toBeGreaterThanOrEqual(width);
  expect.soft(r.height, `${where}: ${r.width} x ${r.height}, as high as ${height}`).toBeGreaterThanOrEqual(height);
}

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' });

/** The host set up, with Söndag of three songs, in the calendar, open. */
async function prepared(): Promise<Page> {
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  for (const name of ['Sång A', 'Sång B', 'Sång C']) await createSong(page, name, [['Verse 1', `${name} ett`]]);
  await createPresentation(page, 'Söndag', new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10));
  await addSongs(page, ['Sång A', 'Sång B', 'Sång C']);
  return page;
}

/** Select mode's own buttons: `header` is the height Markera alla and Klar have room for. */
async function markeraRoomy(page: Page, where: string, header = 44) {
  await roomy(button(page, 'Markera alla'), `${where}, Markera alla`, { height: header });
  await roomy(button(page, 'Klar'), `${where}, Klar`, { height: header });
  for (const name of ['Flytta upp', 'Flytta ned', /^Ta bort .*markerade/]) await roomy(button(page, name), `${where}, ${name}`);
}

test("Markera's buttons and the rows' Fler val have room for a press", async () => {
  const page = await prepared();
  const presentation = page.url();
  const list = page.getByRole('list', { name: 'Programpunkter' });
  const tick = async () => {
    await list.getByRole('listitem').nth(1).click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Markera' }).click();
  };

  await as(page, 'computer');
  // A row and the next are 40 apart.
  await roomy(list.getByRole('button', { name: 'Fler val för Sång B' }), "computer, a row's Fler val", { height: 40 });
  await roomy(page.locator('h3').getByRole('button', { name: /^Fler val för/ }), "computer, the heading's Fler val");
  await tick();
  await markeraRoomy(page, 'computer');

  for (const device of ['phone', 'phone lying down'] as const) {
    await page.goto(presentation);
    await as(page, device);
    await button(page, 'Mer om Sång B').click();
    await button(page, 'Markera').click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    // Lying down the page's bar is right above.
    await markeraRoomy(page, device, device === 'phone' ? 44 : 36);
  }

  await page.goto(presentation);
  await as(page, 'computer');
  await openEventOf(page);
  await roomy(list.getByRole('button', { name: 'Fler val för Sång B' }), "an event's row's Fler val");
  await tick();
  await markeraRoomy(page, 'an event');
});

test('the start page has room for a press on its small buttons and its search', async () => {
  const page = await prepared();

  for (const device of ['computer', 'phone'] as const) {
    await as(page, device);
    await page.goto(host!.base);
    await roomy(page.getByTestId('home'), `${device}, the logo`);
    await roomy(page.getByRole('link', { name: 'Presentation Söndag' }), `${device}, Presentation`);
    await roomy(page.getByRole('radio', { name: 'Lista' }), `${device}, Lista`);
    // The one in the middle, on a computer, has a neighbour at each side.
    await roomy(page.getByRole('radio', { name: 'Vecka' }), `${device}, Vecka`, { width: 40 });
    await roomy(button(page, 'Fler val'), `${device}, Fler val`);
    if (device === 'phone') await button(page, 'Sök').click();
    await roomy(page.getByRole('searchbox', { name: 'Sök', exact: true }), `${device}, the search`);
    if (device === 'phone') continue;
    await page.getByRole('radio', { name: 'Tabell' }).click();
    // A table's rows are that close.
    await roomy(page.getByRole('link', { name: 'Presentation Söndag' }), 'computer, Tabell, Presentation', { height: 36 });
    await page.getByRole('radio', { name: 'Lista' }).click();
  }
});

test('a library has room for a press on its search, its views and each Fler val', async () => {
  const page = await prepared();
  await openAdmin(page, 'Bilder');
  for (const n of [1, 2, 3]) {
    await page.getByTestId('image-file').setInputFiles({ name: `Bild ${n}.png`, mimeType: 'image/png', buffer: solidPng(160, 90, [14 * n, 165, 233]) });
    await expect(page.getByTestId('image-card').or(page.getByTestId('image-row'))).toHaveCount(n);
  }
  await closeAdmin(page);

  for (const device of ['computer', 'phone'] as const) {
    await as(page, device);
    await page.goto(`${host!.base}/admin/images`);
    for (const view of ['Lista', 'Rutnät', 'Stora']) {
      await page.getByRole('radio', { name: view }).click();
      await roomy(button(page, /^Fler val för Bild 2/), `${device}, Bilder as ${view}, Fler val`);
      await roomy(page.getByRole('radio', { name: view }), `${device}, ${view}`, { width: view === 'Rutnät' ? 40 : 44 });
    }
    // A picture's height is a part of a pixel at most widths, and so is where the room under it starts.
    for (let less = 1; less <= 12; less++) {
      const { width, height } = DEVICES[device];
      await page.setViewportSize({ width: (device === 'phone' ? width : 700) - less, height });
      for (const view of ['Rutnät', 'Stora']) {
        await page.getByRole('radio', { name: view }).click();
        await roomy(button(page, /^Fler val för Bild 2/), `${device}, ${less} narrower, ${view}, Fler val`);
      }
    }
    await as(page, device);
    await roomy(page.getByRole('searchbox', { name: 'Sök', exact: true }), `${device}, Bilder, the search`);
    await page.goto(`${host!.base}/admin/songs`);
    await roomy(button(page, 'Fler val för Sång B'), `${device}, Sånger, Fler val`);
  }
});

test("a song part's, a theme's and a file's Fler val and a login's Ta bort have room for a press", async () => {
  const page = await prepared();
  const presentation = page.url();
  await openAdmin(page, 'Ljud');
  for (const name of ['Ett.wav', 'Två.wav']) {
    await page.getByTestId('audio-file').setInputFiles({ name, mimeType: 'audio/wav', buffer: toneWav(1) });
    await expect(page.getByRole('list', { name: 'Ljud' }).getByText(name)).toBeVisible();
  }
  await closeAdmin(page);

  for (const device of ['computer', 'phone'] as const) {
    await as(page, device);
    await page.goto(presentation);
    await button(page, 'Lägg till').click();
    await page.getByRole(device === 'phone' ? 'button' : 'menuitem', { name: 'Ljud', exact: true }).click();
    await roomy(button(page, 'Fler val för Ett.wav'), `${device}, a file to add, Fler val`);
    await page.goto(`${host!.base}/admin/themes`);
    await roomy(button(page, /^Fler val för/).first(), `${device}, a theme's Fler val`);
    await page.goto(`${host!.base}/admin/songs`);
    await page.getByRole('link', { name: /Sång A/ }).first().click();
    await roomy(button(page, 'Fler val för Verse 1'), `${device}, a song part's Fler val`);
    await page.goto(host!.base);
    await openLogins(page);
    await roomy(button(page, /^Ta bort/).first(), `${device}, a login's Ta bort`);
  }
});
