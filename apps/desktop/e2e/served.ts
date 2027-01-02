// The server alone, as the cloud's is, and its first Admin in a browser: for what needs a sign-in of one's own there,
// which a device paired with a desktop host does not have.
import { spawn, type ChildProcess } from 'node:child_process';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, type Page } from '@playwright/test';
import type { NewFeatureList } from '@gp/core';
import { copyOfWebApp, testPort, type PasskeyBrowser } from './apps.ts';
import { FIRST_START_MS } from './flows.ts';
import { testDir } from './temp.ts';

const SETUP_TOKEN = 'gpst_e2e-setup-token';

/** `pnpm --filter @gp/desktop serve` with passkeys: the server alone, no pairing, on localhost. `node` and `env` are a test's own. */
export async function serve({ node = [], env = {} }: { node?: string[]; env?: Record<string, string> } = {}): Promise<{ url: string; server: ChildProcess }> {
  const port = testPort();
  const url = `http://localhost:${port}`;
  const server = spawn(process.execPath, [...node, 'dist/serve.mjs'], {
    env: { ...process.env, PORT: String(port), GP_DATA_DIR: testDir('gp-serve-'), GP_SETUP_TOKEN: SETUP_TOKEN, GP_PASSKEY_RP_ID: 'localhost', GP_PASSKEY_ORIGINS: url, GP_LAN: '', GP_GOOGLE_CLIENT_ID: '', ...env },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  await new Promise<void>((resolve, reject) => {
    server.stdout.on('data', (c: Buffer) => String(c).includes('Gospel Presenter:') && resolve());
    server.once('exit', (code) => reject(new Error(`serve exited with ${code}`)));
  });
  return { url, server };
}

/** Changes a text of a built file, and says so when it is not there: a build that looks otherwise would test nothing. */
function changed(source: string, from: RegExp, to: string): string {
  if (!from.test(source)) throw new Error(`the build has no ${from}`);
  return source.replace(from, () => to);
}

/**
 * The same with `features` in the list of new features (packages/core/src/features.ts), which may be empty: in the
 * server's build as Node loads it, and in a copy of the web app's. `setting` is the server's own.
 */
export async function serveWithFeatures(features: NewFeatureList, setting: 'on' | 'off' = 'off'): Promise<{ url: string; server: ChildProcess }> {
  const rows = JSON.stringify(features);
  const hook = `import { registerHooks } from 'node:module';
    registerHooks({ load(url, context, next) {
      const loaded = next(url, context);
      if (!url.endsWith('/dist/serve.mjs')) return loaded;
      const source = String(loaded.source);
      if (!source.includes('NEW_FEATURES = {')) throw new Error('the build has no list of new features');
      return { ...loaded, source: source.replace('NEW_FEATURES = {', () => ${JSON.stringify(`NEW_FEATURES = {${rows.slice(1, -1)},`)}) };
    } });`;
  const { dir } = copyOfWebApp();
  const assets = join(dir, 'assets');
  const main = readdirSync(assets).find((f) => f.endsWith('.js') && readFileSync(join(assets, f), 'utf8').includes('/api/new-features?'));
  if (!main) throw new Error('the web app asks for no new features');
  // `installNewFeatures(whose, list = NEW_FEATURES)`: its list, as the minifier writes it.
  const source = readFileSync(join(assets, main), 'utf8');
  writeFileSync(join(assets, main), changed(source, /(?<=function\(\w+,\w+=)[\w$]+(?=\)\{if\(!Object\.keys\(\w+\)\.length\)return)/, rows));
  return serve({ node: ['--import', `data:text/javascript,${encodeURIComponent(hook)}`], env: { GP_WEB_ROOT: dir, GP_NEW_FEATURES: setting } });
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
