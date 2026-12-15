// The kiosk (docs/kiosk.md; spec 01 AUTH-R20 to R22, spec 04 §11 and §12): the desktop app in kiosk mode, a client
// of a server alone (the cloud's part, `serve` here: a desktop host is not a kiosk's server in step 1). An Admin adds
// it from its QR code, a member's phone opens a presentation on it from the kiosk's QR code and ends it from the
// controller's page, and Koppla från under Fasta utgångar sends it back to its code.
import { spawn, type ChildProcess } from 'node:child_process';
import { expect, test, type Page } from '@playwright/test';
import { launch, passkeyBrowser, testPort, type Desktop, type PasskeyBrowser } from './apps.ts';
import { closeAdmin, createPresentation, openAdmin } from './flows.ts';
import { testDir } from './temp.ts';

let server: ChildProcess | undefined;
let browser: PasskeyBrowser | undefined;
let kiosk: Desktop | undefined;

test.afterEach(async () => {
  await kiosk?.app.close();
  await browser?.close();
  server?.kill();
  server = browser = kiosk = undefined;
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

/** The first Admin, set up with a passkey in a browser: signed in just now, as adding a kiosk needs (AUTH-R20). */
async function setUpAdmin(url: string): Promise<Page> {
  browser = await passkeyBrowser();
  const page = browser.page;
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

  // Added: Fasta utgångar lists it Online (AUTH-A19), and the kiosk shows its name and its own QR code (LIVE-R54).
  await expect(admin.getByRole('listitem', { name: 'Kyrksal' })).toContainText('Online');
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

  // Koppla från under Fasta utgångar, asked first: the kiosk shows a code to be added again (AUTH-A21).
  await openAdmin(admin, 'Utgångar');
  await admin.getByRole('button', { name: 'Visa Kyrksal' }).click();
  await admin.getByRole('button', { name: 'Koppla från' }).click();
  await admin.getByRole('dialog', { name: 'Koppla från' }).getByRole('button', { name: 'Koppla från' }).click();
  await expect(screen.getByTestId('kiosk-code')).toHaveText(/^\d{6}$/, { timeout: 30_000 });
  await expect(admin.getByRole('listitem', { name: 'Kyrksal' })).toHaveCount(0);

  // Its old link now says the kiosk is gone, not that the member needs an invitation (spec 04 §12).
  await scan(admin, link);
  await expect(admin.getByTestId('kiosk-page-state')).toHaveText('Den här kiosken finns inte längre. Skanna QR-koden på skärmen igen.');
});
