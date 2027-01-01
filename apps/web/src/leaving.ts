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

/** Saves, then runs `go`, a reload or another page loaded; asks first when something could not be saved. */
export async function leaveWhenSaved(go: () => void): Promise<void> {
  // A browser asks by itself, at its `beforeunload`.
  if ((await saveNow()) || !window.gpDesktop || window.confirm(t('leaving.unsaved'))) go();
}

/** Once per window that edits, with its database. */
export function installLeaving(database: Saves): void {
  saves = database;
  // The desktop app's window waits for the answer before it closes, so no `beforeunload`: Electron cancels silently.
  if (window.gpDesktop) return window.gpDesktop.onSaveNow?.(() => saveNow());
  // The save goes on while the browser asks, so staying a moment is enough.
  addEventListener('beforeunload', (e) => {
    if (flushAll().length > 0 || database.unsaved) e.preventDefault();
  });
}
