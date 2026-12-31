// The kiosk (docs/kiosk.md; spec 01 AUTH-R20 to R22, spec 04 §11 and §12): the desktop app in kiosk mode, a client
// of a server alone (the cloud's part, `serve` here: a desktop host is not a kiosk's server in step 1). An Admin adds
// it from its QR code, a member's phone opens a presentation on it from the kiosk's QR code and ends it from the
// controller's page, and Koppla från on its page under Utgångar sends it back to its code.
import { spawn, type ChildProcess } from 'node:child_process';
import { chromium, expect, test, type Browser, type Page } from '@playwright/test';
import { launch, MUTED, passkeyBrowser, testPort, type Desktop, type PasskeyBrowser } from './apps.ts';
import { addSongs, backToPresentation, closeAdmin, createPresentation, createSong, openAdmin, openEventOf, pickItem } from './flows.ts';
import { liveNetwork } from './network.ts';
import { solidPng } from './png.ts';
import { catchPrint, printFrame, prints } from './printing.ts';
import { testDir } from './temp.ts';

let server: ChildProcess | undefined;
let browser: PasskeyBrowser | undefined;
let kiosk: Desktop | undefined;
/** The phones with no account (spec 04 §13). */
let phones: Browser | undefined;

test.afterEach(async () => {
  await kiosk?.app.close();
  await browser?.close();
  await phones?.close();
  server?.kill();
  server = browser = kiosk = phones = undefined;
});

const SETUP_TOKEN = 'gpst_e2e-setup-token';

/** `pnpm --filter @gp/desktop serve` with passkeys: the server alone, no pairing, on localhost. */
async function serve(): Promise<string> {
  const port = testPort();
  const url = `http://localhost:${port}`;
  server = spawn(process.execPath, ['dist/serve.mjs'], {
    env: { ...process.env, PORT: String(port), GP_DATA_DIR: testDir('gp-serve-'), GP_SETUP_TOKEN: SETUP_TOKEN, GP_PASSKEY_RP_ID: 'localhost', GP_PASSKEY_ORIGINS: url, GP_LAN: '', GP_GOOGLE_CLIENT_ID: '' },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  await new Promise<void>((resolve, reject) => {
    server!.stdout!.on('data', (c: Buffer) => String(c).includes('Gospel Presenter:') && resolve());
    server!.once('exit', (code) => reject(new Error(`serve exited with ${code}`)));
  });
  return url;
}

/**
 * The first Admin, set up with a passkey in a browser: signed in just now, as adding a kiosk needs (AUTH-R20). `before`
 * the page is opened, what the test needs in place by then.
 */
async function setUpAdmin(url: string, before?: (page: Page) => Promise<void>): Promise<Page> {
  browser = await passkeyBrowser();
  const page = browser.page;
  await before?.(page);
  await page.goto(`${url}/?storage=memory`);
  await page.getByLabel('Ditt namn').fill('Anna');
  await page.getByLabel('Organisationens namn').fill('Lilla Kyrkan');
  await page.getByLabel('Installationskod').fill(SETUP_TOKEN);
  await page.getByRole('button', { name: 'Kom igång' }).click();
  await page.getByRole('button', { name: 'Skapa passkey' }).click();
  await expect(page.getByTestId('me')).toHaveAccessibleName('Anna · Lilla Kyrkan');
  return page;
}

/** Opens a link from a QR code in the signed-in page, as the app's own links do: the database in memory stays. */
async function scan(page: Page, link: string) {
  const u = new URL(link);
  await page.evaluate((to) => {
    history.pushState(null, '', to);
    dispatchEvent(new Event('gp:navigate'));
  }, u.pathname + u.search);
}

test("a kiosk added from its QR code presents what a member's phone chooses, goes free when ended, and shows its code again once disconnected", async () => {
  const url = await serve();
  const admin = await setUpAdmin(url);
  await createPresentation(admin, 'Gudstjänst');
  const presentationId = new URL(admin.url()).pathname.split('/').pop()!;
  // A version downloaded from the start (the updater's stand-in only logs its install), and a short wait for it.
  kiosk = await launch({ server: url, env: { GP_KIOSK: '1', GP_TEST_UPDATE: 'ready:9.9.9', GP_TEST_KIOSK_UPDATE_MS: '300' } });
  const installs = () => kiosk!.events.filter((e) => e.event === 'update-install').length;
  const screen = kiosk.page;

  // Not added: "Anslut till Gospel Presenter", and a QR code the Admin scans and names it from (AUTH-R20).
  await expect(screen.getByTestId('kiosk-add')).toContainText('Anslut till Gospel Presenter');
  await expect(screen.getByTestId('kiosk-code')).toHaveText(/^\d{6}$/);
  // Waiting to be added it presents nothing, so it installs the downloaded version (docs/kiosk.md, "The machine").
  await expect.poll(installs).toBeGreaterThan(0);
  await scan(admin, (await screen.getByTestId('kiosk-add').getByRole('img', { name: 'Anslut till Gospel Presenter' }).getAttribute('data-value'))!);
  await admin.getByTestId('kiosk-claim').getByLabel('Namn').fill('Kyrksal');
  await admin.getByRole('button', { name: 'Lägg till' }).click();

  // Added: Enheter lists it online and free (AUTH-A19, LIVE-R69), and the kiosk shows its name and its own QR code (LIVE-R54).
  await expect(admin.getByRole('listitem', { name: 'Kyrksal' })).toContainText('Kiosk · Ledig');
  await expect(screen.getByTestId('kiosk-name')).toHaveText('Kyrksal');
  // Closing Inställningar lands on the start page, not on the form whose code is spent.
  await closeAdmin(admin);
  await expect(admin).toHaveURL(`${url}/`);
  const qr = screen.getByTestId('kiosk-free').getByRole('img', { name: 'Skanna för att presentera' });
  const link = (await qr.getAttribute('data-value'))!;

  // The phone: a presentation with no event today is in the list at once; chosen, the kiosk shows it on black
  // and the phone is on the controller's live page (LIVE-A47).
  await scan(admin, link);
  await admin.getByTestId('kiosk-page').getByRole('button', { name: 'Gudstjänst' }).click();
  await expect(screen.getByTestId('kiosk-slide')).toBeVisible();
  await expect(admin).toHaveURL(new RegExp(`/presentations/${presentationId}\\?remote=true`));
  // Presenting, it installs nothing: no install over five of its waits.
  const before = installs();
  await screen.waitForTimeout(1500); // nothing to wait for: the test is that no install comes within its waits
  expect(installs()).toBe(before);

  // Its QR code's link while it presents: what it shows, Ta kontroll, Byt presentation and Avsluta (LIVE-A51).
  await scan(admin, link);
  const kioskPage = admin.getByTestId('kiosk-page');
  await expect(kioskPage).toContainText('Visar Gudstjänst');
  await expect(kioskPage.getByRole('button', { name: 'Byt presentation' })).toBeVisible();
  await expect(kioskPage.getByRole('button', { name: 'Avsluta' })).toBeVisible();
  await kioskPage.getByRole('button', { name: 'Ta kontroll' }).click();
  await expect(admin).toHaveURL(new RegExp(`/presentations/${presentationId}\\?remote=true`));

  // Avsluta from the controller's bar, asked first: the kiosk shows its QR code again (LIVE-A50).
  await admin.getByTestId('presentation-bar').getByRole('button', { name: 'Avsluta presentation' }).click();
  await admin.getByRole('dialog').getByRole('button', { name: 'Avsluta presentation' }).click();
  await expect(qr).toBeVisible();

  // A link whose code the kiosk never showed: scan again, and it stays free (LIVE-A48).
  await scan(admin, `${new URL(link).origin}${new URL(link).pathname}?code=${'B'.repeat(22)}`);
  await expect(admin.getByTestId('kiosk-page-state')).toHaveText('Skanna QR-koden igen');

  // Its page under Utgångar has Kiosk and Koppla från, and nothing of a saved screen's (LIVE-A67). Koppla från, asked
  // first: the kiosk shows a code to be added again (AUTH-A21).
  await openAdmin(admin, 'Utgångar');
  await admin.getByRole('button', { name: 'Visa Kyrksal' }).click();
  const device = admin.getByRole('dialog', { name: 'Kyrksal' });
  await expect(device.getByText('Spelar upp presentationen med ljud och video, och styrs från andra enheter.')).toBeVisible();
  await expect(device.getByRole('button', { name: 'Ta bort enhet' })).toHaveCount(0);
  await admin.getByRole('button', { name: 'Koppla från' }).click();
  await admin.getByRole('dialog', { name: 'Koppla från' }).getByRole('button', { name: 'Koppla från' }).click();
  await expect(screen.getByTestId('kiosk-code')).toHaveText(/^\d{6}$/, { timeout: 30_000 });
  await expect(admin.getByRole('listitem', { name: 'Kyrksal' })).toHaveCount(0);

  // Its old link now says the kiosk is gone, not that the member needs an invitation (spec 04 §12).
  await scan(admin, link);
  await expect(admin.getByTestId('kiosk-page-state')).toHaveText('Den här kiosken finns inte längre. Skanna QR-koden på skärmen igen.');
});

/**
 * Adds the kiosk under Lägg till enhet with the six digits it shows, as an Admin at a computer does (AUTH-R20, LIVE-R70):
 * typed in the boxes, which grow from four to six, it is added at once, then named.
 */
async function addByDigits(admin: Page, screen: Page): Promise<string> {
  const digits = screen.getByTestId('kiosk-code');
  await expect(digits).toHaveText(/^\d{6}$/);
  await openAdmin(admin, 'Utgångar');
  await admin.getByRole('button', { name: 'Lägg till enhet', exact: true }).first().click();
  const add = admin.getByRole('dialog', { name: 'Lägg till enhet' });
  await add.getByLabel('Siffra 1').click();
  await admin.keyboard.type((await digits.textContent())!);
  // Six digits are a kiosk's: named before it is claimed, so it shows that name from the start (AUTH-R20).
  await expect(add.getByText('Ansluten', { exact: true })).toBeVisible();
  await add.getByLabel('Namn').fill('Kyrksal');
  await add.getByRole('button', { name: 'Klar', exact: true }).click();
  await expect(admin.getByRole('listitem', { name: 'Kyrksal' })).toContainText(/^Kyrksal\s*Kiosk · Ledig/);
  await expect(screen.getByTestId('kiosk-name')).toHaveText('Kyrksal');
  const link = (await screen.getByTestId('kiosk-free').getByRole('img', { name: 'Skanna för att presentera' }).getAttribute('data-value'))!;
  await closeAdmin(admin);
  return link;
}

/** Today as a date field takes it, by this machine's clock; past midnight first if it is close, so the run is in one day. */
async function today(page: Page): Promise<string> {
  const toMidnight = new Date().setHours(24, 0, 0, 0) - Date.now();
  // 30 s: the rest of the test takes about 10 s, and the wait stays inside its 90 s (playwright.config.ts).
  if (toMidnight < 30_000) await page.waitForTimeout(toMidnight + 1_000); // the event and the phone's page must see the same day
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

test("a Sunday at a kiosk: added with its six digits, today's presentation opened with one tap, its slides driven from the phone, ended from the kiosk's page", async () => {
  const url = await serve();
  const admin = await setUpAdmin(url);
  await createSong(admin, 'Sång A', [
    ['Verse 1', 'A ett'],
    ['Verse 2', 'A två'],
  ]);
  await createPresentation(admin, 'Gudstjänst', await today(admin), '10:00');
  await addSongs(admin, ['Sång A']);
  await createPresentation(admin, 'Övrigt');
  kiosk = await launch({ server: url, env: { GP_KIOSK: '1' } });
  const screen = kiosk.page;
  const link = await addByDigits(admin, screen);
  const qr = screen.getByTestId('kiosk-free').getByRole('img', { name: 'Skanna för att presentera' });

  // The phone: today's presentation is the large button, the undated one under Visa fler (spec 04 §12, LIVE-A47).
  await scan(admin, link);
  const page = admin.getByTestId('kiosk-page');
  await expect(page.getByTestId('kiosk-first')).toContainText('Gudstjänst');
  await page.getByRole('button', { name: 'Visa fler' }).click();
  await expect(page.getByRole('button', { name: /Övrigt/ })).toBeVisible();
  await page.getByTestId('kiosk-first').click();
  await expect(screen.getByTestId('kiosk-slide')).toBeVisible();
  await expect(admin).toHaveURL(/\?remote=true/);

  // Driven from the phone: the slide chosen there is the kiosk's (LIVE-R56, as a person's session).
  await pickItem(admin, 'Sång A');
  await admin.getByRole('button', { name: 'Sång A 2' }).click();
  await expect(screen.getByTestId('kiosk-slide')).toContainText('A två');
  await admin.getByRole('button', { name: 'Sång A 1' }).click();
  await expect(screen.getByTestId('kiosk-slide')).toContainText('A ett');

  // Ended from the kiosk's page, asked first: the kiosk is free and shows its QR code again (LIVE-A50).
  await scan(admin, link);
  await page.getByRole('button', { name: 'Avsluta' }).click();
  await admin.getByRole('dialog').getByRole('button', { name: 'Avsluta' }).click();
  await expect(qr).toBeVisible();
});

test("Avsluta on a phone whose network has gone silent leaves it at the kiosk's presentation, and ends it once the contact is back (LIVE-A71)", async () => {
  // Arrange: the kiosk shows the slide the phone chose.
  const url = await serve();
  let net!: Awaited<ReturnType<typeof liveNetwork>>;
  const admin = await setUpAdmin(url, async (p) => void (net = await liveNetwork(p)));
  await createSong(admin, 'Sång A', [
    ['Verse 1', 'A ett'],
    ['Verse 2', 'A två'],
  ]);
  await createPresentation(admin, 'Gudstjänst', await today(admin), '10:00');
  await addSongs(admin, ['Sång A']);
  kiosk = await launch({ server: url, env: { GP_KIOSK: '1' } });
  const screen = kiosk.page;
  await scan(admin, await addByDigits(admin, screen));
  await admin.getByTestId('kiosk-first').click();
  await pickItem(admin, 'Sång A');
  await admin.getByRole('button', { name: 'Sång A 1' }).click();
  await expect(screen.getByTestId('kiosk-slide')).toContainText('A ett');
  const noContact = admin.getByText('Ingen kontakt – ändringar når inte skärmen');
  const unconfirmed = admin.getByText('Datorn som presenterar har inte bekräftat ändringen.', { exact: false });
  const end = async () => {
    await admin.getByTestId('presentation-bar').getByRole('button', { name: 'Avsluta presentation' }).click();
    await admin.getByRole('dialog').getByRole('button', { name: 'Avsluta presentation' }).click();
  };

  // Silent, its socket still open, and Avsluta the first press: the kiosk goes on showing, so the page stays and says so.
  net.silence();
  await end();
  await expect(unconfirmed).toBeVisible({ timeout: 5_000 });
  await expect(noContact).toBeVisible();
  await expect(admin).toHaveURL(/\?remote=true/);
  await expect(screen.getByTestId('kiosk-slide')).toContainText('A ett');

  // Pressed again, now that it is known: not sent, and told at once.
  await expect(unconfirmed).toHaveCount(0, { timeout: 5_000 });
  await end();
  await expect(admin.getByText('Ändringen nådde inte skärmen.')).toBeVisible();
  await expect(admin).toHaveURL(/\?remote=true/);

  // Heard again, Avsluta ends it, and the phone goes to the start page.
  net.restore();
  await expect(noContact).toHaveCount(0, { timeout: 15_000 });
  await end();
  await expect(screen.getByTestId('kiosk-free')).toBeVisible();
  await expect(admin).not.toHaveURL(/\?remote=true/);
});

test("under the policy Aldrig a kiosk shows no QR code, and its page says remote control is off", async () => {
  const url = await serve();
  const admin = await setUpAdmin(url);
  kiosk = await launch({ server: url, env: { GP_KIOSK: '1' } });
  const screen = kiosk.page;
  const link = await addByDigits(admin, screen);

  await openAdmin(admin, 'Organisationen');
  await admin.getByRole('combobox', { name: 'Fjärrstyrning av presentationer' }).selectOption({ label: 'Aldrig' });

  // LIVE-A52; that an open to it is then refused is the hub's test (live-kiosk.test.ts, LIVE-R57).
  await expect(screen.getByText('Fjärrstyrning är avstängd i inställningarna')).toBeVisible();
  await expect(screen.getByTestId('kiosk-free').getByRole('img', { name: 'Skanna för att presentera' })).toHaveCount(0);
  await closeAdmin(admin);
  await scan(admin, link);
  await expect(admin.getByTestId('kiosk-page-state')).toHaveText('Fjärrstyrning är avstängd i inställningarna');
});

test('a kiosk shows a picture whole, fetched when the presentation opens, not as its thumbnail', async () => {
  const url = await serve();
  const admin = await setUpAdmin(url);
  await openAdmin(admin, 'Bilder');
  await admin.getByTestId('image-file').setInputFiles([{ name: 'Kollekt.png', mimeType: 'image/png', buffer: solidPng(2400, 1350, [200, 30, 30]) }]);
  await expect(admin.locator('[data-library-item]')).toHaveCount(1);
  await createPresentation(admin, 'Gudstjänst', await today(admin), '10:00');
  await admin.getByRole('button', { name: 'Lägg till', exact: true }).click();
  await admin.getByRole('menuitem', { name: 'Bild', exact: true }).click();
  const picker = admin.getByRole('dialog', { name: 'Lägg till' });
  await picker.getByRole('button', { name: 'Kollekt.png', exact: true }).click();
  await picker.getByRole('button', { name: 'Lägg till Kollekt.png' }).click();
  await picker.getByRole('button', { name: 'Stäng' }).click();
  kiosk = await launch({ server: url, env: { GP_KIOSK: '1' } });
  const link = await addByDigits(admin, kiosk.page);

  await scan(admin, link);
  await admin.getByTestId('kiosk-page').getByTestId('kiosk-first').click();
  await admin.getByRole('button', { name: 'Kollekt.png 1' }).click();

  // At 1920 px as on the output window (MEDIA-A2); the thumbnail every device has is 400 px wide.
  const shown = kiosk.page.getByTestId('kiosk-slide').getByTestId('slide-image');
  await expect.poll(() => shown.evaluate((img: HTMLImageElement) => img.naturalWidth), { timeout: 10_000 }).toBe(1920);
});

/** Anna presents Sång A at its second part on her computer, with Kyrksal added and free beside her (LIVE-R62). */
async function presentingBeside(): Promise<{ admin: Page; screen: Page }> {
  const url = await serve();
  const admin = await setUpAdmin(url);
  await createSong(admin, 'Sång A', [
    ['Verse 1', 'A ett'],
    ['Verse 2', 'A två'],
  ]);
  await createPresentation(admin, 'Gudstjänst');
  await addSongs(admin, ['Sång A']);
  kiosk = await launch({ server: url, env: { GP_KIOSK: '1' } });
  await addByDigits(admin, kiosk.page);
  await admin.getByRole('button', { name: 'Starta presentation' }).click();
  await pickItem(admin, 'Sång A');
  await admin.getByRole('button', { name: 'Sång A 2' }).click();
  return { admin, screen: kiosk.page };
}

/** Kyrksal's row under Utgångar in the live column, and the digits typed in its dialog. */
async function handOver(admin: Page, digits: string) {
  const row = admin.getByTestId('live-panel').getByRole('listitem').filter({ hasText: 'Kyrksal' });
  await row.getByRole('button', { name: 'Visa på kiosken' }).click();
  const dialog = admin.getByRole('dialog', { name: 'Visa på Kyrksal' });
  // The sixth digit sends them.
  await dialog.getByLabel('Siffra 1').click();
  await admin.keyboard.type(digits);
  return dialog;
}

test('a presentation handed over to a free kiosk from Visning goes on at the same slide, and the computer becomes its remote control', async () => {
  const { admin, screen } = await presentingBeside();

  await handOver(admin, (await screen.getByTestId('kiosk-digits').textContent())!);

  // LIVE-A55: the kiosk at part 2, the computer no longer presenting but driving the kiosk's session.
  await expect(screen.getByTestId('kiosk-slide')).toContainText('A två');
  await expect(admin).toHaveURL(/\?remote=true/);
  await admin.getByRole('button', { name: 'Sång A 1' }).click();
  await expect(screen.getByTestId('kiosk-slide')).toContainText('A ett');
});

test('six digits no kiosk shows are refused under Lägg till enhet before a name is asked for (LIVE-R70, LIVE-A68)', async () => {
  const admin = await setUpAdmin(await serve());
  kiosk = await launch({ server: new URL(admin.url()).origin, env: { GP_KIOSK: '1' } });
  const shown = (await kiosk.page.getByTestId('kiosk-code').textContent())!;
  await openAdmin(admin, 'Utgångar');
  await admin.getByRole('button', { name: 'Lägg till enhet', exact: true }).first().click();
  const add = admin.getByRole('dialog', { name: 'Lägg till enhet' });
  await add.getByLabel('Siffra 1').click();

  await admin.keyboard.type(shown === '000000' ? '111111' : '000000');

  await expect(add.getByRole('alert')).toHaveText('Ogiltig eller utgången kod');
  await expect(add.getByLabel('Namn')).toHaveCount(0);
  await expect(add.getByLabel('Siffra 1')).toHaveValue('');
});

test('Esc before Klar adds no kiosk, though its digits were checked, and the kiosk keeps waiting (LIVE-R70)', async () => {
  const admin = await setUpAdmin(await serve());
  kiosk = await launch({ server: new URL(admin.url()).origin, env: { GP_KIOSK: '1' } });
  const shown = (await kiosk.page.getByTestId('kiosk-code').textContent())!;
  await openAdmin(admin, 'Utgångar');
  await admin.getByRole('button', { name: 'Lägg till enhet', exact: true }).first().click();
  const add = admin.getByRole('dialog', { name: 'Lägg till enhet' });
  await add.getByLabel('Siffra 1').click();
  await admin.keyboard.type(shown);
  await expect(add.getByLabel('Namn')).toBeVisible();

  await admin.keyboard.press('Escape');

  await expect(add).toHaveCount(0);
  await expect(admin.getByRole('listitem', { name: 'Ny enhet' })).toHaveCount(0);
  await expect(kiosk.page.getByTestId('kiosk-code')).toHaveText(shown);
});

test('wrong digits for a kiosk say so, and the computer goes on presenting while the kiosk stays free', async () => {
  const { admin, screen } = await presentingBeside();
  const shown = (await screen.getByTestId('kiosk-digits').textContent())!;

  const dialog = await handOver(admin, shown === '000000' ? '111111' : '000000');

  // LIVE-A56, after the 5 s the computer waits for the kiosk.
  await expect(dialog.getByRole('alert')).toHaveText('Fel kod. Ange koden som visas på kiosken.', { timeout: 10_000 });
  await expect(screen.getByTestId('kiosk-digits')).toBeVisible();
  await expect(admin).not.toHaveURL(/\?remote=true/);
  await expect(admin.getByTestId('live-panel')).toBeVisible();
});

/** The church's wall clock now (Europe/Stockholm, the default time zone): the date and time an event planned now has. */
function churchNow(): { date: string; time: string } {
  const parts = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Stockholm', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date());
  const p = Object.fromEntries(parts.map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` };
}

/** A phone with no account, at the width of one (390 px). */
async function phone(): Promise<Page> {
  phones ??= await chromium.launch({ args: MUTED });
  return (await phones.newContext({ viewport: { width: 390, height: 844 } })).newPage();
}

test("a member at the printed QR code's page who types wrong digits is told so and can type them again (spec 04 §12)", async () => {
  // Arrange: Kyrksal added and free, a presentation to choose, the printed QR code's link (no code).
  const admin = await setUpAdmin(await serve());
  await createPresentation(admin, 'Gudstjänst');
  kiosk = await launch({ server: new URL(admin.url()).origin, env: { GP_KIOSK: '1' } });
  const screen = kiosk.page;
  const link = await addByDigits(admin, screen);
  const digits = (await screen.getByTestId('kiosk-digits').textContent())!.replace(/\s/g, '');
  await scan(admin, `${new URL(link).origin}${new URL(link).pathname}`);
  const page = admin.getByTestId('kiosk-page');
  await page.getByLabel('Siffra 1').click();

  // Act: wrong digits, then a presentation chosen, which the kiosk refuses (LIVE-R61).
  await admin.keyboard.type(digits === '000000' ? '111111' : '000000');
  await page.getByRole('button', { name: /Gudstjänst/ }).first().click();

  // Assert: after the kiosk's 5 s the page says so, with the boxes empty again, and the kiosk stays free.
  await expect(admin.getByTestId('kiosk-page-state')).toHaveText('Fel kod. Ange koden som visas på skärmen.', { timeout: 10_000 });
  await expect(page.getByLabel('Siffra 1')).toHaveValue('');
  await expect(screen.getByTestId('kiosk-free')).toBeVisible();
});

/** Shows a part of Sång A from a phone's live order, opening the song first when it is closed (remote.spec.ts). */
async function showOnPhone(p: Page, part: string) {
  const order = p.getByTestId('live-order');
  await expect(order.getByRole('button', { name: /^Sång A/ }).first()).toBeVisible();
  const slide = order.getByRole('button', { name: part, exact: true });
  if (!(await slide.isVisible())) await order.getByRole('button', { name: 'Sång A', exact: true }).click();
  await slide.click();
}

test("without an account: a phone opens what is planned in the kiosk's room now, and another takes it over with the printed QR code and the digits on the screen", async () => {
  // Arrange: Gudstjänst planned now in Kyrksalen, Styrning utan konto on, and Kyrksal added there (LIVE-R63, R64).
  const url = await serve();
  const admin = await setUpAdmin(url);
  await openAdmin(admin, 'Lokaler');
  await admin.getByRole('button', { name: 'Ny lokal' }).click();
  await admin.getByRole('dialog', { name: 'Ny lokal' }).getByLabel('Namn').fill('Kyrksalen');
  await admin.getByRole('dialog', { name: 'Ny lokal' }).getByLabel('Namn').press('Enter');
  await expect(admin.getByRole('list', { name: 'Lokaler' }).getByRole('listitem')).toHaveText([/Kyrksalen/]);
  await openAdmin(admin, 'Organisationen');
  await admin.getByRole('switch', { name: 'Styrning utan konto' }).click();
  await expect(admin.getByRole('switch', { name: 'Styrning utan konto' })).toBeChecked();
  await closeAdmin(admin);
  await createSong(admin, 'Sång A', [
    ['Verse 1', 'A ett'],
    ['Verse 2', 'A två'],
  ]);
  const now = churchNow();
  await createPresentation(admin, 'Gudstjänst', now.date, now.time);
  await addSongs(admin, ['Sång A']);
  await openEventOf(admin);
  await admin.getByTestId('event-place').getByRole('button').click();
  const place = admin.getByRole('dialog', { name: 'Plats' });
  await place.getByRole('menuitemcheckbox', { name: 'Kyrksalen' }).click();
  await place.getByRole('button', { name: 'Stäng', exact: true }).first().click();
  await expect(admin.getByTestId('event-place')).toContainText('Kyrksalen');
  await backToPresentation(admin);
  kiosk = await launch({ server: url, env: { GP_KIOSK: '1' } });
  const screen = kiosk.page;
  const link = await addByDigits(admin, screen);
  await openAdmin(admin, 'Utgångar');
  await admin.getByRole('button', { name: 'Visa Kyrksal' }).click();
  const device = admin.getByRole('dialog', { name: 'Kyrksal' });
  await device.getByLabel('Lokal').selectOption({ label: 'Kyrksalen' });
  // Skriv ut QR-kod draws the A5 page and opens the print dialog in the same click (LIVE-R66); the dialog stubbed.
  await catchPrint(admin);
  await device.getByRole('button', { name: 'Skriv ut QR-kod' }).click();
  await expect(printFrame(admin).getByTestId('kiosk-print')).toContainText('Kyrksal');
  expect(await prints(admin)).toBe(1);
  await admin.keyboard.press('Escape'); // the device's dialog first, as Esc goes one step at a time
  await expect(device).toHaveCount(0);
  await closeAdmin(admin);

  // Act 1: a phone with no account scans the free kiosk's QR code and taps the one large button (LIVE-R65).
  const first = await phone();
  await first.goto(link);
  await expect(first.getByTestId('guest-pill')).toHaveText('Pågår nu'); // it was planned for this minute
  await first.getByTestId('guest-open').click();
  await expect(screen.getByTestId('kiosk-slide')).toBeVisible();
  await showOnPhone(first, 'Sång A 2');

  // Assert 1: the phone drives the kiosk (LIVE-R68); that it edits nothing is the server's test (guest.test.ts, PERM-R12).
  await expect(screen.getByTestId('kiosk-slide')).toContainText('A två');

  // Act 2: another phone opens the printed QR code's link, and types the digits the kiosk now shows (LIVE-R66).
  const second = await phone();
  await second.goto(`${url}/kiosk/${new URL(link).pathname.split('/').pop()}`);
  await expect(second.getByTestId('guest-pill')).toHaveText('Visas nu');
  const shown = screen.getByTestId('kiosk-take-digits');
  await expect(shown).toHaveText(/^\d{6}$/); // three pairs, spaced by the layout (CodePairs)
  await second.getByLabel('Siffra 1').click();
  await second.keyboard.type((await shown.textContent())!);
  await showOnPhone(second, 'Sång A 1');

  // Assert 2: the second phone drives the kiosk, the digits are gone, and the first phone is back on the guest page.
  await expect(screen.getByTestId('kiosk-slide')).toContainText('A ett');
  await expect(shown).toHaveCount(0);
  await expect(first.getByTestId('guest-page')).toBeVisible({ timeout: 10_000 });
});
