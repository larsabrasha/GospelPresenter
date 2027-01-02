// Steps the e2e tests share, written as a user would do them.
import { AxeBuilder } from '@axe-core/playwright';
import { expect, type Locator, type Page } from '@playwright/test';
import { TestBrowser, type FakeAccount } from '../../server/test/fake-google.ts';
import { browserSignIn, fakeGoogle, type Desktop } from './apps.ts';
import { judgeAccessibility, type AxeRun } from './axe-known.ts';

/**
 * Drags `handle` with the mouse until its row is just past `target`'s middle,
 * above or below it, in small steps as a hand would.
 */
export async function dragTo(page: Page, handle: Locator, target: Locator, where: 'above' | 'below') {
  await handle.evaluate((e) => e.scrollIntoView({ block: 'center' })); // away from the edges, which scroll while dragging
  const from = (await handle.boundingBox())!;
  const to = (await target.boundingBox())!;
  const x = from.x + from.width / 2;
  await page.mouse.move(x, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(x, where === 'above' ? to.y + 2 : to.y + to.height - 2, { steps: 12 });
  await page.mouse.up();
}

/** Drops files on `target` as a file manager would: a dragover, then the drop. */
export async function dropFiles(target: Locator, files: { name: string; mimeType: string; buffer: Buffer }[]) {
  const data = await target.evaluateHandle(
    (_, list) => {
      const dt = new DataTransfer();
      for (const f of list) dt.items.add(new File([Uint8Array.from(atob(f.base64), (c) => c.charCodeAt(0))], f.name, { type: f.mimeType }));
      return dt;
    },
    files.map((f) => ({ name: f.name, mimeType: f.mimeType, base64: f.buffer.toString('base64') })),
  );
  await target.dispatchEvent('dragover', { dataTransfer: data });
  await target.dispatchEvent('drop', { dataTransfer: data });
}

/**
 * Inställningar's list, opened from the picture's menu in the bar unless Inställningar is open already; in a
 * presentation, from its bar's cog.
 */
export async function adminMenu(page: Page) {
  const menu = page.getByRole('navigation', { name: 'Administration' });
  if (await menu.isVisible()) return menu;
  const bar = page.getByTestId('presentation-bar');
  if (await bar.isVisible()) {
    await closeInfo(page);
    await bar.getByRole('link', { name: 'Inställningar', exact: true }).click();
  } else {
    // The bar's cog from a tablet's width; on a phone Inställningar is in the picture's menu (TopBar.tsx).
    // The bar first: the cog and the picture show together, so the cog's absence then means a phone.
    await expect(page.getByTestId('me')).toBeVisible();
    const cog = page.getByRole('navigation').getByRole('link', { name: 'Inställningar', exact: true }).first();
    if (await cog.isVisible()) await cog.click();
    else {
      await page.getByTestId('me').click();
      await page.getByRole('menuitem', { name: 'Inställningar', exact: true }).click();
    }
  }
  return menu;
}

/** Opens a page of Inställningar: Sånger, Bilder, Användare and the rest. */
export async function openAdmin(page: Page, name: string) {
  // One's own row has the person's name in it too, first.
  const row = name === 'Mina inställningar' ? { name: /Mina inställningar$/ } : { name, exact: true };
  await (await adminMenu(page)).getByRole('link', row).click();
}

/** Inställningar's dialog, over the page the user was on. */
export function adminDialog(page: Page) {
  return page.getByRole('dialog', { name: 'Inställningar' });
}

/** Closes Inställningar with Stäng, if it is open: back to the page under it. */
export async function closeAdmin(page: Page) {
  const dialog = adminDialog(page);
  if (!(await dialog.isVisible())) return;
  await dialog.getByRole('button', { name: 'Stäng', exact: true }).first().click();
  await expect(dialog).toHaveCount(0);
}

/**
 * A saved screen added under Lägg till enhet on Utgångar, which is open (spec 04 §7b, LIVE-R70): `tv` shows its code at
 * /display, typed here and named `name`; the TV then opens as that screen, its name on it.
 */
export async function addScreen(page: Page, tv: Page, name: string) {
  const pin = tv.getByTestId('display-pin');
  await expect(pin).toHaveText(/^\d{6}$/);
  const code = (await pin.textContent())!;
  await page.getByRole('button', { name: 'Lägg till enhet', exact: true }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Lägg till enhet' });
  // The sixth digit sends it.
  for (const [i, d] of [...code].entries()) await dialog.getByLabel(`Siffra ${i + 1}`).fill(d);
  await expect(dialog.getByText('Ansluten', { exact: true })).toBeVisible();
  await dialog.getByLabel('Namn').fill(name);
  await dialog.getByRole('button', { name: 'Klar', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(tv.getByTestId('display-idle')).toContainText(name, { timeout: 10_000 });
}

/** The start page, the presentations: the logo in the bar, or in a presentation the way back; under Inställningar when that is open. */
export async function openPresentations(page: Page) {
  await closeAdmin(page);
  // The bar's way home (TopBar.tsx), or a presentation's or a templates page's way back; either, where both show.
  await page.getByTestId('home').or(page.getByRole('link', { name: 'Tillbaka till presentationerna' })).first().click();
  await expect(startPage(page)).toBeVisible();
}

/** The start page's + (docs/planning.md, "One list"): there is one only there, under the church's name. */
export const startPage = (page: Page) => page.getByRole('button', { name: 'Ny', exact: true });

/** + on the start page, then Bara en presentation, Ny händelse's last row. */
export async function newPresentation(page: Page) {
  await startPage(page).click();
  await page.getByRole('dialog', { name: 'Ny händelse' }).getByRole('button', { name: /^Bara en presentation/ }).click();
}

/** The start page's search and its filters under it: always there on a computer, on a phone hidden until 🔍 in the capsule. */
export async function openStartSearch(page: Page) {
  const field = page.getByRole('searchbox', { name: 'Sök' });
  const button = page.getByRole('button', { name: 'Sök', exact: true });
  await expect(field.or(button)).toBeVisible();
  if (!(await field.isVisible())) await button.click();
}

/** In Ny händelse, the template or row `name` (the first step), then Skapa with its times (the second). */
export async function newEventFrom(page: Page, name: RegExp, title?: string) {
  await page.getByRole('dialog', { name: 'Ny händelse' }).getByRole('button', { name }).click();
  // The second step's title, the template's name to start with (Lars, 2026-12-07).
  if (title !== undefined) await page.getByRole('dialog').getByLabel('Titel').fill(title);
  await page.getByRole('button', { name: 'Skapa', exact: true }).click();
  // The event's page, once the sheets are gone.
  await expect(page.getByRole('dialog')).toHaveCount(0);
}

/**
 * Presses `button`, which saves Lilla Kyrkan as a zip file, and returns the zip: the file and the link that saves it are
 * caught, not followed.
 */
export async function exported(page: Page, button: 'Exportera' | 'Spara en kopia'): Promise<Buffer> {
  await page.evaluate(() => {
    const create = URL.createObjectURL.bind(URL);
    URL.createObjectURL = (blob: Blob | MediaSource) => {
      Object.assign(window, { gpSavedBlob: blob });
      return create(blob);
    };
    HTMLAnchorElement.prototype.click = function (this: HTMLAnchorElement) {
      Object.assign(window, { gpSavedName: this.download });
    };
  });
  await page.getByRole('button', { name: button, exact: true }).click();
  await expect(page.getByText('Klart. Zip-filen är sparad.')).toBeVisible({ timeout: 15_000 });
  const saved = await page.evaluate(async () => {
    const { gpSavedBlob: blob, gpSavedName: name } = window as unknown as { gpSavedBlob: Blob; gpSavedName: string };
    const url = await new Promise<string>((resolve) => {
      const reader = new FileReader();
      reader.addEventListener('load', () => resolve(String(reader.result)));
      reader.readAsDataURL(blob);
    });
    return { name, base64: url.slice(url.indexOf(',') + 1) };
  });
  expect(saved.name).toMatch(/^gospel-presenter-Lilla-Kyrkan-\d{4}-\d{2}-\d{2}\.zip$/);
  return Buffer.from(saved.base64, 'base64');
}

/** Logga ut, in the menu behind the user's picture in the bar. */
export async function signOut(page: Page, { toSignIn = true } = {}) {
  await closeAdmin(page);
  await page.getByTestId('me').click();
  await page.getByRole('menuitem', { name: 'Logga ut' }).click();
  // The church's computer then shows its start (DesktopStart); its own sign-in is behind "Logga in som någon annan här".
  if (toSignIn) await toHostSignIn(page);
}

/**
 * Loads the window's page again as the app itself does (apps/web leaving.ts), once it has saved. `page.reload()` just
 * after a change takes the change with it when the computer is busy: in a host's window it is then only in the page's
 * memory (issue 150). For a desktop app with its main window alone.
 */
export async function reloadSaved(d: Desktop) {
  const saved = await d.app.evaluate(
    ({ BrowserWindow, ipcMain }) =>
      new Promise((resolve) => {
        ipcMain.once('save-now-done', (_e, answer) => resolve(answer));
        BrowserWindow.getAllWindows()[0]!.webContents.send('save-now');
      }),
  );
  expect(saved).toBe(true);
  await d.page.reload();
}

/** Sånger's + (Ny sång), or Skriv in en sång while the list is empty: the song is made at once and opens with its name picked. */
export async function newSong(page: Page) {
  await page.getByRole('button', { name: /^(Ny sång|Skriv in en sång)$/ }).click();
}

/**
 * Names what + just made: its editor opens with the name focused and picked, to type over (ui/justCreated.ts). An
 * editor with Format opens it for the name; where it is a popover or a sheet, Escape then closes it, as one would.
 */
export async function nameNew(page: Page, name: string) {
  const field = page.getByRole('textbox', { name: 'Namn', exact: true }).filter({ visible: true }).first();
  await expect(field).toBeFocused();
  await field.fill(name);
  await field.press('Tab');
  const format = page.getByTestId('format-sheet');
  if (await format.isVisible()) {
    await page.keyboard.press('Escape');
    await expect(format).toHaveCount(0);
  }
}

/**
 * Opens a song's `index`th arrangement: the Arrangemang row on its page pushes the list in, and that arrangement's row
 * pushes it in, the row making the first one when the song has none (Lars, 2026-11-03).
 */
export async function openArrangement(page: Page, index = 0) {
  await page.getByRole('link', { name: /^Arrangemang/ }).click();
  await page.getByTestId('arrangement-row').nth(index).click();
  await expect(page.getByRole('list', { name: 'Delar i arrangemanget' })).toBeVisible();
}

/** Opens a song's Noter och länkar, pushed in from its row on the song's page. */
export async function openMaterials(page: Page) {
  await page.getByRole('link', { name: /^Noter och länkar/ }).click();
}

/**
 * Back from a page pushed in from a song's page, through any between, to the song's page: by the address, each step
 * waited for, since the song's page draws a moment after its address changes.
 */
export async function backToSong(page: Page) {
  const pushed = /\/admin\/songs\/[^/]+\/./;
  while (pushed.test(new URL(page.url()).pathname)) {
    const from = page.url();
    await page.getByRole('link', { name: 'Tillbaka' }).click();
    await page.waitForURL((url) => url.href !== from);
  }
  await expect(page.getByRole('link', { name: 'Historik' })).toBeVisible();
}

/** Creates a song with labelled parts and stays in its editor. */
/**
 * An overlay made under Överlägg (docs/custom-slides.md): made, named in its editor, then a text put on its page in the editor, and
 * saved. The editor is left open. Its Format panel is a sheet where the editor is narrow.
 */
export async function createOverlay(page: Page, title: string, text: string) {
  await openAdmin(page, 'Överlägg');
  // + (Skapa), or Nytt överlägg while the list is empty, whose own button stands alone then.
  await page.getByRole('button', { name: /^(Skapa|Nytt överlägg)$/ }).click();
  await nameNew(page, title);
  await addToSlide(page, 'Text');
  const field = page.getByRole('textbox', { name: 'Text', exact: true });
  if (!(await field.isVisible())) await page.getByRole('button', { name: 'Format', exact: true }).click();
  await field.fill(text);
  await expect(page.getByTestId('slide-canvas')).toContainText(text);
  await expect(page.getByTestId('saved')).toBeVisible();
}

/**
 * Puts a text, a picture or a shape on the slide being edited: from the toolbar on a computer (Form a menu of the
 * shapes), from +'s sheet on a phone.
 */
export async function addToSlide(page: Page, kind: 'Text' | 'Bild' | 'Rektangel' | 'Rundad rektangel' | 'Ellips' | 'Triangel' | 'Pil' | 'Linje') {
  const plus = page.getByRole('toolbar', { name: 'Lägg till' }).getByRole('button', { name: 'Lägg till', exact: true });
  if (await plus.isVisible()) {
    await plus.click();
    await page.getByTestId('insert-choices').getByRole('button', { name: kind, exact: true }).click();
  } else if (kind === 'Text') await page.getByRole('button', { name: 'Lägg till text' }).click();
  else if (kind === 'Bild') await page.getByRole('button', { name: 'Lägg till bild' }).click();
  else {
    await page.getByRole('button', { name: 'Lägg till form' }).click();
    await page.getByRole('menuitem', { name: kind, exact: true }).click();
  }
}

export async function createSong(page: Page, name: string, parts: [string, string][]) {
  await openAdmin(page, 'Sånger');
  await newSong(page);
  await nameNew(page, name);
  await expect(page.getByRole('heading', { name, exact: true })).toBeVisible();
  // A new song starts with its first part (Verse 1): the first is filled in, the rest added.
  await expect(page.getByLabel('Delar 1', { exact: true })).toBeVisible();
  for (const [i, [label, text]] of parts.entries()) {
    if (i > 0) await page.getByRole('button', { name: 'Lägg till del' }).click();
    const part = page.getByLabel(`Delar ${i + 1}`, { exact: true });
    await part.fill(text);
    await part.blur();
    const labelPicker = page.getByRole('combobox', { name: 'Etikett' }).nth(i);
    await labelPicker.click();
    await page.getByRole('listbox', { name: 'Etikett' }).getByRole('option', { name: label, exact: true }).click();
    await expect(labelPicker).toHaveText(label);
  }
}

/**
 * The way to a presentation from the start page's Lista: the button at its event's row (docs/planning.md, "One
 * list"), or for one without a date its link in the row that folds them ("2 utan datum"), unfolded first when the
 * link is behind it. `timeout` as a click's own, for a page that loads slowly (offline).
 */
export async function startRow(page: Page, name: string | RegExp, timeout = 30_000): Promise<Locator> {
  const button = page.getByRole('link', { name: typeof name === 'string' ? `Presentation ${name}` : new RegExp(`^Presentation ${name.source.replace(/^\^/, '')}`, name.flags) });
  const link = button.or(page.getByRole('list', { name: UNDATED }).getByRole('link', { name }));
  const fold = page.getByRole('button', { name: /utan datum/, expanded: false });
  await expect(link.or(fold).first()).toBeVisible({ timeout });
  if (!(await link.first().isVisible())) await fold.click();
  return link;
}

/** The folded row of presentations without a date, as the start page names it. */
const UNDATED = 'Utan datum';

/** Creates a presentation and stays in its editor. */
export async function createPresentation(page: Page, name: string, date?: string, time?: string) {
  await openPresentations(page);
  await newPresentation(page);
  const dialog = page.getByRole('dialog', { name: 'Skapa presentation' });
  await dialog.getByLabel('Namn').fill(name);
  await dialog.getByLabel('Namn').press('Enter');
  await expect(page.getByRole('heading', { name, exact: true })).toBeVisible();
  if (date) await giveDate(page, date, time);
}

/**
 * A date, and a time, given in the info sheet to a presentation without an event, as a user does since Skapa
 * presentation asks none (Lars, 2026-12-07): the date makes the event, all day, and Hela dagen turned off its time.
 */
async function giveDate(page: Page, date: string, time?: string) {
  const info = await openInfo(page);
  await info.getByRole('button', { name: 'Redigera', exact: true }).click();
  await info.getByLabel('Datum', { exact: true }).fill(date);
  await expect(info.getByTestId('event-info')).toBeVisible();
  if (!time) return closeInfo(page);
  // The time on the event's page, where the event is changed (Lars, 2026-12-12).
  await openEventOf(page);
  await page.getByRole('button', { name: /^Tid: / }).click();
  const when = page.getByRole('dialog', { name: 'Tid' });
  await when.getByRole('switch', { name: 'Hela dagen' }).click();
  await when.getByLabel('Tid', { exact: true }).fill(time);
  await expect(when.getByLabel('Tid', { exact: true })).toHaveValue(time);
  await when.getByRole('button', { name: 'Stäng', exact: true }).first().click();
  await expect(when).toHaveCount(0);
  await backToPresentation(page);
}

/** The event of the presentation open, its page opened from the info sheet's box, the one place it is changed. */
export async function openEventOf(page: Page) {
  await (await openInfo(page)).getByRole('link', { name: 'Öppna händelsen' }).click();
  await expect(page.getByRole('button', { name: /^Tid: / })).toBeVisible();
}

/** The event page's ‹, back to the presentation it was opened from. */
export async function backToPresentation(page: Page) {
  await page.locator('[data-back]').first().click();
  await expect(page.getByTestId('presentation-info').first()).toBeVisible();
}

/** Adds songs through the picker, each found by typing its name, and closes it. */
export async function addSongs(page: Page, names: string[]) {
  await page.getByRole('button', { name: 'Lägg till', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Sång', exact: true }).click(); // + is a menu (spec 03 2f)
  const picker = page.getByRole('dialog', { name: 'Lägg till' });
  for (const name of names) {
    await picker.getByLabel('Sök på titel, författare eller textrad').fill(name);
    await picker.getByRole('button', { name: `Lägg till ${name}` }).click();
    await expect(page.getByRole('status').getByText(`"${name}" har lagts till`)).toBeVisible();
  }
  await picker.getByRole('button', { name: 'Stäng' }).click();
}

/**
 * Selects an item in the running order, where only the selected item's slides are, also
 * while presenting (Presentation.razor). On a phone the drawer must be open first.
 */
export async function pickItem(page: Page, name: string | RegExp) {
  await page.getByRole('list', { name: 'Programpunkter' }).getByRole('button', { name, exact: true }).click();
}

/**
 * The most a device's first start takes, when its page makes its database: a second or two, but past Playwright's own
 * five on a computer that runs e2e for several worktrees at once (GP_E2E_BLOCK).
 */
export const FIRST_START_MS = 15_000;

/** Google accounts for the people in the tests. */
export const ANNA: FakeAccount = { sub: 'google-anna', email: 'anna@kyrkan.se', name: 'Anna' };

/**
 * First run on the church's computer, used without an account (Lars, 2026-11-26): the person and the church, and in.
 * Then, unless `google` is null, the person links their Google account under Mina inställningar, in the system
 * browser, so they have a way to sign in again and an e-mail address, as most tests here need.
 */
export async function setUpHost(d: Desktop, who: { name: string; org: string; google: FakeAccount | null } = { name: 'Anna', org: 'Lilla Kyrkan', google: ANNA }) {
  const page = d.page;
  await expect(page.getByRole('heading', { name: 'Välkommen!' })).toBeVisible();
  await page.getByRole('button', { name: 'Använd utan konto' }).click();
  await page.getByLabel('Ditt namn').fill(who.name);
  await page.getByLabel('Organisationens namn').fill(who.org);
  await page.getByRole('button', { name: 'Kom igång' }).click();
  await expect(page.getByTestId('me')).toHaveAccessibleName(`${who.name} · ${who.org}`, { timeout: FIRST_START_MS });
  await page.getByTestId('status').waitFor();
  if (who.google) await linkGoogleQuickly(page, who.google);
}

/**
 * Links `who`'s Google account as Koppla Google-konto does, but asked of the server from the page, with its session,
 * not through Inställningar: a test's setup, 2.4 s of the UI's otherwise (passkeys.spec.ts tries the UI's way).
 */
async function linkGoogleQuickly(page: Page, who: FakeAccount) {
  const url = await page.evaluate(async () => {
    const token = (JSON.parse(localStorage.getItem('gp.session') ?? 'null') as { token: string } | null)?.token;
    const desktop = (window as unknown as { gpDesktop: { deviceName: string; callbackScheme: string } }).gpDesktop;
    const r = await fetch('/api/auth/google/begin', {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify({ link: true, app: { deviceName: desktop.deviceName, callbackScheme: desktop.callbackScheme } }),
    });
    return ((await r.json()) as { url: string }).url;
  });
  (await fakeGoogle()).next(who);
  const done = await new TestBrowser().open(new URL(url, page.url()).href);
  expect(done.html).toContain('Google-kontot är kopplat');
}

/** One's account, the row at the top of Mina inställningar: name, address, ways to sign in and devices signed in. */
export async function openAccount(page: Page) {
  await openAdmin(page, 'Mina inställningar');
  await page.getByTestId('account-row').click();
  await expect(page).toHaveURL(/\/account$/);
}

/** One of Mina inställningar's rows that opens a list of one's own, such as Kalenderlänkar: its page. */
export async function openMine(page: Page, row: string) {
  await openAdmin(page, 'Mina inställningar');
  await page.getByRole('link', { name: new RegExp(`^${row}`) }).click();
  await expect(page.getByRole('heading', { name: row })).toBeVisible();
}

/** Inloggningsmetoder, on one's account under Mina inställningar: its rows. */
export async function openLogins(page: Page) {
  await openAccount(page);
  await page.getByRole('link', { name: 'Inloggningsmetoder' }).click();
  await expect(page.getByRole('heading', { name: 'Inloggningsmetoder' })).toBeVisible();
  return page.getByRole('list', { name: 'Inloggningsmetoder' }).getByRole('listitem');
}

/** From the church's computer's start (DesktopStart) to its own sign-in: "Logga in som någon annan här". */
async function toHostSignIn(page: Page) {
  const other = page.getByRole('button', { name: 'Logga in som någon annan här' });
  await expect(page.getByRole('heading', { name: 'Logga in' }).or(other)).toBeVisible();
  if (await other.isVisible()) await other.click();
  await expect(page.getByRole('heading', { name: 'Logga in' })).toBeVisible();
}

/**
 * Turns superadminläge on under Mina inställningar (docs/accounts-and-roles.md): the setup person has the mark, and has
 * just signed in. The page loads again with it, and the violet line says so.
 */
export async function superMode(page: Page) {
  await openAdmin(page, 'Mina inställningar');
  await page.getByText('Superadminläge', { exact: true }).click();
  await expect(page.getByTestId('super-mode')).toContainText('Superadminläge till');
}

/** "Logga in med Google" in the app, finished in the system browser as `who`. */
export async function signInWithGoogle(d: Desktop, who: FakeAccount) {
  await toHostSignIn(d.page);
  await d.page.getByRole('button', { name: 'Logga in med Google' }).click();
  return browserSignIn(d, who);
}

/**
 * On the host: a new person, a member of the host's organisation only (docs/accounts-and-roles.md, "The desktop host"),
 * and a link for them to sign in with at the host; devices are paired instead.
 */
export async function createUser(page: Page, name: string, email: string, role: 'Användare' | 'Admin' = 'Användare') {
  await openAdmin(page, 'Användare');
  await page.getByRole('button', { name: 'Skapa', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Skapa användare' });
  await dialog.getByLabel('Namn').fill(name);
  await dialog.getByLabel('E-post').fill(email);
  await dialog.getByLabel('Roll').selectOption({ label: role });
  await dialog.getByRole('button', { name: 'Skapa', exact: true }).click();
  // The new person's page, and a link for them, which an Admin at the host may make for someone only the host has.
  await expect(page.getByRole('heading', { name, exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Skapa inbjudningslänk' }).click();
  await expect(page.getByTestId('invite')).toBeVisible();
}

/**
 * Pairs a device with the host (ADR 0007, decision 6): a code made on the
 * host for the member it signs the device in as, typed on the device.
 */
export async function pair(host: Page, device: Page, name: string, as?: string) {
  await expect(device.getByRole('heading', { name: 'Anslut till kyrkans dator' })).toBeVisible();
  await openAdmin(host, 'Enheter i nätverket');
  await host.getByRole('button', { name: 'Anslut enhet' }).click();
  const choose = host.getByRole('dialog', { name: 'Anslut enhet' });
  if (as) await choose.getByLabel('Logga in som').selectOption({ label: as });
  await choose.getByRole('button', { name: 'Visa kod' }).click();
  const code = (await host.getByTestId('pair-code').textContent())!.trim();
  // On the LAN the dialog has a QR code too: the code rides in the fragment, and the device's form is filled from it.
  const qr = host.getByRole('img', { name: 'QR-kod för att ansluta enheten' });
  const link = (await qr.count()) ? await qr.getAttribute('data-value') : null;
  await host.getByRole('dialog', { name: 'Anslut enhet' }).getByRole('button', { name: 'Stäng' }).click();
  if (link) {
    expect(link).toMatch(new RegExp(`^https?://[^/]+/#pair=${code}$`));
    await device.goto(`${device.url().split('#')[0]}#pair=${code}`);
    await device.reload();
    await expect(device.getByLabel('Kod')).toHaveValue(code);
    await expect.poll(() => new URL(device.url()).hash).toBe(''); // taken out of the address once read
  } else await device.getByLabel('Kod').fill(code);
  await device.getByLabel('Enhetens namn').fill(name);
  await device.getByRole('button', { name: 'Anslut' }).click();
  await device.getByTestId('status').waitFor({ timeout: FIRST_START_MS });
}

/**
 * A presentation's info sheet (PresentationInfo), named for the presentation: what the menu behind its name had, its
 * event, Spara offline, and while presented Fjärrstyrning and Anslut tillfällig utgång.
 */
export const infoSheet = (page: Page) => page.getByRole('dialog').filter({ has: page.getByTestId('info-sheet') });

/** Opens the info sheet from the name in the presentation's bar, unless it is open. */
export async function openInfo(page: Page) {
  const info = infoSheet(page);
  if (!(await info.isVisible())) await page.locator('[data-testid="presentation-info"]:visible').first().click();
  await expect(info).toBeVisible();
  return info;
}

/** Closes the info sheet, if it is open: it covers the page as iOS's form sheet does. */
export async function closeInfo(page: Page) {
  const info = infoSheet(page);
  if (await info.isVisible()) await info.getByRole('button', { name: 'Stäng', exact: true }).first().click();
  await expect(info).toHaveCount(0);
}

/**
 * The info sheet in its edit mode, by its pen, of a presentation without an event: its name, date, theme and
 * description as fields that save as they change (a field when it is left). One with an event is changed on the
 * event's page (openEventOf).
 */
export async function editInfo(page: Page) {
  const info = await openInfo(page);
  // The pen shows once the sheet knows there is no event: waited for, unless the edit mode is on already.
  if (!(await info.getByTestId('info-edit').isVisible())) await info.getByRole('button', { name: 'Redigera', exact: true }).click();
  await expect(info.getByTestId('info-edit')).toBeVisible();
  return info;
}

/** A row of the info sheet chosen (Spara som mall, Noter och länkar, …): the sheet closes, and what the row opens opens. */
export async function fromInfo(page: Page, row: string) {
  await (await openInfo(page)).getByRole('button', { name: row, exact: true }).click();
  // Gone before the next step: the sheet slides away for a moment after what the row opened is there (ui/Sheet.tsx).
  await expect(infoSheet(page)).toHaveCount(0);
}

/** The live page's "Tillåt fjärrstyrning", in the info sheet while this window presents. */
export async function remoteSwitch(page: Page) {
  return (await openInfo(page)).getByLabel('Tillåt fjärrstyrning');
}

/** Avsluta in the live bar, and its question answered: the presentation stops. */
export async function endPresentation(page: Page) {
  await closeInfo(page);
  await page.getByTestId('presentation-bar').getByRole('button', { name: 'Avsluta presentation' }).click();
  await page.getByRole('dialog', { name: 'Avsluta presentation' }).getByRole('button', { name: 'Avsluta presentation' }).click();
}

/** Switches remote control on in the live page's info sheet, and closes the sheet. */
export async function allowRemote(page: Page) {
  await (await remoteSwitch(page)).check();
  await closeInfo(page);
}

/**
 * Puts `text` in a field past its most characters, to see the write refused: as an IME's composition, whose input the
 * field's limit leaves alone (apps/web/src/ui/maxChars.ts), with the value set as the browser sets it so React reads it.
 */
export async function typePastLimit(field: Locator, text: string) {
  await field.evaluate((el, value) => {
    const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(el, value);
    el.dispatchEvent(new InputEvent('input', { bubbles: true, isComposing: true }));
  }, text);
}

/**
 * Runs axe on the page as it stands, light and dark, at a computer's width and a phone's (390 px), then puts the size
 * and the theme back. Serious and critical findings fail unless axe-known.ts has them; the rest are annotations.
 * `within` looks at that part of the page only, where what is around it is checked as a page of its own.
 */
export async function checkAccessibility(page: Page, name: string, within = 'html') {
  const size = page.viewportSize() ?? (await page.evaluate(() => ({ width: innerWidth, height: innerHeight })));
  const dark = await page.evaluate(() => document.documentElement.classList.contains('dark'));
  const runs: AxeRun[] = [];
  for (const [width, height] of [[1440, 900], [390, 844]] as const) {
    await page.setViewportSize({ width, height });
    for (const theme of ['light', 'dark'] as const) {
      await themeAndSettle(page, theme === 'dark');
      // Legacy mode: the other opens a blank page beside this one, which Electron's context cannot.
      runs.push({ name: `${theme} ${width}px`, results: await new AxeBuilder({ page }).include(within).setLegacyMode().analyze() });
    }
  }
  await page.setViewportSize(size);
  await themeAndSettle(page, dark);
  judgeAccessibility(name, runs);
}

/** The theme as theme.ts sets it, then the transitions it starts run out, so no colour is caught halfway. */
async function themeAndSettle(page: Page, dark: boolean) {
  await page.evaluate(async (on) => {
    document.documentElement.classList.toggle('dark', on);
    document.documentElement.dataset.theme = on ? 'dark' : 'light';
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const finite = document.getAnimations().filter((a) => a.effect?.getComputedTiming().iterations !== Infinity);
    await Promise.all(finite.map((a) => a.finished.catch(() => undefined)));
  }, dark);
}
