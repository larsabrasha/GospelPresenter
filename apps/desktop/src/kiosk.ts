// The desktop app in kiosk mode (docs/kiosk.md; spec 04 §11): `--kiosk`, an argument the kiosk's Linux image passes
// (`GP_KIOSK=1` in development and the e2e tests). One window, full screen, no menu, every key swallowed: there is no
// way out in the app. The ways out are outside it: Koppla från and Starta om from a phone, a text console at the
// machine, SSH. Always a client of a server (our cloud unless one is saved or GP_SERVER names one), never the host.
// Locked only when installed (Lars, 2026-12-17): in development the kiosk is an ordinary window with the keys and the
// menu, as Electron's kiosk mode on a Mac takes the app switcher, the Dock and Force Quit from the whole computer.
import { app, Menu, type BrowserWindow } from 'electron';

export const kioskMode = process.argv.includes('--kiosk') || process.env.GP_KIOSK === '1';

/** The installed app locks the screen and the keys; a development run does not. */
const locked = app.isPackaged;

/** The window's options in kiosk mode: full screen on the display when locked, black until the page paints. */
export function kioskWindowOptions(hidden: boolean) {
  const full = locked && !hidden;
  return { kiosk: full, fullscreen: full, autoHideMenuBar: true, backgroundColor: '#000000' };
}

/**
 * Makes `win` the kiosk's one screen: when locked, no menu, and no key reaches the page or a shortcut (Esc, Ctrl+W,
 * Ctrl+R, Alt+F4 where Electron answers it, the developer tools). A page that fails to load is loaded again by itself:
 * no one stands at the kiosk to press Försök igen.
 */
export function makeKiosk(win: BrowserWindow, url: () => string, log: (entry: object) => void) {
  if (locked) {
    Menu.setApplicationMenu(null);
    win.setMenuBarVisibility(false);
    win.webContents.on('before-input-event', (e) => e.preventDefault());
  }
  win.webContents.on('did-fail-load', (_e, code, _text, _url, mainFrame) => {
    if (!mainFrame) return;
    log({ event: 'kiosk-load-failed', code });
    setTimeout(() => void win.loadURL(url()).catch(() => undefined), 5000);
  });
}

/**
 * Starta om (LIVE-R59): the app quits and starts again, with the same arguments. Under GP_KIOSK_SUPERVISED (the
 * Linux image, scripts/kiosk/setup-debian.sh) it only quits: cage ends with its app, so a relaunched copy would have
 * no screen, and the image's loop starts it again.
 */
export function restartKiosk(log: (entry: object) => void) {
  log({ event: 'kiosk-restart' });
  if (process.env.GP_KIOSK_SUPERVISED !== '1') app.relaunch();
  app.exit(0);
}
