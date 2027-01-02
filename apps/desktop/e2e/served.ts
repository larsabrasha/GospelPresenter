// The server alone, as the cloud's is, and its first Admin in a browser: for what needs a sign-in of one's own there,
// which a device paired with a desktop host does not have.
import { spawn, type ChildProcess } from 'node:child_process';
import { expect, type Page } from '@playwright/test';
import { testPort, type PasskeyBrowser } from './apps.ts';
import { FIRST_START_MS } from './flows.ts';
import { testDir } from './temp.ts';

const SETUP_TOKEN = 'gpst_e2e-setup-token';

/** `pnpm --filter @gp/desktop serve` with passkeys: the server alone, no pairing, on localhost. */
export async function serve(): Promise<{ url: string; server: ChildProcess }> {
  const port = testPort();
  const url = `http://localhost:${port}`;
  const server = spawn(process.execPath, ['dist/serve.mjs'], {
    env: { ...process.env, PORT: String(port), GP_DATA_DIR: testDir('gp-serve-'), GP_SETUP_TOKEN: SETUP_TOKEN, GP_PASSKEY_RP_ID: 'localhost', GP_PASSKEY_ORIGINS: url, GP_LAN: '', GP_GOOGLE_CLIENT_ID: '' },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  await new Promise<void>((resolve, reject) => {
    server.stdout.on('data', (c: Buffer) => String(c).includes('Gospel Presenter:') && resolve());
    server.once('exit', (code) => reject(new Error(`serve exited with ${code}`)));
  });
  return { url, server };
}

/**
 * The first Admin, set up with a passkey in a browser, the database in memory: signed in just now, as adding a kiosk
 * and superadminläge need (AUTH-R20). `before` the page is opened, what the test needs in place by then.
 */
export async function setUpAdmin(browser: PasskeyBrowser, url: string, before?: (page: Page) => Promise<void>): Promise<Page> {
  const page = browser.page;
  await before?.(page);
  await page.goto(`${url}/?storage=memory`);
  await page.getByLabel('Ditt namn').fill('Anna');
  await page.getByLabel('Organisationens namn').fill('Lilla Kyrkan');
  await page.getByLabel('Installationskod').fill(SETUP_TOKEN);
  await page.getByRole('button', { name: 'Kom igång' }).click();
  await page.getByRole('button', { name: 'Skapa passkey' }).click();
  await expect(page.getByTestId('me')).toHaveAccessibleName('Anna · Lilla Kyrkan', { timeout: FIRST_START_MS });
  return page;
}
