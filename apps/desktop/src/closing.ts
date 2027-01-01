// Closing the window or quitting the app with everything saved (docs/desktop-app.md, "Closing"; spec 06 DESK-R18). What
// was typed last is only in the page for a moment, and goes with it: so the window asks the page to save first, and
// closes when it answers. Electron lets `close` and `before-quit` be held back and done again
// (https://www.electronjs.org/docs/latest/api/browser-window#event-close). A page that does not answer never keeps the
// app open, and one that could not save asks the person, unless the computer is being turned off.
import { app, dialog, ipcMain, powerMonitor, type BrowserWindow, type IpcMainEvent } from 'electron';

/** How long the page may take; longer than it gives its own saving (apps/web leaving.ts), so it is silent only if it hangs. */
const ANSWER_WITHIN_MS = 3_000;
/** How long after the computer said it is turning off a question is held back: it may be stopped by another app. */
const TURNING_OFF_MS = 60_000;

type Answer = 'saved' | 'unsaved' | 'silent';

/** Asks the page to save what it has, now. */
function askPage(win: BrowserWindow): Promise<Answer> {
  const page = win.webContents;
  // A crashed page has nothing left to save.
  if (page.isCrashed()) return Promise.resolve('silent');
  return new Promise((resolve) => {
    const done = (answer: Answer) => {
      clearTimeout(timer);
      ipcMain.off('save-now-done', heard);
      page.off('render-process-gone', gone);
      resolve(answer);
    };
    const heard = (e: IpcMainEvent, saved: unknown) => e.sender === page && done(saved === true ? 'saved' : 'unsaved');
    const gone = () => done('silent');
    const timer = setTimeout(gone, ANSWER_WITHIN_MS);
    ipcMain.on('save-now-done', heard);
    page.on('render-process-gone', gone);
    page.send('save-now');
  });
}

/** Told in the system's language, as main.ts's own question is. */
async function closeAnyway(win: BrowserWindow): Promise<boolean> {
  const sv = app.getLocale().startsWith('sv');
  const { response } = await dialog.showMessageBox(win, {
    type: 'warning',
    message: sv ? 'Allt är inte sparat' : 'Not everything is saved',
    detail: sv ? 'Det sista som ändrades kunde inte sparas. Det försvinner om appen stängs nu.' : 'The last changes could not be saved. They will be lost if the app closes now.',
    buttons: sv ? ['Fortsätt redigera', 'Stäng ändå'] : ['Keep editing', 'Close anyway'],
    defaultId: 0,
    cancelId: 0,
  });
  return response === 1;
}

/** Has the main window, and the app with it, close only once its page has saved. Its outputs stay until then. */
export function saveBeforeClosing(win: BrowserWindow, log: (event: object) => void) {
  let state: 'open' | 'saving' | 'asking' | 'leaving' = 'open';
  let turningOff = false;
  // Listened to, never held back: it only says that nobody is there to answer a question.
  powerMonitor.on('shutdown', () => {
    turningOff = true;
    setTimeout(() => (turningOff = false), TURNING_OFF_MS);
  });

  const leave = async () => {
    state = 'saving';
    const answer = await askPage(win);
    log({ event: 'closing', answer });
    if (answer === 'unsaved' && !turningOff) {
      state = 'asking';
      const close = await closeAnyway(win);
      if (state !== 'asking') return; // the computer was turned off meanwhile
      if (!close) {
        state = 'open';
        return;
      }
    }
    state = 'leaving';
    // A page that hangs would hold a close back for good, now or after it answered: `destroy` asks it nothing.
    if (answer === 'silent') win.destroy();
    else setTimeout(() => !win.isDestroyed() && win.destroy(), ANSWER_WITHIN_MS);
    app.quit();
  };

  const hold = (e: { preventDefault(): void }) => {
    if (state === 'asking' && turningOff) state = 'leaving';
    if (state === 'leaving' || win.isDestroyed()) return;
    e.preventDefault();
    if (state === 'open') void leave();
  };
  win.on('close', hold);
  // Before any window closes, so an output shows on while the page saves, and stays if the app does.
  app.on('before-quit', hold);
}
