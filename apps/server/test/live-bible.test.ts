// When a Bible slide's verses are looked up (LIVE-R84), on a hub whose timers the test runs: never before the slide is
// sent, never for no one, and never in the way of the slide when it fails.
import { createRequire } from 'node:module';
import type { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { bibleSlideText, type LiveOwnState, type PublicSlide, type WatchEvent } from '@gp/core';
import { LiveHub } from '../src/live-hub.ts';
import type { LiveSocket } from '../src/live-socket.ts';
import { psalms } from './church-bibles.ts';
import { ownState } from './live-window.ts';

const require = createRequire(import.meta.url);

const SV = psalms('sv', { headings: true })[0]!;
const verses = SV.verses.filter(([c, v]) => c === 51 && (v === 3 || v === 4)).map(([, n, t]) => ({ n, t }));
const SLIDE: PublicSlide = { kind: 'bible', text: bibleSlideText(verses), verses, image: null, credits: null, themeId: 'light', overlay: null };
const SONG: PublicSlide = { ...SLIDE, kind: 'song', text: 'Sången', verses: null };

/** A hub with a Swedish and an English Bible, an item of Psalm 51:3–4 and a public output `D`; `fail`: statements that throw. */
function setup({ chosen = true, fail = /^$/ } = {}) {
  const { DatabaseSync: Db } = require('node:sqlite') as { DatabaseSync: typeof DatabaseSync };
  const db = new Db(':memory:');
  db.exec(`CREATE TABLE displays (id TEXT PRIMARY KEY, name TEXT, code TEXT, kind TEXT);
    CREATE TABLE org_settings (id TEXT PRIMARY KEY, value TEXT);
    CREATE TABLE presentation_items (id TEXT PRIMARY KEY, presentation_id TEXT, type TEXT, title TEXT, source_id TEXT, content TEXT);
    CREATE TABLE bibles (id TEXT PRIMARY KEY, abbreviation TEXT, language TEXT, content_hash TEXT);
    CREATE TABLE bible_texts (hash TEXT, book TEXT, sort INTEGER, chunk TEXT);
    INSERT INTO displays VALUES ('D', 'Kyrkkaffet', 'kyrkkaf', 'public');
    INSERT INTO org_settings VALUES ('translationLanguages', '["en"]');
    INSERT INTO bibles VALUES ('bible:sv', 'SV', 'sv', 'h-sv'), ('bible:en', 'EN', 'en', 'h-en')`);
  if (chosen) db.exec(`INSERT INTO org_settings VALUES ('watchBibles', '{"en":"bible:en"}')`);
  const text = db.prepare(`INSERT INTO bible_texts VALUES (?, 'PSA', 0, ?)`);
  text.run('h-sv', JSON.stringify(SV.verses));
  text.run('h-en', JSON.stringify(psalms('en')[0]!.verses));
  db.prepare(`INSERT INTO presentation_items VALUES ('I1', 'P', 'bible', 'Psaltaren 51:3-4', 'bible:sv', ?)`).run(JSON.stringify({ translation: 'SV', slides: [verses] }));

  const asked: string[] = [];
  const logged: Record<string, unknown>[] = [];
  const timers: { fn: () => void; ms: number }[] = [];
  const query = (sql: string, params: unknown[] = []) => {
    asked.push(sql);
    if (fail.test(sql)) throw new Error('Markörvers');
    return db.prepare(sql).all(...(params as never[])) as Record<string, unknown>[];
  };
  const owner = { id: 'a', userId: 'anna', role: 'admin', owns: [], send: () => undefined } as unknown as LiveSocket;
  const hub = new LiveHub({ query }, () => [owner], Date.now, () => undefined, (fn, ms) => timers.push({ fn, ms }), undefined, { log: (e) => logged.push(e), orgId: 'org-1' });
  const page: WatchEvent[] = [];
  return {
    asked,
    logged,
    hub,
    page,
    slides: () => page.flatMap((e) => (e.type === 'slide' ? [e.slide] : [])),
    watch: () => hub.watch('D', 'kyrkkaf', 'v1', { send: (e) => page.push(e), close: () => undefined }, { orgName: 'Kyrkan', outputName: 'Kyrkkaffet' }),
    show: (slide: PublicSlide, over: Partial<LiveOwnState> = {}) => hub.message(owner, JSON.stringify({ type: 'own', state: ownState('S1', { outputs: ['D'], slide, ...over }) })),
    /** How many look-ups wait for their turn, and their turn. */
    waiting: () => timers.filter((t) => t.ms === 0).length,
    later: () => timers.splice(0).forEach((t) => t.ms === 0 && t.fn()),
  };
}

const readsBibles = (sql: string) => /bibles|bible_texts/.test(sql);

describe('a Bible slide’s verses in the guests’ languages', () => {
  it('are not read before the slide is sent, and come when they are (LIVE-R84)', () => {
    const t = setup();
    t.watch();

    t.show(SLIDE);
    const [before, texts] = [t.slides(), t.asked.filter((sql) => sql.includes('bible_texts'))];
    t.later();

    expect([before, texts]).toEqual([[SLIDE], []]);
    expect(t.slides().map((s) => s.translations?.map((x) => x.credits))).toEqual([undefined, ['Psalms 51:1-2 · EN']]);
  });

  it('are not looked up while no guest follows, but when the first one comes (LIVE-R84)', () => {
    const t = setup();

    t.show(SLIDE);
    const alone = t.waiting();
    t.watch();
    t.later();

    expect([alone, t.slides().map((s) => !!s.translations)]).toEqual([0, [false, true]]);
  });

  it('are looked up once, however often the slide is reported (LIVE-R84)', () => {
    const t = setup();
    t.watch();

    t.show(SLIDE);
    t.show(SLIDE);
    const waiting = t.waiting();
    t.later();
    t.show(SLIDE);

    expect([waiting, t.waiting(), t.slides().map((s) => !!s.translations)]).toEqual([1, 0, [false, false, true, true]]);
  });

  it('do not come when another slide is shown by then (LIVE-R84)', () => {
    const t = setup();
    t.watch();

    t.show(SLIDE);
    t.show(SONG, { pointer: { itemId: 'I2', partIndex: 0, black: false, overlayId: null, rev: 2 } });
    t.later();

    expect(t.slides()).toEqual([SLIDE, SONG]);
  });

  it('are not read, nor is any Bible, where none is chosen (LIVE-R84)', () => {
    const t = setup({ chosen: false });
    t.watch();

    t.show(SLIDE);

    expect([t.waiting(), t.slides(), t.asked.filter(readsBibles)]).toEqual([0, [SLIDE], []]);
  });

  it.each([
    ['the settings', /FROM org_settings WHERE id IN \(\?, \?, \?\)/],
    ['the item', /presentation_items/],
    ['the Bibles', /FROM bibles/],
    ['a text', /SELECT chunk/],
  ])('leave the slide as it is when %s cannot be read, and the log has no word of the error’s (LIVE-R84)', (_what, fail) => {
    const t = setup({ fail });
    t.watch();

    t.show(SLIDE);
    t.later();

    expect(t.slides()).toEqual([SLIDE]);
    expect(t.logged.length).toBeGreaterThan(0);
    expect(t.logged.filter((l) => l.event !== 'live-bible-failed' || JSON.stringify(l).includes('Markör'))).toEqual([]);
  });

  it('are not waited for once the hub is closed (LIVE-R84)', () => {
    const t = setup();
    t.watch();
    t.show(SLIDE);

    t.hub.dispose();
    t.later();

    expect(t.slides()).toEqual([SLIDE]);
  });
});
