// The kiosk (docs/kiosk.md; spec 04 §11): the desktop app in kiosk mode, a client of a server alone (the cloud's
// part, `serve` here: a desktop host is not a kiosk's server in step 1). An Admin adds it, a controller opens a
// presentation on it and ends it, and Koppla från sends it back to its code. The phone's page and the Admin's pages
// (step 4b) are not built: the Admin's API calls and a controller's live socket stand in for them, in this test.
import { spawn, type ChildProcess } from 'node:child_process';
import { expect, test, type Page } from '@playwright/test';
import type { LiveServerMessage, LiveSessionInfo } from '@gp/core';
import { launch, passkeyBrowser, testPort, type Desktop, type PasskeyBrowser } from './apps.ts';
import { createPresentation } from './flows.ts';
import { testDir } from './temp.ts';

let server: ChildProcess | undefined;
let browser: PasskeyBrowser | undefined;
let kiosk: Desktop | undefined;
let socket: WebSocket | undefined;

test.afterEach(async () => {
  socket?.close();
  await kiosk?.app.close();
  await browser?.close();
  server?.kill();
  server = browser = kiosk = socket = undefined;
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

/** A call to the server as the signed-in page, with its session. */
async function call(page: Page, method: string, path: string, body?: unknown): Promise<{ status: number; body: Record<string, unknown> }> {
  return page.evaluate(
    async (a) => {
      const token = (JSON.parse(localStorage.getItem('gp.session') ?? 'null') as { token: string }).token;
      const headers = { 'content-type': 'application/json', authorization: `Bearer ${token}` };
      const r = await fetch(a.path, a.body === undefined ? { method: a.method, headers } : { method: a.method, headers, body: JSON.stringify(a.body) });
      return { status: r.status, body: (await r.json().catch(() => ({}))) as Record<string, unknown> };
    },
    { method, path, body },
  );
}

/** A controller's live socket, as the phone's page will open it: what it hears, and what it sends. */
async function controller(url: string, page: Page) {
  const token = await page.evaluate(() => (JSON.parse(localStorage.getItem('gp.session') ?? 'null') as { token: string }).token);
  const ws = new WebSocket(`${url.replace(/^http/, 'ws')}/api/live/socket`, ['gp.v1', `gp.auth.${token}`]);
  socket = ws;
  let sessions: LiveSessionInfo[] = [];
  ws.addEventListener('message', (e) => {
    const m = JSON.parse(String(e.data)) as LiveServerMessage;
    if (m.type === 'sessions') sessions = m.sessions;
  });
  await new Promise((resolve) => ws.addEventListener('open', resolve));
  return { kiosk: () => sessions.find((s) => s.kiosk), send: (m: unknown) => ws.send(JSON.stringify(m)) };
}

test('a kiosk added by an Admin opens a presentation from a controller on black, goes free when ended, and shows its code again once disconnected', async () => {
  const url = await serve();
  const admin = await setUpAdmin(url);
  await createPresentation(admin, 'Gudstjänst');
  const presentationId = new URL(admin.url()).pathname.split('/').pop()!;
  kiosk = await launch({ server: url, env: { GP_KIOSK: '1' } });
  const screen = kiosk.page;

  // Not added: "Anslut till Gospel Presenter" and six digits, which the Admin claims by a name.
  await expect(screen.getByTestId('kiosk-add')).toContainText('Anslut till Gospel Presenter');
  const code = (await screen.getByTestId('kiosk-code').textContent())!;
  expect(code).toMatch(/^\d{6}$/);
  const claimed = await call(admin, 'POST', '/api/kiosks/claim', { code, name: 'Kyrksal' });
  expect(claimed.status).toBe(200);
  const kioskId = (claimed.body.kiosk as { id: string }).id;

  // Free: its name, and the QR code a phone scans, to the kiosk's page with a code (LIVE-R54).
  await expect(screen.getByTestId('kiosk-name')).toHaveText('Kyrksal');
  const qr = screen.getByTestId('kiosk-free').getByRole('img', { name: 'Skanna för att presentera' });
  const link = new URL((await qr.getAttribute('data-value'))!);
  expect(link.pathname).toBe(`/kiosk/${kioskId}`);
  const phone = await controller(url, admin);
  await expect.poll(() => phone.kiosk()?.presentationId, { message: 'the free kiosk reports its session' }).toBeNull();
  expect(phone.kiosk()!.kiosk).toBe(kioskId);

  // Opened with the code from the QR code: the kiosk presents, on black (LIVE-R55).
  phone.send({ type: 'open', sessionId: phone.kiosk()!.id, presentationId, code: link.searchParams.get('code') });
  await expect(screen.getByTestId('kiosk-slide')).toBeVisible();
  await expect.poll(() => phone.kiosk()?.presentationId).toBe(presentationId);
  expect(phone.kiosk()!.pointer.black).toBe(true);

  // Ended from the controller: free again, with its QR code (LIVE-R56).
  phone.send({ type: 'end', sessionId: phone.kiosk()!.id });
  await expect(qr).toBeVisible();
  await expect.poll(() => phone.kiosk()?.presentationId).toBeNull();

  // Koppla från: its token answers 401, and it shows a code to be added again (AUTH-R21).
  expect((await call(admin, 'DELETE', `/api/kiosks/${kioskId}`)).status).toBe(200);
  await expect(screen.getByTestId('kiosk-code')).toHaveText(/^\d{6}$/, { timeout: 30_000 });
});
