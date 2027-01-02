import { cpSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { _electron as electron, chromium, type ElectronApplication, type Page } from '@playwright/test';
import { workerPort } from './ports.ts';
import { testDir } from './temp.ts';
import { appCallbackLink, startFakeGoogle, TestBrowser, type FakeAccount, type FakeGoogle } from '../../server/test/fake-google.ts';

/**
 * A copy of the built web app, for a host started with it as GP_WEB_ROOT; `mark` makes it another build, as the
 * page sees it: its index.html's `gp-build` (vite.config.ts) and its service worker's version.
 */
export function copyOfWebApp(): { dir: string; mark: (build: string) => void } {
  const dir = testDir('gp-web-');
  cpSync(join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'web', 'dist'), dir, { recursive: true });
  const edit = (file: string, from: RegExp, to: string) => writeFileSync(join(dir, file), readFileSync(join(dir, file), 'utf8').replace(from, to));
  return {
    dir,
    mark(build) {
      edit('index.html', /<meta name="gp-build" content="[^"]*"/, `<meta name="gp-build" content="${build}"`);
      edit('sw.js', /"version":"[0-9a-z]+"/, `"version":"${build}"`);
    },
  };
}

/** Chromium's switch that keeps the tests' audio and video out of the speakers (Lars, 2026-11-02). */
export const MUTED = ['--mute-audio'];

/**
 * A port for a host or server in a test. Workers run side by side, so each takes its own range
 * (`workerPort`), and within it the next port each time (a random start, as a host from an earlier run
 * may still be closing).
 */
let nextPort = Math.floor(Math.random() * 1_000);
export function testPort(): number {
  return workerPort(Number(process.env.TEST_PARALLEL_INDEX ?? 0), nextPort++);
}

let google: FakeGoogle | undefined;
/** The fake Google every host in this worker signs in against (it never reaches the internet). */
export async function fakeGoogle(): Promise<FakeGoogle> {
  return (google ??= await startFakeGoogle());
}

export interface Desktop {
  app: ElectronApplication;
  page: Page;
  base: string;
  dataDir: string;
  /** The host's port (undefined for a client). */
  port: number | undefined;
  /** JSON events the main process printed, e.g. blocked requests. */
  events: Record<string, unknown>[];
}

/**
 * Starts the desktop app: as the host (embedded server) by default, or as a
 * client of `server`. A fresh data directory unless one is given. `memory`
 * keeps the pages' databases in memory, as where OPFS is missing. `lang`: the
 * computer's language, which a date or time field is written in. The page
 * starts wherever the app does: setup, sign-in, pairing or the app itself.
 */
export async function launch(
  opts: { server?: string; dataDir?: string; port?: number; memory?: boolean; lan?: boolean; lang?: string; env?: Record<string, string> } = {},
): Promise<Desktop> {
  const dataDir = opts.dataDir ?? testDir('gp-desktop-');
  const env: Record<string, string> = { ...(process.env as Record<string, string>), GP_DATA_DIR: dataDir };
  if (opts.server) env.GP_SERVER = opts.server;
  // A host gets a port of its own, so a host left running elsewhere does not collide; pass it again to restart on it.
  const port = opts.server ? undefined : (opts.port ?? testPort());
  if (port) env.GP_PORT = String(port);
  if (opts.memory) env.GP_STORAGE = 'memory';
  // Never our own cloud: in its place an address nothing answers at, unless a test gives one (desktop-connect.spec.ts).
  env.GP_CLOUD = 'http://127.0.0.1:9';
  Object.assign(env, opts.env);
  // No visible window: the tests never take focus or a screen from whoever is at the computer. GP_E2E_VISIBLE=1 shows them.
  if (process.env.GP_E2E_VISIBLE !== '1') env.GP_HIDDEN_WINDOWS = '1';
  if (opts.lan) env.GP_LAN = '1';
  else delete env.GP_LAN;
  const fake = await fakeGoogle();
  Object.assign(env, { GP_GOOGLE_CLIENT_ID: fake.clientId, GP_GOOGLE_CLIENT_SECRET: fake.clientSecret, GP_GOOGLE_TEST_ISSUER: fake.url });
  const app = await electron.launch({ args: [...MUTED, ...(opts.lang ? [`--lang=${opts.lang}`] : []), 'dist/main.mjs'], env });
  const events: Record<string, unknown>[] = [];
  const ready = new Promise<string>((resolve, reject) => {
    // An app that quits before it is ready (a port still taken, say) fails the launch instead of leaving it waiting.
    let stderr = '';
    app.process().stderr?.on('data', (chunk: Buffer) => void (stderr = (stderr + String(chunk)).slice(-2000)));
    app.process().once('exit', (code) => reject(new Error(`the app quit (${code}) before it was ready:\n${stderr}`)));
    app.process().stdout!.on('data', (chunk: Buffer) => {
      for (const line of String(chunk).split('\n')) {
        if (!line.startsWith('{')) continue;
        const e = JSON.parse(line) as Record<string, unknown>;
        events.push(e);
        if (e.event === 'ready') resolve(String(e.base));
      }
    });
  });
  const base = await ready;
  // The system browser is this test: the URL the app would open is kept for `browserSignIn` instead. And a test that
  // ends with something unsaved closes all the same: the question of closing.ts, the one asked over a window, is Stäng ändå.
  await app.evaluate(({ shell, dialog }) => {
    const urls: string[] = [];
    (globalThis as { gpOpened?: string[] }).gpOpened = urls;
    shell.openExternal = async (url: string) => void urls.push(url);
    const show = dialog.showMessageBox as (...args: unknown[]) => Promise<Electron.MessageBoxReturnValue>;
    dialog.showMessageBox = (...args: unknown[]) => (args.length > 1 ? Promise.resolve({ response: 1, checkboxChecked: false }) : show(...args));
  });
  const page = await app.firstWindow();
  // Playwright takes every file picker, from the start and all the while: it otherwise begins with each
  // `waitForEvent('filechooser')` and ends after it, and a key pressed beside that can reach the page first; the system's
  // own picker opened then, unseen by the test.
  page.on('filechooser', () => {});
  await page.waitForLoadState('domcontentloaded');
  return { app, page, base, dataDir, port, events };
}

/** The next URL the app opened in the "system browser". */
export async function opened(d: Desktop): Promise<string> {
  for (let i = 0; i < 200; i++) {
    const url = await d.app.evaluate(() => (globalThis as { gpOpened?: string[] }).gpOpened?.shift());
    if (url) return url;
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error('the app opened no sign-in in the system browser');
}

/**
 * What the system browser and the operating system do in a sign-in (spec 01
 * device sign-in): open the URL the app asked for, sign in at Google as
 * `who`, and hand the `#app-callback` link of the server's page back to the
 * app as an open-url event. Returns that page, for a refusal.
 */
export async function browserSignIn(d: Desktop, who: FakeAccount): Promise<{ html: string; link: string | null }> {
  const url = await opened(d);
  (await fakeGoogle()).next(who);
  const page = await new TestBrowser().open(url);
  const link = appCallbackLink(page.html);
  if (link) await d.app.evaluate(({ app }, l) => app.emit('open-url', { preventDefault() {} }, l), link);
  return { html: page.html, link };
}

/** A browser that runs WebAuthn against a CDP virtual authenticator (a platform authenticator with user verification). */
export interface PasskeyBrowser {
  page: Page;
  /** Replaces the authenticator with a new, empty one: another device. */
  newDevice(): Promise<void>;
  close(): Promise<void>;
}

/**
 * A real Chromium (Playwright's) that plays the system browser, or a plain
 * browser tab, with Chromium's virtual authenticator in place of Touch ID.
 * Not an Electron window: there, with the same virtual authenticator,
 * making a passkey worked but signing in with it (a discoverable passkey,
 * no username) was refused, as Electron lacks Chrome's passkey UI. That is
 * one more reason the app runs ceremonies in the system browser.
 */
export async function passkeyBrowser(): Promise<PasskeyBrowser> {
  const browser = await chromium.launch({ args: MUTED });
  const page = await (await browser.newContext()).newPage();
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('WebAuthn.enable', { enableUI: false });
  let authenticatorId = '';
  const newDevice = async () => {
    if (authenticatorId) await cdp.send('WebAuthn.removeVirtualAuthenticator', { authenticatorId });
    ({ authenticatorId } = await cdp.send('WebAuthn.addVirtualAuthenticator', {
      options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true },
    }));
  };
  await newDevice();
  return { page, newDevice, close: () => browser.close() };
}

/**
 * The system browser's part of a passkey sign-in (spec 01 device sign-in):
 * opens the URL the app asked for, where the server's page runs the
 * ceremony at once, and hands the callback link, if any, back to the app as
 * the operating system would (an open-url event). Returns the page's outcome
 * (`data-result`) and the link.
 */
export async function browserPasskey(d: Desktop, browser: PasskeyBrowser): Promise<{ url: string; result: string; link: string | null }> {
  const url = await opened(d);
  const { page } = browser;
  // The page then tries to open the app's link, which a browser without the app installed ignores.
  await page.goto(url, { waitUntil: 'commit' });
  await page.locator('body[data-result]').waitFor({ timeout: 15_000 });
  const result = (await page.locator('body').getAttribute('data-result'))!;
  const link = result === 'ok' ? await page.locator('#app-callback').getAttribute('href') : null;
  if (link) await d.app.evaluate(({ app }, l) => app.emit('open-url', { preventDefault() {} }, l), link);
  return { url, result, link };
}
