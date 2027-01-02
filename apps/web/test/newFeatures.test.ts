// Which new features the web app shows (docs/new-features.md): what the server says to the one signed in, as the device
// keeps it between its answers, and nothing else. The names are made up, so the app's own list may be empty.
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { NewFeatureList } from '@gp/core';
import type { NewFeaturesOf } from '../src/newFeatures.ts';
import type { Route } from '../src/ui/router.ts';

const MADE_UP: NewFeatureList = { singingFish: { title: { sv: 'Sjungande fisk', en: 'Singing fish' }, issue: 1, added: '2027-01-02' } };
const FISH = 'singingFish' as never;
const TEN_MINUTES = 10 * 60_000;

/** What the server answers with: a body, a status that refuses, or null for no network. */
let server: { status?: number; body?: object } | null;
let asked: { path: string; token: string | null }[];
let onWindow: Map<string, () => void>;
let onDocument: Map<string, () => void>;
/** What the browser keeps, for every tab of it. */
let kept: Map<string, string>;

const answers = (...newFeatures: string[]) => ({ body: { newFeatures } });
/** A sign-in as the device keeps it, with the new features it was told of last. */
const session = (sessionId: string, newFeatures?: string[], role = 'user') => ({ token: `token-${sessionId}`, me: { userId: 'anna', orgId: 'a', role, sessionId, newFeatures } }) as never;
const keep = (s: object) => kept.set('gp.session', JSON.stringify(s));
const keptFeatures = () => (JSON.parse(kept.get('gp.session')!) as { me: { newFeatures?: string[] } }).me.newFeatures;

/** The made-up server answers at once: its answer has been read when the next timer runs. */
const answered = () => vi.advanceTimersByTimeAsync(1);

/** A page opened fresh: the module with nothing in its memory. `list` is the features not approved yet. */
async function openPage(whose: NewFeaturesOf = 'everyone', list = MADE_UP) {
  vi.resetModules();
  const features = await import('../src/newFeatures.ts');
  const { NAVIGATED } = await import('../src/ui/router.ts');
  const Page = () => createElement('div', null, features.useNewFeature(FISH) && 'Sjungande fisk');
  features.installNewFeatures(whose, list);
  const shows = () => renderToString(createElement(Page)).includes('Sjungande fisk');
  const beforeTheAnswer = shows();
  await answered();
  return { ...features, shows, beforeTheAnswer, move: () => onWindow.get(NAVIGATED)!() };
}
/** The page of the one signed in on this device. */
const openSignedIn = () => openPage({ session: JSON.parse(kept.get('gp.session')!) as never });
const shownAgain = async () => {
  onDocument.get('visibilitychange')!();
  await answered();
};

beforeEach(() => {
  vi.useFakeTimers();
  server = answers();
  asked = [];
  onWindow = new Map();
  onDocument = new Map();
  kept = new Map();
  vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => kept.set(k, v), removeItem: (k: string) => kept.delete(k) });
  vi.stubGlobal('addEventListener', (name: string, fn: () => void) => onWindow.set(name, fn));
  vi.stubGlobal('document', { visibilityState: 'visible', addEventListener: (name: string, fn: () => void) => onDocument.set(name, fn) });
  vi.stubGlobal('fetch', async (path: string, { headers }: { headers: Record<string, string> }) => {
    asked.push({ path, token: headers.authorization ?? null });
    if (!server) throw new TypeError('no network');
    const { status = 200, body } = server;
    return { ok: status < 300, status, text: async () => JSON.stringify(body) };
  });
});
afterEach(() => {
  vi.useRealTimers();
});

describe('a new feature on a page nobody is signed in on', () => {
  it('is shown where the server has it on', async () => {
    server = answers('singingFish');

    expect((await openPage()).shows()).toBe(true);
  });

  it('is not shown where the server has it off', async () => {
    expect((await openPage()).shows()).toBe(false);
  });

  it('is not shown until the server has answered', async () => {
    server = answers('singingFish');

    expect((await openPage()).beforeTheAnswer).toBe(false);
  });

  it.each([
    ['an older server, which says nothing of new features', { body: { setupRequired: false } }],
    ['a server that answers something else there', { body: { newFeatures: 'singingFish' } }],
    ['a server that refuses', { status: 403, body: { error: 'device-not-paired', newFeatures: ['singingFish'] } }],
    ['no network', null],
  ])('is not shown with %s', async (_what, answer) => {
    server = answer;

    expect((await openPage()).shows()).toBe(false);
  });

  it('is asked for where a desktop host answers a device that is not paired too', async () => {
    await openPage();

    expect(asked).toEqual([{ path: '/api/new-features', token: null }]);
  });

  it("is not turned on by the page's address", async () => {
    vi.stubGlobal('location', new URL('https://app.example.org/?newFeatures=on&singingFish=1#singingFish'));

    expect((await openPage()).shows()).toBe(false);
  });

  it('is asked for again when the network comes back', async () => {
    server = null;
    const page = await openPage();
    server = answers('singingFish');

    onWindow.get('online')!();
    await answered();

    expect(page.shows()).toBe(true);
  });

  it('goes at once when the server has it off and the page is shown again', async () => {
    server = answers('singingFish');
    const page = await openPage();
    server = answers();

    await shownAgain();

    expect(page.shows()).toBe(false);
  });

  it("does not come back with an older question's answer that arrives after a newer one's", async () => {
    const replies: ((names: string[]) => void)[] = [];
    vi.stubGlobal('fetch', () => new Promise((resolve) => replies.push((newFeatures) => resolve({ ok: true, status: 200, text: async () => JSON.stringify({ newFeatures }) }))));
    const page = await openPage();
    onDocument.get('visibilitychange')!();

    replies[1]!([]);
    await answered();
    replies[0]!(['singingFish']);
    await answered();

    expect(page.shows()).toBe(false);
  });

  it('asks the server nothing while the list is empty', async () => {
    await openPage('everyone', {});
    await vi.advanceTimersByTimeAsync(TEN_MINUTES);

    expect(asked).toEqual([]);
  });

  it('is the organisation’s once a screen is paired', async () => {
    const page = await openPage();
    server = answers('singingFish');

    page.showNewFeaturesOf({ output: 'screen=s1' });
    await answered();

    expect([asked.at(-1)!.path, page.shows()]).toEqual(['/api/new-features?screen=s1', true]);
  });
});

describe('a new feature for the one signed in', () => {
  it('is there from the start, before the server has answered, as the device keeps it', async () => {
    keep(session('s1', ['singingFish']));

    expect((await openSignedIn()).beforeTheAnswer).toBe(true);
  });

  it('is there when the page is loaded again without a network', async () => {
    keep(session('s1'));
    server = answers('singingFish');
    await openSignedIn();
    server = null;

    expect((await openSignedIn()).shows()).toBe(true);
  });

  it('shows at once when it is turned on', async () => {
    keep(session('s1', []));
    const page = await openSignedIn();
    server = answers('singingFish');

    await shownAgain();

    expect(page.shows()).toBe(true);
  });

  it('comes to an open app within ten minutes of its start time', async () => {
    keep(session('s1', []));
    const page = await openSignedIn();
    server = answers('singingFish');

    await vi.advanceTimersByTimeAsync(TEN_MINUTES);

    expect(page.shows()).toBe(true);
  });

  it('is not asked for while the page is hidden', async () => {
    keep(session('s1', []));
    await openSignedIn();
    (document as { visibilityState: string }).visibilityState = 'hidden';
    const before = asked.length;

    await vi.advanceTimersByTimeAsync(TEN_MINUTES);

    expect(asked.length).toBe(before);
  });

  it('turned off goes as the page moves to another, and is gone at the next start', async () => {
    keep(session('s1', ['singingFish']));
    const page = await openSignedIn();
    const where = page.shows();

    page.move();

    expect([where, page.shows(), keptFeatures()]).toEqual([true, false, []]);
  });

  it('is not turned off by an answer that never came whole', async () => {
    keep(session('s1', ['singingFish']));
    server = { status: 200, body: undefined };
    const page = await openSignedIn();

    page.move();

    expect([page.shows(), keptFeatures()]).toEqual([true, ['singingFish']]);
  });

  describe('whose answer comes late', () => {
    it('is not kept for the account that signed in meanwhile', async () => {
      keep(session('s1', []));
      server = answers('singingFish');
      const opened = openSignedIn();
      keep(session('s2', []));

      await opened;

      expect(keptFeatures()).toEqual([]);
    });

    it('does not sign the device in again after a sign-out', async () => {
      keep(session('s1', []));
      server = answers('singingFish');
      const opened = openSignedIn();
      kept.delete('gp.session');

      await opened;

      expect(kept.has('gp.session')).toBe(false);
    });
  });

  it('is asked for with the page’s own session, though another tab signed in as someone else', async () => {
    keep(session('s1', []));
    const page = await openSignedIn();
    keep(session('s2', ['singingFish']));

    await shownAgain();

    expect([asked.at(-1), page.shows(), keptFeatures()]).toEqual([{ path: '/api/auth/me', token: 'Bearer token-s1' }, false, ['singingFish']]);
  });

  it('is asked for by a kiosk as itself', async () => {
    keep(session('k1', [], 'kiosk'));
    await openSignedIn();

    expect(asked).toEqual([{ path: '/api/kiosk/me', token: 'Bearer token-k1' }]);
  });
});

describe('a new feature while the window presents', () => {
  /** What the window presents, as the live channel tells it. */
  function channel(presentationId: string | null) {
    const told = new Set<() => void>();
    const live = { pointer: { presentationId }, subscribe: (fn: () => void) => (told.add(fn), fn()) };
    return { live, presents: (id: string | null) => ((live.pointer = { presentationId: id }), told.forEach((fn) => fn())) };
  }

  it('neither comes nor is kept until the presentation has ended', async () => {
    keep(session('s1', []));
    const page = await openSignedIn();
    const { live, presents } = channel('p1');
    page.holdWhilePresenting(live);
    server = answers('singingFish');
    await shownAgain();
    const during = [page.shows(), keptFeatures()];

    presents(null);

    expect([during, page.shows(), keptFeatures()]).toEqual([[false, []], true, ['singingFish']]);
  });

  it('does not go though the page moves, until the presentation has ended and it moves again', async () => {
    keep(session('s1', ['singingFish']));
    server = answers('singingFish');
    const page = await openSignedIn();
    const { live, presents } = channel('p1');
    page.holdWhilePresenting(live);
    server = answers();
    await shownAgain();
    page.move();
    const during = page.shows();
    presents(null);
    const ended = page.shows();

    page.move();

    expect([during, ended, page.shows()]).toEqual([true, true, false]);
  });

  it('waits for a window that controls another’s presentation too', async () => {
    keep(session('s1', []));
    const page = await openSignedIn();
    const release = page.holdNewFeatures();
    server = answers('singingFish');
    await shownAgain();
    const during = page.shows();

    release();

    expect([during, page.shows()]).toEqual([false, true]);
  });
});

describe('whose new features a page shows', () => {
  const stored = session('s1');

  it.each<[string, Route, never | null, boolean, NewFeaturesOf]>([
    ['a page of the app: the session’s', { page: 'songs' }, stored, false, { session: stored }],
    ['the sign-in: everyone’s', { page: 'songs' }, null, false, 'everyone'],
    ['a public output, though the phone is signed in: its organisation’s', { page: 'watch', code: 'hjkmnpq' }, stored, false, { output: 'watch=hjkmnpq' }],
    ['a screen, before it knows which: everyone’s', { page: 'display', id: null, name: null, token: null }, stored, false, 'everyone'],
    ['a kiosk’s page for someone signed in: their own', { page: 'kiosk', id: 'k1', code: null }, stored, false, { session: stored }],
    ['a kiosk’s page for its guest: its organisation’s', { page: 'kiosk', id: 'k1', code: null }, null, false, { output: 'kiosk=k1' }],
    ['a kiosk’s page for a guest from another organisation', { page: 'kiosk', id: 'k1', code: null }, stored, true, { output: 'kiosk=k1' }],
  ])('%s', async (_what, route, who, guest, whose) => {
    const { newFeaturesOf } = await import('../src/newFeatures.ts');

    expect(newFeaturesOf(route, who, guest)).toEqual(whose);
  });
});
