// The demo (docs/demo.md): the web app built with VITE_GP_DEMO=1, served as static files (gospelpresenter.com/demo/),
// run wholly in the visitor's browser. No sign-in, no server, no sync: a fixed local session opens a database in the
// browser's OPFS, filled with the demo's content on its first start. Without the flag every branch on `DEMO` is dead
// code, and the real app's build has none of it.
import type { Me } from '@gp/core';
import type { StoredSession } from '../auth/session.ts';
import type { Session } from '../db/protocol.ts';
import { dbFileName } from '../db/share.ts';
import { t } from '../i18n.ts';
import { currentRoute, href, type Route } from '../ui/router.ts';

declare const GP_DEMO: boolean;
/** Whether this build is the demo: vite.config.ts sets it from VITE_GP_DEMO, as a literal the bundler inlines. */
export const DEMO: boolean = GP_DEMO;

/** Where the real app is, for the band's link. */
export const REAL_APP = 'https://app.gospelpresenter.com';

const USER = 'demo-user';
/** How many times Börja om has been pressed in this browser: each start again is a new database file. */
const GENERATION = 'gp.demoGeneration';
/** Set once the demo's content is in the database of the generation it names. */
const SEEDED = 'gp.demoSeeded';

function stored(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function generation(): number {
  return Number(stored(GENERATION)) || 0;
}

/** The demo's organisation: a new one, and so a new database file, after each Börja om. */
const orgId = () => `demo-${generation()}`;

/** The demo's visitor as signed in: an Admin of the demo's own organisation, with no token. */
export function demoStored(): StoredSession {
  return { token: '', me: demoMe(t('demo.orgName')) };
}

/**
 * The page the demo opens: any of the app's, or the output; one outside the app (a sign-in, a public output, a kiosk),
 * which needs a server, is the start page instead. So is an address outside the demo's base: on GitHub Pages the site's
 * 404.html is the demo's page (docs/demo.md), for its deep links, and opens for any address the site does not have.
 */
export function demoRoute(): Route {
  const route = currentRoute();
  if (OUTSIDE.has(route.page) || !`${location.pathname}/`.startsWith(import.meta.env.BASE_URL)) {
    history.replaceState(null, '', href({ page: 'presentations' }));
    return { page: 'presentations' };
  }
  return route;
}

const OUTSIDE = new Set<Route['page']>(['watch', 'display', 'confirmEmail', 'oauthAllow', 'kiosk', 'kioskAdd', 'invite', 'signedIn', 'signIn']);

function demoMe(orgName: string): Me {
  return {
    userId: USER,
    name: 'Demo',
    email: null,
    emailConfirmed: false,
    role: 'admin',
    superAdmin: false,
    superUntil: null,
    mcp: false,
    orgId: orgId(),
    orgName,
    sessionId: 'demo',
  };
}

/** The demo's session for the database worker: nothing to sync with, so no token and no device. */
export function demoSession(): Session {
  return { userId: USER, orgId: orgId(), role: 'admin', token: '', device: null, demo: true };
}

/** Whether this generation's database still waits for the demo's content. */
export function demoNeedsContent(): boolean {
  return stored(SEEDED) !== orgId();
}

export function demoContentAdded() {
  try {
    localStorage.setItem(SEEDED, orgId());
  } catch {
    // Storage refused: the next start adds the content again, to a database that kept nothing either.
  }
}

/**
 * Börja om: the next start opens a new, empty database, which gets the demo's content again. The page reloads, so
 * this window's worker lets go of the old file, which the next start deletes (`dropOldDemos`).
 */
export function startDemoAgain() {
  nextGeneration();
  location.assign(import.meta.env.BASE_URL);
}

/** The next start opens a new database file: after Börja om, or content that failed halfway, so none is added twice. */
export function nextGeneration() {
  try {
    localStorage.setItem(GENERATION, String(generation() + 1));
  } catch {
    // Storage refused: nothing was kept, so the reload starts again anyway.
  }
}

/**
 * Deletes the files of the generations before this one from OPFS. Best effort: a file another tab still holds stays
 * until a later start, and a browser without OPFS has nothing to delete.
 */
export async function dropOldDemos(): Promise<void> {
  try {
    const keep = dbFileName({ userId: USER, orgId: orgId() });
    const root = await navigator.storage.getDirectory();
    const prefix = dbFileName({ userId: USER, orgId: 'demo-' }).replace(/\.db$/, '');
    // `keys()` is missing from TypeScript's DOM types for a directory handle.
    for await (const name of (root as unknown as { keys(): AsyncIterable<string> }).keys()) {
      if (name.startsWith(prefix) && !name.startsWith(keep)) await root.removeEntry(name, { recursive: true }).catch(() => undefined);
    }
  } catch {
    // No OPFS here, or refused: nothing to delete.
  }
}
