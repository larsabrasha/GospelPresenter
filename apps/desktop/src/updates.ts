// Newer versions from the app's GitHub releases (electron-updater; update-mode.ts says how each installation takes
// one). The feed is the published releases' latest*.yml / beta*.yml: a draft is never offered, and a beta finds betas
// (electron-updater's allowPrerelease follows the running version). Checked soon after the start and every few hours,
// as the computer is often on all week (ADR 0002 (16)). Nothing restarts the app on its own: a downloaded version is
// installed as the app quits, or when the page's button asks, which the page never shows while presenting (ADR 0002
// (17)).
import { autoUpdater } from 'electron-updater';
import { releaseUrl, type UpdateMode, type UpdateState } from './update-mode.ts';

/** After the start has had the network to itself (spec 06 DESK-R12). */
const FIRST_CHECK_MS = 2 * 60_000;
const CHECK_MS = 6 * 60 * 60_000;

export interface Updates {
  state(): UpdateState | null;
  /** Quits and installs a downloaded version, the app starting again; false with none downloaded. */
  install(): boolean;
}

const stateOf = (kind: UpdateState['kind'], version: string): UpdateState => ({ kind, version, url: releaseUrl(version) });

/** The state as it stands, and `restart` for a version downloaded: the real updater and the tests' stand-in alike. */
function updates(state: () => UpdateState | null, restart: (version: string) => void): Updates {
  return {
    state,
    install() {
      const now = state();
      if (now?.kind !== 'ready') return false;
      restart(now.version);
      return true;
    },
  };
}

/**
 * The e2e tests' stand-in, from `GP_TEST_UPDATE` in a development build: `ready:2.0.1` or `available:2.0.1`, known
 * from the start; installing only says so (an `update-install` event).
 */
export function testUpdates(given: string, log: (event: object) => void): Updates {
  const [kind, version = ''] = given.split(':');
  const state = kind === 'ready' || kind === 'available' ? stateOf(kind, version) : null;
  return updates(
    () => state,
    (v) => log({ event: 'update-install', version: v }),
  );
}

/**
 * `runAfter` false: the installed version is not started by the updater (the kiosk under cage, whose loop starts it
 * again with its own arguments; a copy the updater started would have no screen and no --kiosk).
 */
export function startUpdates(mode: UpdateMode, changed: (state: UpdateState) => void, log: (event: object) => void, runAfter = true): Updates {
  if (mode === 'off') return updates(() => null, () => undefined);
  let state: UpdateState | null = null;
  const set = (next: UpdateState) => {
    state = next;
    log({ event: 'update', ...next });
    changed(next);
  };
  autoUpdater.logger = null;
  autoUpdater.autoDownload = mode === 'install';
  autoUpdater.autoInstallOnAppQuit = mode === 'install';
  if (mode === 'notify') autoUpdater.on('update-available', (info) => set(stateOf('available', info.version)));
  else autoUpdater.on('update-downloaded', (info) => set(stateOf('ready', info.version)));
  // No network, GitHub down, a release without its feed: the next check tries again.
  autoUpdater.on('error', (e: Error) => log({ event: 'update-error', message: e.message }));
  // Not again with a version downloaded; electron-updater itself holds a check back while one runs.
  const check = () => state?.kind !== 'ready' && void autoUpdater.checkForUpdates().catch(() => undefined);
  setTimeout(check, FIRST_CHECK_MS);
  setInterval(check, CHECK_MS);
  // Silent (no installer's pages on Windows), and the app starts again.
  return updates(
    () => state,
    () => autoUpdater.quitAndInstall(true, runAfter),
  );
}
