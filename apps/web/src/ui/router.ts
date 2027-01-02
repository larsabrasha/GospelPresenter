import { useEffect, useState } from 'react';
import { movedPage } from '../newBuild.ts';
import { arrive } from './cameBack.ts';

// Path routes through the History API (`/songs`, `/admin/images`, ...). The
// server answers every address that is not a file or an API path with the
// app's index.html, so a reload or a pasted link lands on the right page.
// The server's own paths are all under `/api/`, so no page can collide with
// one. The presentations are the start page, `/`. Admin pages, the songs among them, live under
// `/admin/`, as in the current app; `/songs` from before still opens them. They and Mina inställningar
// open as Inställningar, in place of the page the user was on, which stays as it was under them
// (`isAdminPage`, `closeAdmin`; docs/layout-2-0.md). Secrets stay in the
// fragment, which no server sees: an invite is `/invite#{token}`.

/**
 * The kinds the trash holds so far, in the order the filter shows them (spec 03 section 5): as the app has them, the
 * start page's events and presentations first, the libraries in Inställningar's order, the templates last (Lars,
 * 2026-12-13).
 */
export const TRASH_KINDS = ['Event', 'Presentation', 'Song', 'Image', 'Audio', 'Video', 'Slide', 'EventTemplate', 'Template'] as const;
export type TrashKind = (typeof TRASH_KINDS)[number];

export type Route =
  /** Inställningar's list (`/admin`): alone on a phone; on a computer beside the songs. */
  | { page: 'admin' }
  | { page: 'songs' }
  | { page: 'song'; id: string }
  /** A song's history (`/admin/songs/{id}/history`, SongHistory.razor). */
  | { page: 'songHistory'; id: string }
  /** A song's arrangements, pushed in from its page as Historik is (`/admin/songs/{id}/arrangements`; Lars, 2026-11-03). */
  | { page: 'songArrangements'; id: string }
  /** One of them (`/admin/songs/{id}/arrangements/{arrangementId}`). */
  | { page: 'songArrangement'; id: string; arrangementId: string }
  /** A song's Noter och länkar, pushed in the same way (`/admin/songs/{id}/materials`). */
  | { page: 'songMaterials'; id: string }
  /** Its translation to one language, pushed in the same way (`/admin/songs/{id}/translations/{lang}`, the language's code). */
  | { page: 'songTranslation'; id: string; lang: string }
  | { page: 'presentations' }
  /**
   * A presentation in its editor, which is also where it is presented, as Presentation.razor: presenting
   * when this window's session shows it; with `remote` driving a session elsewhere (spec 04 §2), `session`
   * naming which. An old link's `?stage=true` is left out: the stage view is gone (Lars, 2026-11-01).
   */
  | { page: 'presentation'; id: string; remote?: boolean; session?: string | null }
  /** An event's page, or an event template's (`/calendar/{id}`). */
  | { page: 'event'; id: string }
  /** An event's history (`/calendar/{id}/history`), pushed in from its page as a song's is. */
  | { page: 'eventHistory'; id: string }
  | { page: 'presentationHistory'; id: string }
  /** The event templates (`/calendar/templates`), for an Admin. */
  | { page: 'eventTemplates' }
  /** A member as a field names them (`/calendar/people/{id}`): their coming events. */
  | { page: 'person'; id: string }
  /** The templates page (spec 03 screen 3), Mallar in the bar. */
  | { page: 'templates' }
  /** A template in the presentation editor (`/templates/{id}`, spec 03 screen 2). */
  | { page: 'template'; id: string }
  | { page: 'trash'; kind: TrashKind | null }
  | { page: 'users' }
  /** A user of the organisation (`/admin/users/{id}`, UserDetail.razor). */
  | { page: 'user'; id: string }
  | { page: 'devices' }
  | { page: 'bibles' }
  | { page: 'bible'; id: string }
  | { page: 'images' }
  | { page: 'audios' }
  | { page: 'videos' }
  | { page: 'overlays' }
  | { page: 'labels' }
  | { page: 'rooms' }
  /** The church's calendars (`/admin/calendars`, docs/calendars.md). */
  | { page: 'calendars' }
  /** The CCLI report (`/admin/ccli-report`, CcliReport.razor). */
  | { page: 'ccliReport' }
  /** The Superadmin's organisations (`/admin/organizations`, Organizations.razor), and one of them. */
  | { page: 'orgs' }
  | { page: 'org'; id: string }
  | { page: 'newFeatures' }
  | { page: 'newFeature'; id: string }
  /** The Superadmin's bug reports (`/admin/reports`, docs/bug-reports.md), and one of them. */
  | { page: 'reports' }
  | { page: 'report'; id: string }
  | { page: 'overlay'; id: string }
  /** Egna slides (docs/custom-slides.md), and one of them in its editor. */
  | { page: 'customSlides' }
  | { page: 'customSlide'; id: string }
  | { page: 'displays' }
  /** A public output (spec 04 §6): anonymous, no database. */
  | { page: 'watch'; code: string }
  /**
   * A paired screen (spec 04 §5): anonymous, no database. `id` and `name` for
   * a saved screen (`/display?id={code}&name={name}`); without them a
   * temporary screen, which `token` (from the operator's QR code) pairs at once.
   */
  | { page: 'display'; id: string | null; name: string | null; token: string | null }
  /** A kiosk's page, its QR code's link (spec 04 §12): a member chooses what it presents, or takes control. */
  | { page: 'kiosk'; id: string; code: string | null }
  /** Adding a kiosk from its QR code (`/kiosks/add?qr=`, spec 01 AUTH-R20), for an Admin. */
  | { page: 'kioskAdd'; qr: string | null }
  | { page: 'themes' }
  /** An own theme in its editor (docs/themes.md). */
  | { page: 'theme'; id: string }
  /** Om Gospel Presenter (`/admin/about`): the version, and links out. */
  | { page: 'about' }
  /** The organisation's settings (`/admin/settings`): remote control so far. */
  | { page: 'orgSettings' }
  /** The user's own settings on this device: the colour theme. */
  | { page: 'settings' }
  /** One's account under Mina inställningar: name, address, ways to sign in and the devices signed in. */
  | { page: 'account' }
  /** One's own calendar links under Mina inställningar (docs/planning.md, "Calendar feeds"). */
  | { page: 'calendarLinks' }
  /** One's own MCP keys under Mina inställningar (docs/mcp.md). */
  | { page: 'aiKeys' }
  /** The signed-in user's own ways to sign in; `error` when linking Google was refused. */
  | { page: 'logins'; error: string | null }
  /** Lagring under Mina inställningar: what this device keeps, offline and in its cache. */
  | { page: 'storage' }
  /** Mina felrapporter under Mina inställningar (docs/bug-reports.md), and one with its thread. */
  | { page: 'myReports' }
  | { page: 'myReport'; id: string }
  /** An invite link (spec 01 `/invite/{token}`): the token stays in the fragment, which is never sent to a server. */
  | { page: 'invite'; token: string }
  /** A link that confirms an e-mail address (docs/accounts-and-roles.md), its token in the fragment as an invite's. */
  | { page: 'confirmEmail'; token: string }
  /** Back from Google on the web: the page collects its session (`POST /auth/google/finish`). */
  | { page: 'signedIn' }
  /** `/oauth/authorize`: an assistant asks to use the app through MCP (pages/OAuthAllow.tsx); its query as it came. */
  | { page: 'oauthAllow'; query: string }
  /** Back from a refused sign-in, with the server's error code. */
  | { page: 'signIn'; error: string | null }
  | { page: 'output' };

/** Where the browser is now. */
export function currentRoute(): Route {
  return parseRoute(appPath(location.pathname) ?? '/', location.search, location.hash);
}

/**
 * A path segment as text. A link cut off in a message can end in half a
 * percent escape, which `decodeURIComponent` refuses with an error; such a
 * segment is kept as it was rather than stopping the app from starting.
 */
function decode(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

/** A song's page, or a page pushed in from it. */
function songRoute(id: string, sub: string | undefined, which: string | undefined): Route {
  if (sub === 'history') return { page: 'songHistory', id };
  if (sub === 'materials') return { page: 'songMaterials', id };
  if (sub === 'arrangements') return which ? { page: 'songArrangement', id, arrangementId: which } : { page: 'songArrangements', id };
  if (sub === 'translations' && which) return { page: 'songTranslation', id, lang: which };
  return { page: 'song', id };
}

/** An address as the router reads it: the path and query, and the fragment, which only an invite's token uses. */
export function parseRoute(path: string, search = '', hash = ''): Route {
  const [first = '', second, third, fourth, fifth] = path.replace(/^\/+|\/+$/g, '').split('/').map(decode);
  const query = new URLSearchParams(search);
  if (first === 'admin') {
    if (second === 'songs') return third ? songRoute(third, fourth, fifth) : { page: 'songs' };
    if (second === 'users') return third ? { page: 'user', id: third } : { page: 'users' };
    if (second === 'devices') return { page: 'devices' };
    if (second === 'bibles') return third ? { page: 'bible', id: third } : { page: 'bibles' };
    if (second === 'images') return { page: 'images' };
    if (second === 'audios') return { page: 'audios' };
    if (second === 'videos') return { page: 'videos' };
    if (second === 'overlays') return third ? { page: 'overlay', id: third } : { page: 'overlays' };
    if (second === 'custom-slides') return third ? { page: 'customSlide', id: third } : { page: 'customSlides' };
    // Mallar was a page of Inställningar until 2026-11-02; its old address still opens it.
    if (second === 'templates') return { page: 'templates' };
    if (second === 'labels') return { page: 'labels' };
    if (second === 'rooms') return { page: 'rooms' };
    if (second === 'calendars') return { page: 'calendars' };
    if (second === 'ccli-report') return { page: 'ccliReport' };
    if (second === 'organizations') return third ? { page: 'org', id: third } : { page: 'orgs' };
    if (second === 'new-features') return third ? { page: 'newFeature', id: third } : { page: 'newFeatures' };
    if (second === 'reports') return third ? { page: 'report', id: third } : { page: 'reports' };
    if (second === 'themes') return third ? { page: 'theme', id: third } : { page: 'themes' };
    if (second === 'displays') return { page: 'displays' };
    // Publika utgångar's page of before (Lars, 2026-11-04: one page for both).
    if (second === 'public-outputs') return { page: 'displays' };
    if (second === 'settings') return { page: 'orgSettings' };
    if (second === 'about') return { page: 'about' };
    return second ? { page: 'songs' } : { page: 'admin' };
  }
  const id = second;
  if (first === 'trash') {
    // `?kind=` is case-insensitive; an unknown kind means everything.
    const kind = query.get('kind')?.toLowerCase();
    return { page: 'trash', kind: TRASH_KINDS.find((k) => k.toLowerCase() === kind) ?? null };
  }
  if (first === 'songs' && id) return { page: 'song', id };
  // `/live/{id}` was the address while presenting until 2026-10-30, with `remote=1`; its links still open.
  if ((first === 'presentations' || first === 'live') && id) {
    if (first === 'presentations' && third === 'history') return { page: 'presentationHistory', id };
    const remote = query.get('remote');
    if (remote !== 'true' && remote !== '1') return { page: 'presentation', id };
    return { page: 'presentation', id, remote: true, session: query.get('session') };
  }
  if (first === 'templates') return id ? { page: 'template', id } : { page: 'templates' };
  if (first === 'calendar') {
    if (id === 'templates') return { page: 'eventTemplates' };
    if (id === 'people' && third) return { page: 'person', id: third };
    if (id && third === 'history') return { page: 'eventHistory', id };
    // `/calendar` alone was Kalender's own page: the start page has the events now (docs/planning.md, "One list").
    return id ? { page: 'event', id } : { page: 'presentations' };
  }
  if (first === 'invite' && hash.length > 1) return { page: 'invite', token: decode(hash.slice(1)) };
  if (first === 'confirm-email' && hash.length > 1) return { page: 'confirmEmail', token: decode(hash.slice(1)) };
  if (first === 'signed-in') return { page: 'signedIn' };
  if (first === 'oauth' && second === 'authorize') return { page: 'oauthAllow', query: search };
  if (first === 'signin') return { page: 'signIn', error: query.get('error') };
  if (first === 'output') return { page: 'output' };
  if (first === 'watch' && id) return { page: 'watch', code: id };
  if (first === 'kiosk' && id) return { page: 'kiosk', id, code: query.get('code') };
  if (first === 'kiosks' && id === 'add') return { page: 'kioskAdd', qr: query.get('qr') };
  if (first === 'display') return { page: 'display', id: query.get('id'), name: query.get('name'), token: query.get('token') };
  if (first === 'logins') return { page: 'logins', error: query.get('error') };
  if (first === 'settings') return { page: 'settings' };
  if (first === 'account') return { page: 'account' };
  if (first === 'calendar-links') return { page: 'calendarLinks' };
  if (first === 'mcp-keys') return { page: 'aiKeys' };
  if (first === 'storage') return { page: 'storage' };
  if (first === 'my-reports') return id ? { page: 'myReport', id } : { page: 'myReports' };
  if (first === 'songs') return { page: 'songs' };
  return { page: 'presentations' };
}

const ADMIN_PAGES = new Set<Route['page']>(['songs', 'users', 'devices', 'bibles', 'images', 'audios', 'videos', 'customSlides', 'overlays', 'labels', 'rooms', 'calendars', 'ccliReport', 'themes', 'displays', 'about']);

/** The pages pushed in from a song's page. */
export const SONG_PAGES = ['songHistory', 'songArrangements', 'songArrangement', 'songMaterials', 'songTranslation'] as const satisfies Route['page'][];

/** Inställningar's pages: those under `/admin/` and Mina inställningar, which open over the page the user was on. */
const ADMIN_DIALOG_PAGES = new Set<Route['page']>([...ADMIN_PAGES, 'admin', 'orgs', 'org', 'newFeatures', 'newFeature','reports', 'report', 'song', ...SONG_PAGES, 'user', 'overlay', 'customSlide', 'theme', 'bible', 'orgSettings', 'settings', 'account', 'calendarLinks', 'aiKeys', 'logins', 'storage', 'myReports', 'myReport', 'trash']);

export function isAdminPage(r: Route): boolean {
  return ADMIN_DIALOG_PAGES.has(r.page);
}

/** Inställningar's detail pages, which a page outside it may open straight (a song from a presentation's item). */
const DETAIL_PAGES = new Set<Route['page']>(['song', ...SONG_PAGES, 'user', 'overlay', 'org', 'newFeature','report', 'myReport', 'customSlide', 'theme', 'bible']);

/**
 * Whether `r` was opened straight from a page outside Inställningar (`adminBack` 1, see EntryState): then it stands
 * alone in the dialog, without the list or a way back, and Stäng is the way out.
 */
export function aloneInSettings(r: Route, back: number | undefined): boolean {
  return DETAIL_PAGES.has(r.page) && back === 1;
}

/** How many entries back the page under Inställningar is, if this entry knows. */
export function adminBack(): number | undefined {
  return (history.state as EntryState | null)?.adminBack;
}

/** Where the app is served: '' at the root, `/demo` for the demo (docs/demo.md). Addresses are read without it. */
const BASE = import.meta.env.BASE_URL.replace(/\/$/, '');

/** `path` as the router reads it: without the base; null for an address outside the app. */
function appPath(path: string): string | null {
  if (!BASE) return path;
  return path === BASE || path.startsWith(`${BASE}/`) ? path.slice(BASE.length) || '/' : null;
}

/** The address of `r`, the base before it. */
export function href(r: Route): string {
  return BASE + routePath(r);
}

function routePath(r: Route): string {
  switch (r.page) {
    case 'presentations':
      return '/';
    case 'admin':
      return '/admin';
    case 'song':
      return `/admin/songs/${encodeURIComponent(r.id)}`;
    case 'songHistory':
      return `/admin/songs/${encodeURIComponent(r.id)}/history`;
    case 'songArrangements':
      return `/admin/songs/${encodeURIComponent(r.id)}/arrangements`;
    case 'songArrangement':
      return `/admin/songs/${encodeURIComponent(r.id)}/arrangements/${encodeURIComponent(r.arrangementId)}`;
    case 'songMaterials':
      return `/admin/songs/${encodeURIComponent(r.id)}/materials`;
    case 'songTranslation':
      return `/admin/songs/${encodeURIComponent(r.id)}/translations/${encodeURIComponent(r.lang)}`;
    case 'presentation': {
      const q = new URLSearchParams();
      if (r.remote) q.set('remote', 'true');
      if (r.remote && r.session) q.set('session', r.session);
      return q.size ? `/presentations/${encodeURIComponent(r.id)}?${q}` : `/presentations/${encodeURIComponent(r.id)}`;
    }
    case 'presentationHistory':
      return `/presentations/${encodeURIComponent(r.id)}/history`;
    case 'overlay':
      return `/admin/overlays/${encodeURIComponent(r.id)}`;
    case 'customSlides':
      return '/admin/custom-slides';
    case 'customSlide':
      return `/admin/custom-slides/${encodeURIComponent(r.id)}`;
    case 'theme':
      return `/admin/themes/${encodeURIComponent(r.id)}`;
    case 'bible':
      return `/admin/bibles/${encodeURIComponent(r.id)}`;
    case 'user':
      return `/admin/users/${encodeURIComponent(r.id)}`;
    case 'template':
      return `/templates/${encodeURIComponent(r.id)}`;
    case 'event':
      return `/calendar/${encodeURIComponent(r.id)}`;
    case 'eventHistory':
      return `/calendar/${encodeURIComponent(r.id)}/history`;
    case 'eventTemplates':
      return '/calendar/templates';
    case 'person':
      return `/calendar/people/${encodeURIComponent(r.id)}`;
    case 'trash':
      return r.kind ? `/trash?kind=${r.kind}` : '/trash';
    case 'watch':
      return `/watch/${encodeURIComponent(r.code)}`;
    case 'display': {
      const q = new URLSearchParams();
      if (r.id) q.set('id', r.id);
      if (r.name) q.set('name', r.name);
      if (r.token) q.set('token', r.token);
      return q.size ? `/display?${q}` : '/display';
    }
    case 'kiosk':
      return r.code ? `/kiosk/${encodeURIComponent(r.id)}?${new URLSearchParams({ code: r.code })}` : `/kiosk/${encodeURIComponent(r.id)}`;
    case 'kioskAdd':
      return r.qr ? `/kiosks/add?${new URLSearchParams({ qr: r.qr })}` : '/kiosks/add';
    case 'invite':
      return `/invite#${encodeURIComponent(r.token)}`;
    case 'confirmEmail':
      return `/confirm-email#${encodeURIComponent(r.token)}`;
    case 'signedIn':
      return '/signed-in';
    case 'signIn':
      return r.error ? `/signin?error=${encodeURIComponent(r.error)}` : '/signin';
    case 'orgSettings':
      return '/admin/settings';
    case 'ccliReport':
      return '/admin/ccli-report';
    case 'orgs':
      return '/admin/organizations';
    case 'org':
      return `/admin/organizations/${encodeURIComponent(r.id)}`;
    case 'newFeatures':
      return '/admin/new-features';
    case 'newFeature':
      return `/admin/new-features/${encodeURIComponent(r.id)}`;
    case 'reports':
      return '/admin/reports';
    case 'report':
      return `/admin/reports/${encodeURIComponent(r.id)}`;
    case 'myReports':
      return '/my-reports';
    case 'myReport':
      return `/my-reports/${encodeURIComponent(r.id)}`;
    case 'calendarLinks':
      return '/calendar-links';
    case 'aiKeys':
      return '/mcp-keys';
    case 'logins':
      return r.error ? `/logins?error=${encodeURIComponent(r.error)}` : '/logins';
    default:
      return ADMIN_PAGES.has(r.page) ? `/admin/${r.page}` : `/${r.page}`;
  }
}

/** The event a move within the app sends (the History API sends none for its own pushes). */
export const NAVIGATED = 'gp:navigate';

/**
 * What an entry of the history knows: `adminBack`, on an admin page, is how many
 * entries back the page under the admin dialog is. None when the admin pages were
 * opened from the address bar: nothing of the app's is behind them.
 */
interface EntryState {
  adminBack?: number;
  /** A template's editor opened from Mallar, which is one entry back. */
  fromTemplates?: boolean;
  /** The page of the app this one was opened from, path and query: where its ‹ leads (Lars, 2026-11-30). */
  from?: string;
}

/**
 * The page of the app this one was opened from, path and query, or null when it was not opened from one (the address
 * bar, a reload of the first page). A link there, not a step back in the history.
 */
export function cameFrom(): string | null {
  return (history.state as EntryState | null)?.from ?? null;
}

/**
 * A new entry for `url`, counting the admin pages opened since the page under them, and saying where it came from;
 * `isBack` for a ‹, which goes back up rather than on, though it adds an entry.
 */
function push(url: string, isBack = false) {
  const from = location.pathname + location.search;
  const to = new URL(url, location.href);
  arrive(isBack);
  let state: EntryState | null = null;
  const path = appPath(to.pathname) ?? '/';
  if (isAdminPage(parseRoute(path, to.search, to.hash))) {
    if (!isAdminPage(currentRoute())) state = { adminBack: 1 };
    else {
      const back = adminBack();
      if (back) state = { adminBack: back + 1 };
    }
  } else if (parseRoute(path).page === 'template' && currentRoute().page === 'templates') state = { fromTemplates: true };
  // A ‹ (`isBack`) records none: the page gone back to leads up from its ‹, not back to where the ‹ was pressed.
  history.pushState({ ...state, ...(isBack ? {} : { from }) }, '', url);
  dispatchEvent(new Event(NAVIGATED));
  movedPage(); // a newer build waiting follows with a reload (newBuild.ts)
}

export function navigate(r: Route) {
  push(href(r));
}

/**
 * Puts `r` in place of this entry, as a page whose subject is gone does (a removed arrangement): back then skips it
 * rather than landing on it again. The entry keeps what it knows of Inställningar.
 */
export function replaceRoute(r: Route) {
  history.replaceState(history.state, '', href(r));
  dispatchEvent(new Event(NAVIGATED));
}

/**
 * Closes Inställningar: back through the admin pages to the page under them, as it
 * was. Opened from the address bar, nothing is behind them: `under` opens instead.
 */
export function closeAdmin(under: Route) {
  const back = adminBack();
  if (back) history.go(-back);
  else navigate(under);
}

/**
 * A template's ‹: back to Mallar, which it was opened from (Lars, 2026-11-02). Opened some other way (a link), Mallar
 * takes its entry.
 */
export function backToTemplates() {
  if ((history.state as EntryState | null)?.fromTemplates) history.back();
  else {
    history.replaceState(null, '', href({ page: 'templates' }));
    dispatchEvent(new Event(NAVIGATED));
  }
}

/** Paths the server answers itself: a link to one is a real navigation, not a page of the app. */
const SERVER_PATHS = /^\/api(\/|$)/;

/**
 * Turns clicks on same-origin links into History navigation, so `<a href>`
 * moves between pages without a reload. Modified clicks, other targets and
 * the server's own paths are left to the browser. Install once.
 */
export function installLinkHandler(): void {
  document.addEventListener('click', (e) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = e.target instanceof Element ? e.target.closest('a[href]') : null;
    if (!a || (a.getAttribute('target') && a.getAttribute('target') !== '_self') || a.hasAttribute('download')) return;
    const url = new URL((a as HTMLAnchorElement).href, location.href);
    // The same origin outside the app's base (the demo's website around it) is another site.
    const path = appPath(url.pathname);
    if (url.origin !== location.origin || path === null || SERVER_PATHS.test(path)) return;
    e.preventDefault();
    push(url.pathname + url.search + url.hash, a.hasAttribute('data-back'));
  });
}

export function useRoute(): Route {
  const [route, setRoute] = useState(currentRoute);
  useEffect(() => {
    const on = () => setRoute(currentRoute());
    const popped = () => {
      arrive(true);
      on();
    };
    addEventListener('popstate', popped);
    addEventListener(NAVIGATED, on);
    return () => {
      removeEventListener('popstate', popped);
      removeEventListener(NAVIGATED, on);
    };
  }, []);
  return route;
}
