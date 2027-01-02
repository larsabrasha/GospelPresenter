// Which of the new features not approved yet are on here (docs/new-features.md). The server says it, and nothing in the
// address does. Someone signed in has their own answer, kept on the device with their session, so the app opens as it
// was, also without a network; a page nobody is signed in on starts with them off and is told the organisation's, or
// everyone's.
import { useSyncExternalStore } from 'react';
import { NEW_FEATURES, type NewFeatureList, type NewFeatureName } from '@gp/core';
import { api } from './auth/api.ts';
import { keepNewFeatures, type StoredSession } from './auth/session.ts';
import { NAVIGATED, type Route } from './ui/router.ts';

/** How often a page that is shown asks; also when it is shown again, and when the network comes back. */
const ASK_MS = 10 * 60_000;

/** Whose features a page shows: the session's it opened with, the organisation's an output or a kiosk names, or everyone's. */
export type NewFeaturesOf = { session: StoredSession } | { output: `${'watch' | 'display' | 'screen' | 'kiosk'}=${string}` } | 'everyone';

/** Whose they are on the page `route`; `guest`: a kiosk's page as its guest, though the phone is signed in. */
export function newFeaturesOf(route: Route, stored: StoredSession | null, guest: boolean): NewFeaturesOf {
  if (route.page === 'watch') return { output: `watch=${encodeURIComponent(route.code)}` };
  if (route.page === 'display') return 'everyone'; // Display.tsx says which screen it is, once it knows
  if (route.page === 'kiosk' && (!stored || guest)) return { output: `kiosk=${encodeURIComponent(route.id)}` };
  return stored ? { session: stored } : 'everyone';
}

let of: NewFeaturesOf = 'everyone';
let on: ReadonlySet<string> = new Set();
/** The server's answer, until the page shows all of it. */
let answer: ReadonlySet<string> | null = null;
let holds = 0;
let presenting = () => false;
let installed = false;
const listeners = new Set<() => void>();

/** The latest question's number: an older one's answer that arrives after it is let go. */
let latest = 0;

const pathOf = (whose: NewFeaturesOf) => {
  if (whose === 'everyone') return '/api/new-features'; // not `/api/auth/state`, which a desktop host refuses a device not paired
  if ('output' in whose) return `/api/new-features?${whose.output}`;
  return whose.session.me.role === 'kiosk' ? '/api/kiosk/me' : '/api/auth/me';
};

/** Asks the server, with the page's own session. No answer (no network, an error) changes nothing; an older server's answer names none. */
async function ask(): Promise<void> {
  const mine = ++latest;
  const r = await api<{ newFeatures?: unknown }>('GET', pathOf(of), undefined, typeof of === 'object' && 'session' in of ? { token: of.session.token } : {}).catch(() => null);
  if (!r?.body || r.error || mine !== latest) return;
  const names = r.body.newFeatures;
  answer = new Set(Array.isArray(names) ? names : []);
  take(false);
}

/**
 * Takes the answer, unless this window presents or controls a presentation: then it waits, and is not kept either, so a
 * reload meanwhile opens the same. What was turned on shows at once; what was turned off goes as the page `moved` to
 * another, not from under who is using it. A page nobody is signed in on never moves, and takes both.
 */
function take(moved: boolean) {
  if (!answer || holds > 0 || presenting()) return;
  const names = answer;
  const signedIn = typeof of === 'object' && 'session' in of ? of.session.me : null;
  if (signedIn) keepNewFeatures(signedIn.sessionId, [...names]);
  const leaving = signedIn && signedIn.role !== 'kiosk' && !moved ? [...on].filter((name) => !names.has(name)) : [];
  if (!leaving.length) answer = null;
  on = new Set([...names, ...leaving]);
  for (const fn of listeners) fn();
}

/**
 * Starts with what the device keeps of `whose`, and asks: now, every ten minutes while the page is shown, when it is
 * shown again and when the network comes back. With an empty list there is nothing to ask. Once per window; `list` is
 * the tests' own.
 */
export function installNewFeatures(whose: NewFeaturesOf, list: NewFeatureList = NEW_FEATURES): void {
  if (!Object.keys(list).length) return;
  installed = true;
  of = whose;
  const kept = typeof whose === 'object' && 'session' in whose ? whose.session.me.newFeatures : null;
  on = new Set(Array.isArray(kept) ? kept : []);
  void ask();
  const askIfShown = () => document.visibilityState === 'visible' && void ask();
  setInterval(askIfShown, ASK_MS);
  addEventListener('online', () => void ask());
  document.addEventListener('visibilitychange', askIfShown);
  addEventListener(NAVIGATED, () => take(true));
  addEventListener('popstate', () => take(true));
}

/** The page came to be another's: a screen that was paired, or let go. */
export function showNewFeaturesOf(whose: NewFeaturesOf): void {
  of = whose;
  if (installed) void ask();
}

/** Holds the answers back while this window presents; they are taken once it has ended. */
export function holdWhilePresenting(live: { readonly pointer: { presentationId: string | null }; subscribe(fn: () => void): unknown }): void {
  presenting = () => live.pointer.presentationId !== null;
  live.subscribe(() => take(false));
}

/** Holds them back while it is held (a window controlling another's presentation); the result lets go. */
export function holdNewFeatures(): () => void {
  holds++;
  return () => {
    holds--;
    take(false);
  };
}

const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => void listeners.delete(fn);
};

/** Whether the new feature `name` is on here, drawn again when that changes: `useNewFeature('name') && <Button />`. */
export function useNewFeature(name: NewFeatureName): boolean {
  const isOn = () => on.has(name);
  return useSyncExternalStore(subscribe, isOn, isOn);
}
