// Leaving the page with everything saved (docs/desktop-app.md, "Closing"; spec 06 DESK-R18): the desktop app's window
// asks before it closes, the app's own reloads wait, and a browser, which waits for nothing, asks the person. A change
// is only in the page for the 500 ms a field waits, then only in the database's worker, and both end with the page.
import { t } from './i18n.ts';

/** How long a save may take before the page says it could not; shorter than the window waits (the desktop's closing.ts). */
const SAVE_WITHIN_MS = 2_000;

/** What saves a field's text: nothing when there is none to save, else whether it was stored. */
export type Flush = () => void | Promise<boolean>;

/** What saves a page's unsaved edits when it leaves (an editor's field, AutoSave.tsx), before the worker ends. */
export const beforeLeaving = new Set<Flush>();

/** The database, as far as leaving needs it (db.ts). */
interface Saves {
  /** Whether every change is stored where it outlives the page, within `withinMs`. */
  saved(withinMs: number): Promise<boolean>;
  /** Whether a change is not stored so now. */
  readonly unsaved: boolean;
}

let saves: Saves | null = null;

const flushAll = (): Promise<boolean>[] => [...beforeLeaving].map((flush) => flush()).filter((saving) => saving !== undefined);

/** Saves what is typed and changed, now: false when something could not be, or not within `withinMs`. Nothing to save without a database. */
export async function saveNow(withinMs = SAVE_WITHIN_MS): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<false>((resolve) => (timer = setTimeout(() => resolve(false), withinMs)));
  const all = async () => {
    const until = Date.now() + withinMs;
    const fields = await Promise.all(flushAll());
    return fields.every(Boolean) && (!saves || (await saves.saved(until - Date.now())));
  };
  try {
    return await Promise.race([all(), late]);
  } catch {
    return false; // the worker is gone
  } finally {
    clearTimeout(timer);
  }
}

/** Whether leaving now would lose something. */
const unsaved = (): boolean => flushAll().length > 0 || !!saves?.unsaved;

/**
 * Saves, and answers whether the page may go: asks when something could not be saved. To be asked before anything is
 * done that a page that stays should not have: a session ended or changed, at the server or here.
 */
export async function okToLeave(): Promise<boolean> {
  return (await saveNow()) || !unsaved() || window.confirm(t('leaving.unsaved'));
}

/** Set once the page goes with what it has: asked already, a browser does not ask again. */
let going = false;

/** Runs `go`, a reload or another page loaded, once `okToLeave` has said yes. */
export function leaveNow(go: () => void): void {
  going = true;
  go();
}

/** Saves, then runs `go`, a reload or another page loaded; asks first when something could not be saved. */
export async function leaveWhenSaved(go: () => void): Promise<void> {
  if (await okToLeave()) leaveNow(go);
}

/** Once per window that edits, with its database. */
export function installLeaving(database: Saves): void {
  saves = database;
  // The desktop app's window waits for the answer before it closes, so no `beforeunload`: Electron cancels silently.
  if (window.gpDesktop) return window.gpDesktop.onSaveNow?.(() => saveNow());
  going = false;
  // The save goes on while the browser asks, so staying a moment is enough.
  addEventListener('beforeunload', (e) => {
    if (!going && unsaved()) e.preventDefault();
  });
}
