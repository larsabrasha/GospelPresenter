// When a Bible slide's verses are looked up (LIVE-R84), on a hub whose timers the test runs: never before the slide is
// sent, never for no one, and never in the way of the slide when it fails.
import { createRequire } from 'node:module';
import type { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { bibleSlideText, type BibleBookText, type LiveOwnState, type PublicSlide, type WatchEvent } from '@gp/core';
import { LiveHub } from '../src/live-hub.ts';
import type { LiveSocket } from '../src/live-socket.ts';
import { psalms, verse } from './church-bibles.ts';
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
    sql: (statements: string) => db.exec(statements),
    /** One more Bible; its id is `bible:` and its language here, its text `books`'. */
    bible: (id: string, language: string | null, [book]: BibleBookText[]) => {
      db.prepare('INSERT INTO bibles VALUES (?, ?, ?, ?)').run(`bible:${id}`, id.toUpperCase(), language, `h-${id}`);
      text.run(`h-${id}`, JSON.stringify(book!.verses));
    },
    /** One more item of the presentation, like the first. */
    item: (id: string) => db.prepare(`INSERT INTO presentation_items SELECT ?, presentation_id, type, title, source_id, content FROM presentation_items WHERE id = 'I1'`).run(id),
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
/** A Bible's whole text searched. */
const searches = (sql: string) => sql.includes('instr(chunk');
const pointsAt = (itemId: string, rev: number) => ({ pointer: { itemId, partIndex: 0, black: false, overlayId: null, rev } });
const places = (slide: PublicSlide | undefined) => slide?.translations?.map((t) => `${t.lang} ${t.credits}`);
/** As 1.x's items are: it does not say which Bible it is from. */
const OF_1X = `UPDATE presentation_items SET source_id = id, content = json_set(content, '$.translation', '')`;
const RETITLED = `UPDATE presentation_items SET title = 'Läsning'`;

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

  it('are said to be none once nothing is found, and with the item’s next slide at once, so that no page waits (LIVE-R84)', () => {
    const t = setup();
    t.sql(`UPDATE presentation_items SET source_id = 'bible:removed'`);
    t.watch();

    t.show(SLIDE);
    while (t.waiting()) t.later();
    t.show(SLIDE, { pointer: { ...pointsAt('I1', 2).pointer, partIndex: 1 } });

    expect(t.slides()).toEqual([SLIDE, { ...SLIDE, translations: [] }, { ...SLIDE, translations: [] }]);
  });

  it('are said to be none at once for an item that is not there, and come when it is (LIVE-R84)', () => {
    const t = setup();
    t.watch();

    t.show(SLIDE, pointsAt('I2', 1));
    const waiting = t.waiting();
    t.item('I2');
    t.show(SLIDE, pointsAt('I2', 2));
    t.later();

    expect([waiting, t.slides()[0]]).toEqual([0, { ...SLIDE, translations: [] }]);
    expect(places(t.slides().at(-1))).toEqual(['en Psalms 51:1-2 · EN']);
  });

  it('come for the slide shown, while another’s are still being looked for (LIVE-R84)', () => {
    const t = setup();
    t.item('I2');
    t.sql(`${OF_1X} WHERE id = 'I1'; ${RETITLED} WHERE id = 'I1'`);
    t.watch();

    t.show(SLIDE, pointsAt('I1', 1));
    t.later();
    t.show(SLIDE, pointsAt('I2', 2));
    while (t.waiting()) t.later();

    expect(t.page.flatMap((e) => (e.type === 'slide' ? [[e.rev, !!e.slide.translations]] : []))).toEqual([[1, false], [2, false], [2, true]]);
  });

  it('come for the second of two items alike, though the first one’s are being looked for (LIVE-R84)', () => {
    const t = setup();
    t.item('I2');
    t.sql(RETITLED);
    t.watch();

    t.show(SLIDE, pointsAt('I1', 1));
    t.later();
    t.show(SLIDE, pointsAt('I2', 2));
    while (t.waiting()) t.later();

    expect(t.page.flatMap((e) => (e.type === 'slide' ? [[e.rev, !!e.slide.translations]] : []))).toEqual([[1, false], [2, false], [2, true]]);
  });

  it('are kept for eight items, the one longest ago let go (LIVE-R84)', () => {
    const t = setup();
    const ids = ['I1', 'I2', 'I3', 'I4', 'I5', 'I6', 'I7', 'I8', 'I9'];
    for (const id of ids.slice(1)) t.item(id);
    t.watch();
    for (const [i, id] of ids.entries()) {
      t.show(SLIDE, pointsAt(id, i + 1));
      t.later();
    }

    t.show(SLIDE, pointsAt('I2', 10));
    const second = [t.waiting(), places(t.slides().at(-1))];
    t.show(SLIDE, pointsAt('I1', 11));

    expect([second, [t.waiting(), places(t.slides().at(-1))]]).toEqual([[0, ['en Psalms 51:1-2 · EN']], [1, undefined]]);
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

describe('the Bibles and languages a slide’s verses come in', () => {
  /** What a guest has of the slide in the end. */
  function shown(t: ReturnType<typeof setup>, slide = SLIDE) {
    t.watch();
    t.show(slide);
    while (t.waiting()) t.later();
    return places(t.slides().at(-1));
  }

  /** One more book of a Bible, with the verses of the Beatitudes that say first who they are of. */
  const beatitudes = (hash: string, first: string, second: string) =>
    `INSERT INTO bible_texts VALUES ('${hash}', 'MAT', 1, '${JSON.stringify([[5, 3, 'a'], [5, 4, first], [5, 5, second]])}')`;
  const [MEEK, MOURN] = ['Blessed are the meek: for they shall possess the land.', 'Blessed are they that mourn: for they shall be comforted.'];

  it.each([
    ['the guest’s', 'h-en', MEEK, MOURN, undefined],
    ['the slide’s own', 'h-sv', MEEK, MOURN, undefined],
    ['neither', 'h-en', MOURN, MEEK, ['en Psalms 51:1-2 · EN']],
  ])('are none where a Bible is known by its words to order verses in its own way, be it %s (LIVE-R84)', (_whose, hash, first, second, expected) => {
    const t = setup();
    t.sql(beatitudes(hash, first, second));

    expect(shown(t)).toEqual(expected);
  });

  it('are looked for without asking again whether a Bible orders them in its own way (LIVE-R84)', () => {
    const t = setup();
    t.sql(beatitudes('h-en', MOURN, MEEK));
    t.item('I2');
    const texts = () => t.asked.filter((sql) => sql.includes('SELECT chunk')).length;
    shown(t);
    const first = texts();

    t.show(SLIDE, pointsAt('I2', 2));
    t.later();

    expect([first, texts() - first, places(t.slides().at(-1))]).toEqual([3, 2, ['en Psalms 51:1-2 · EN']]);
  });

  it('are none in the slide’s own language, though another Bible is chosen for it (LIVE-R84)', () => {
    const t = setup();
    t.bible('sv2', 'sv', psalms('ny', { headings: true }));
    t.sql(`UPDATE org_settings SET value = '{"sv":"bible:sv2","en":"bible:en"}' WHERE id = 'watchBibles'`);

    expect(shown(t)).toEqual(['en Psalms 51:1-2 · EN']);
  });

  it('come with the place of the slide’s own text, named in Swedish and in English (LIVE-R84)', () => {
    const t = setup();

    shown(t);

    expect(t.slides().at(-1)!.places).toEqual({ sv: 'Psaltaren 51:3-4 · SV', en: 'Psalms 51:3-4 · SV' });
  });

  it('leave a title of someone’s own as it is on the screen (LIVE-R84)', () => {
    const t = setup();
    t.sql(RETITLED);

    expect([shown(t), t.slides().at(-1)!.places]).toEqual([['en Psalms 51:1-2 · EN'], undefined]);
  });

  it('are none while the church offers its guests no languages (LIVE-R84)', () => {
    const english = `INSERT INTO org_settings VALUES ('songLanguage', 'en')`;
    const [none, some] = [setup(), setup()];
    none.sql(`${english}; UPDATE org_settings SET value = '[]' WHERE id = 'translationLanguages'`);
    some.sql(`${english}; UPDATE org_settings SET value = '["de"]' WHERE id = 'translationLanguages'`);

    expect([shown(none), shown(some)]).toEqual([undefined, ['en Psalms 51:1-2 · EN']]);
  });

  it('are as many as there is room for, the first ones whole (LIVE-R84)', () => {
    const long = (books: BibleBookText[]) => books.map((b) => ({ ...b, verses: b.verses.map(([c, v, short]): [number, number, string] => [c, v, Array.from({ length: 26 }, () => short).join(' ')]) }));
    const t = setup();
    for (const [id, lang, books] of [['svl', 'sv', psalms('sv', { headings: true })], ['enl', 'en', psalms('en')], ['del', 'de', psalms('de', { headings: true })]] as const) t.bible(id, lang, long(books));
    const runs = long(psalms('sv', { headings: true }))[0]!.verses.filter(([c, v]) => c === 51 && (v === 3 || v === 4)).map(([, n, words]) => ({ n, t: words }));
    t.sql(`UPDATE presentation_items SET source_id = 'bible:svl', content = '${JSON.stringify({ translation: 'SVL', slides: [runs] })}';
      UPDATE org_settings SET value = '["en","de"]' WHERE id = 'translationLanguages';
      UPDATE org_settings SET value = '{"en":"bible:enl","de":"bible:del"}' WHERE id = 'watchBibles'`);

    expect(shown(t, { ...SLIDE, text: bibleSlideText(runs), verses: runs })).toEqual(['en Psalms 51:1-2 · ENL']);
  });

  it('are none for an item that is no Bible text, whatever it holds (LIVE-R84)', () => {
    const t = setup();
    t.sql(`UPDATE presentation_items SET type = 'song'`);

    expect(shown(t)).toEqual([]);
  });
});

describe('an item of 1.x, which does not say which Bible it is from', () => {
  const textIn = (books: BibleBookText[], c: number, v: number) => books[0]!.verses.find((x) => x[0] === c && x[1] === v)!;
  /** The Swedish Bible with Psalms 51:3–4 and 52:3–4 in each other's place. */
  function swapped() {
    const books = psalms('sv', { headings: true });
    for (const v of [3, 4]) [textIn(books, 51, v)[2], textIn(books, 52, v)[2]] = [textIn(books, 52, v)[2], textIn(books, 51, v)[2]];
    return withNext(books, 'sv', 7);
  }
  /** With Psalm 53 too: how 52 is numbered is known only with the chapters on both sides. */
  function withNext(books: BibleBookText[], lang: string, last: number) {
    for (let v = 1; v <= last; v++) books[0]!.verses.push([53, v, verse(lang, 53, v)]);
    return books;
  }
  /** An English Bible whose Psalm 52:1–2 is as long as 51:1–2, so that the lengths speak against neither. */
  function alike() {
    const books = psalms('en');
    for (const v of [1, 2]) textIn(books, 52, v)[2] = textIn(books, 51, v)[2].replace('51.', '52.');
    return withNext(books, 'en', 6);
  }

  it('is not searched for where a Bible has it as the title says (LIVE-R84)', () => {
    const t = setup();
    t.sql(OF_1X);
    t.bible('sv2', 'sv', swapped());
    t.watch();

    t.show(SLIDE);
    t.later();

    expect([places(t.slides().at(-1)), t.waiting(), t.asked.filter(searches)]).toEqual([['en Psalms 51:1-2 · EN'], 0, []]);
  });

  it('is the original where the Bibles that have it lead to different verses (LIVE-R84)', () => {
    const t = setup();
    t.sql(`${OF_1X}; ${RETITLED}; UPDATE org_settings SET value = '{"en":"bible:en2"}' WHERE id = 'watchBibles'`);
    t.bible('en2', 'en', alike());
    t.watch();
    const shownNow = () => {
      t.show(SLIDE);
      while (t.waiting()) t.later();
      return places(t.slides().at(-1));
    };

    const first = shownNow();
    t.bible('sv2', 'sv', swapped());
    const both = shownNow();
    t.sql(`DELETE FROM bibles WHERE id = 'bible:sv'`);
    const second = shownNow();

    expect([first, both, second]).toEqual([['en Psalms 51:1-2 · EN2'], undefined, ['en Psalms 52:1-2 · EN2']]);
  });

  it('is searched for in one Bible at a time, and a slide shown meanwhile goes between them (LIVE-R84)', () => {
    const t = setup();
    t.sql(`${OF_1X}; ${RETITLED}`);
    t.watch();
    t.show(SLIDE, pointsAt('I1', 1));
    const perTurn = [];
    for (let i = 0; i < 2; i++) {
      t.later();
      perTurn.push(t.asked.filter(searches).length);
    }

    t.show(SONG, pointsAt('I2', 2));
    const meanwhile = t.slides();
    while (t.waiting()) t.later();

    expect([perTurn, meanwhile, t.slides(), t.asked.filter(searches).length]).toEqual([[0, 1], [SLIDE, SONG], [SLIDE, SONG], 2]);
  });
});
