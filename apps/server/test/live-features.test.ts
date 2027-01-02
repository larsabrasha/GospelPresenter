// The new features in a showing (docs/new-features.md, "In the middle of a showing"; live-features.ts): what a guest is
// told with one on and off, and that a showing keeps the answer it began with. The hub on its own, its question to the
// global tables answered by the test; over real sockets, on every adapter, in watch-languages.test.ts.
import { createRequire } from 'node:module';
import type { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import type { NewFeatureName, PublicSlide, WatchEvent } from '@gp/core';
import { LiveHub } from '../src/live-hub.ts';
import type { LiveSocket } from '../src/live-socket.ts';
import { ownState } from './live-window.ts';

const { DatabaseSync: Db } = createRequire(import.meta.url)('node:sqlite') as { DatabaseSync: typeof DatabaseSync };

const ON: ReadonlySet<NewFeatureName> = new Set<NewFeatureName>(['slideshowTranslations']);
const OFF: ReadonlySet<NewFeatureName> = new Set();
/** A song under an overlay that has no translation, which is said only where the feature is on. */
const slide = (over: Partial<PublicSlide> = {}): PublicSlide => ({ kind: 'song', text: 'Lyktorna lyser', verses: null, image: null, credits: null, themeId: 'light', overlay: 'Kaffe', overlayTranslations: [], ...over });

/** An organisation with a public output and a screen, both followed, and a window that presents; `features` is what the global tables answer now. */
function church(before: (db: DatabaseSync) => void = () => undefined) {
  const db = new Db(':memory:');
  db.exec('CREATE TABLE displays (id TEXT PRIMARY KEY NOT NULL, name TEXT NOT NULL, code TEXT NOT NULL, kind TEXT NOT NULL)');
  db.exec('CREATE TABLE org_settings (id TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL)');
  db.exec("INSERT INTO displays (id, name, code, kind) VALUES ('D1', 'Kyrkkaffet', 'abcdefg', 'public'), ('K1', 'Kyrksal', 'hijklmn', 'screen')");
  before(db);
  const store = { query: (sql: string, params: unknown[] = []) => db.prepare(sql).all(...(params as never[])) as Record<string, unknown>[] };
  const owner: LiveSocket = { id: 'a', order: 1, userId: 'anna', role: 'admin', owns: [], send: () => undefined };
  const c = { features: OFF as ReadonlySet<NewFeatureName> | Error, asked: 0, clock: 1_000_000, guest: [] as WatchEvent[], screen: [] as WatchEvent[] };
  let timers: (() => void)[] = [];
  let hub: LiveHub;
  const start = () => {
    hub = new LiveHub(store, () => [owner], () => c.clock, () => undefined, (fn, ms) => ms === 0 && timers.push(fn), undefined, {
      log: () => undefined,
      orgId: 'org',
      features: async () => {
        c.asked++;
        if (c.features instanceof Error) throw c.features;
        return c.features;
      },
    });
    for (const [id, code, to] of [['D1', 'abcdefg', c.guest], ['K1', 'hijklmn', c.screen]] as const) {
      hub.watch(id, code, `viewer-${id}`, { send: (e) => void to.push(e), close: () => undefined }, { orgName: 'Kyrkan', outputName: id }, id === 'K1');
    }
  };
  start();
  /** What the server asked is answered, and what that led to is done. */
  const settled = async () => {
    await new Promise((r) => setImmediate(r));
    for (const fn of timers.splice(0)) fn();
    timers = [];
  };
  return Object.assign(c, {
    db,
    restart: start,
    settled,
    /** The window reports `shown`, without waiting for the answer. */
    report: (shown: PublicSlide, over: Parameters<typeof ownState>[1] = {}) => {
      c.clock += 1000;
      hub.message(owner, JSON.stringify({ type: 'own', state: ownState('S1', { outputs: ['D1', 'K1'], slide: shown, ...over }) }));
    },
    async shows(shown: PublicSlide, over: Parameters<typeof ownState>[1] = {}) {
      this.report(shown, over);
      await settled();
      return this.seen();
    },
    /** The slide the guest was sent last. */
    seen: () => c.guest.flatMap((e) => (e.type === 'slide' ? [e.slide] : [])).at(-1),
  });
}

describe('a guest, of a slideshow and an overlay', () => {
  it('is told that an overlay is not translated where the feature is on', async () => {
    const c = church();
    c.features = ON;

    expect(await c.shows(slide())).toEqual(slide());
  });

  it.each([
    ['an overlay with no translation', slide(), slide({ overlayTranslations: undefined })],
    ['a page with a time alone', slide({ text: '18:30', translations: [{ lang: 'uk', text: '18:30', originalLines: [0] }] }), slide({ text: '18:30', overlayTranslations: undefined })],
    ['an overlay with a time alone', slide({ overlay: '18:30', overlayTranslations: [{ lang: 'uk', text: '18:30', originalLines: [0] }] }), slide({ overlay: '18:30', overlayTranslations: undefined })],
  ])('is sent %s byte for byte as before the feature where it is off', async (_what, shown, before) => {
    const c = church();

    expect(JSON.stringify(await c.shows(shown))).toBe(JSON.stringify(before));
  });

  it('has the translations that are made where it is off too', async () => {
    const c = church();
    const made = slide({ text: 'Hej\n18:30', translations: [{ lang: 'uk', text: 'Привіт\n18:30', originalLines: [1] }], overlayTranslations: [{ lang: 'uk', text: 'Кава' }] });

    expect(await c.shows(made)).toEqual(made);
  });
});

describe('a showing', () => {
  it('goes on with the feature when it is turned off meanwhile', async () => {
    const c = church();
    c.features = ON;
    await c.shows(slide());
    c.features = OFF;

    expect([await c.shows(slide({ text: 'Nästa vers' })), c.asked]).toEqual([slide({ text: 'Nästa vers' }), 1]);
  });

  it('goes on without it when it is turned on, or its start time comes, meanwhile', async () => {
    const c = church();
    await c.shows(slide());
    c.features = ON;

    expect(await c.shows(slide({ text: 'Nästa vers' }))).not.toHaveProperty('overlayTranslations');
  });

  it('asks anew when the same window presents something else', async () => {
    const c = church();
    await c.shows(slide());
    c.features = ON;

    expect(await c.shows(slide(), { presentationId: 'P2' })).toEqual(slide());
  });

  it('keeps its answer when the server starts again, for a guest who comes then too', async () => {
    const c = church();
    c.features = ON;
    await c.shows(slide());
    c.features = OFF;

    c.restart();
    const back = c.seen();
    const next = await c.shows(slide({ text: 'Nästa vers' }));

    expect([back, next, c.asked]).toEqual([slide(), slide({ text: 'Nästa vers' }), 1]);
  });

  it('does not wait for the answer: the slide goes out at once, and what the feature adds as it comes, to guests alone', async () => {
    const c = church();
    c.features = ON;

    c.report(slide());
    const [first, screens] = [c.seen(), c.screen.length];
    await c.settled();

    expect([first, c.seen(), c.screen.length]).toEqual([slide({ overlayTranslations: undefined }), slide(), screens]);
  });

  it('sends nothing again where the answer changes nothing', async () => {
    const c = church();
    c.features = ON;

    await c.shows(slide({ overlay: null, overlayTranslations: undefined }));

    expect(c.guest.filter((e) => e.type === 'slide')).toHaveLength(1);
  });

  it('is as with the feature off when the question fails, and asks again at the next slide', async () => {
    const c = church();
    c.features = new Error('D1 is away');
    const failed = await c.shows(slide());
    c.features = ON;

    expect([failed, await c.shows(slide({ text: 'Nästa vers' }))]).toEqual([slide({ overlayTranslations: undefined }), slide({ text: 'Nästa vers' })]);
  });

  it('never gets the answer of the one before it, which came late', async () => {
    const c = church();
    c.features = ON;
    c.report(slide());
    c.features = OFF;

    expect(await c.shows(slide(), { presentationId: 'P2' })).not.toHaveProperty('overlayTranslations');
  });

  it('under way as the server is updated goes on, and is asked for at its next slide', async () => {
    // The table as it was before it had the features, with a session in it.
    const c = church((db) => {
      const made = church().db.prepare("SELECT sql FROM sqlite_master WHERE name = 'live_sessions'").get() as { sql: string };
      db.exec(made.sql.replace(/, features TEXT/, ''));
      db.exec("INSERT INTO live_sessions (id, owner_user_id, presentation_id, presentation_name, device_name, remote, pointer, owner_seen_at) VALUES ('S1', 'anna', 'P','Söndag', 'Mac', 1, '{}', 1000000)");
    });
    c.features = ON;
    const kept = c.db.prepare('SELECT id, features FROM live_sessions').all().map((r) => ({ ...r }));

    expect([kept, await c.shows(slide())]).toEqual([[{ id: 'S1', features: null }], slide()]);
  });
});
