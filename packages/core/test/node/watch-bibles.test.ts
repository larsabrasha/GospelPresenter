// What an Admin says of a Bible, its language and its abbreviation (spec 05 BIBLE-R18), and the Bible a guest reads in, by
// language (spec 04 LIVE-R84): the changes, and the choices as the settings show them.
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { bibleId, NO_ABBREVIATION, type MutatorCtx } from '@gp/core';
import { Core, runMutation, type MutationDb, type Rows } from '../../src/core.ts';

const admin: MutatorCtx = { userId: 'a', role: 'admin', now: 1000 };
const HASH = (n: number) => String(n).repeat(64);

/** An organisation whose songs are in Swedish and translated to English and Ukrainian, with a Swedish, an English and a nameless Bible. */
async function org() {
  const db = new DatabaseSync(':memory:');
  const rows = (sql: string, params: unknown[] = []) => {
    const st = db.prepare(sql);
    st.setReturnArrays(true);
    return st.all(...(params as never[])) as unknown as Rows;
  };
  const core = new Core();
  core.runSync('migrateOrgSchema', rows);
  db.exec('CREATE TABLE IF NOT EXISTS kept_bibles (id TEXT PRIMARY KEY)'); // a device's own, which the view reads
  for (const n of [1, 2, 3, 4]) db.prepare('INSERT INTO bible_blobs (hash, verse_count) VALUES (?, 7)').run(HASH(n));
  const o: MutationDb = { core, rows };
  const run = (name: string, args: unknown, as = admin) => runMutation(o, name, args, as);
  const bible = (abbreviation: string, language: string | null, n: number) => run('importBible', { name: `Bibel ${n}`, abbreviation, language, contentHash: HASH(n) });
  await run('addTranslationLanguage', { lang: 'en' });
  await run('addTranslationLanguage', { lang: 'uk' });
  await bible('SFB', 'swe', 1);
  await bible('WEB', 'en-GB', 2);
  await bible(NO_ABBREVIATION, null, 3);
  return {
    run,
    bible,
    choose: (lang: string, id: string | null) => run('setWatchBible', { lang, bibleId: id }),
    stored: () => JSON.parse(String(rows("SELECT value FROM org_settings WHERE id = 'watchBibles'")[0]?.[0] ?? '{}')) as Record<string, string>,
    row: (id: string) => rows('SELECT abbreviation, language, content_hash FROM bibles WHERE id = ?', [id])[0],
    ids: () => rows('SELECT id FROM bibles ORDER BY id').map((r) => r[0]),
    view: <T>(name: string) => core.view<T>(name, { locale: 'sv' }, async (sql, params) => rows(sql, params as unknown[])),
  };
}
const SFB = bibleId('SFB');
const WEB = bibleId('WEB');

describe('the language of a Bible (BIBLE-R18)', () => {
  it.each([
    ['swe', 'sv'],
    ['en-GB', 'en'],
    ['nor', 'nb'],
    ['grc', null],
    ['not a tag at all', null],
    [null, null],
  ])('is the app’s own for what a file says: %s', async (said, lang) => {
    const o = await org();

    await o.bible('X', said, 4);

    expect((await o.view<{ id: string; lang: string | null }[]>('biblesView')).find((b) => b.id === bibleId('X'))!.lang).toBe(lang);
  });

  it('is what an Admin says, and stays when the file is imported again', async () => {
    const o = await org();

    await o.run('setBibleLanguage', { id: SFB, language: 'nb' });
    await o.bible('SFB', 'swe', 4);

    expect(o.row(SFB)).toEqual(['SFB', 'nb', HASH(4)]);
  });

  it('is the file’s where nobody has said one, when it is imported again', async () => {
    const o = await org();
    await o.run('setBibleLanguage', { id: SFB, language: null });

    await o.bible('SFB', 'swe', 4);

    expect(o.row(SFB)).toEqual(['SFB', 'swe', HASH(4)]);
  });

  it('is one the app has, or none', async () => {
    const o = await org();

    await expect(o.run('setBibleLanguage', { id: SFB, language: 'grc' })).rejects.toMatchObject({ code: 'invalid-args' });
  });
});

describe('the abbreviation of a Bible (BIBLE-R18)', () => {
  it('is what an Admin writes, and stays when the file is imported again, which is still the same Bible', async () => {
    const o = await org();

    await o.run('setBibleAbbreviation', { id: SFB, abbreviation: ' Folkbibeln ' });
    await o.bible('SFB', 'swe', 4);

    expect([o.row(SFB), o.ids().length]).toEqual([['Folkbibeln', 'swe', HASH(4)], 3]);
  });

  it('is never blank', async () => {
    const o = await org();

    await expect(o.run('setBibleAbbreviation', { id: SFB, abbreviation: ' ' })).rejects.toMatchObject({ code: 'invalid-args' });
  });

  it('missing in two files makes two Bibles: neither takes the other’s place, its language and its readers', async () => {
    const o = await org();
    const first = bibleId(HASH(3));
    await o.run('setBibleLanguage', { id: first, language: 'uk' });
    await o.choose('uk', first);

    await o.bible(NO_ABBREVIATION, null, 4);

    expect([o.ids().filter((i) => i !== SFB && i !== WEB), o.row(first), o.stored()]).toEqual([[first, bibleId(HASH(4))], [NO_ABBREVIATION, 'uk', HASH(3)], { uk: first }]);
  });
});

describe('the Bible a guest reads in (LIVE-R84)', () => {
  it('is none from the start, for each language they may choose, the songs’ own first', async () => {
    const o = await org();

    expect(await o.view('watchBiblesView')).toEqual([
      { lang: 'sv', bibles: [{ id: SFB, name: 'Bibel 1', contentHash: HASH(1) }], chosen: null },
      { lang: 'en', bibles: [{ id: WEB, name: 'Bibel 2', contentHash: HASH(2) }], chosen: null },
      { lang: 'uk', bibles: [], chosen: null },
    ]);
  });

  it('is not asked for where the songs are not translated', async () => {
    const o = await org();
    for (const lang of ['en', 'uk']) await o.run('removeTranslationLanguage', { lang });

    expect(await o.view('watchBiblesView')).toEqual([]);
  });

  it('is chosen one language at a time, and taken back the same way', async () => {
    const o = await org();

    await o.choose('sv', SFB);
    await o.choose('en', WEB);
    const both = o.stored();
    await o.choose('sv', null);

    expect([both, o.stored()]).toEqual([{ sv: SFB, en: WEB }, { en: WEB }]);
    expect((await o.view<{ chosen: string | null }[]>('watchBiblesView')).map((l) => l.chosen)).toEqual([null, WEB, null]);
  });

  it.each([
    ['in another language', 'en', SFB, 'invalid-args'],
    ['whose language nobody has said', 'uk', bibleId(HASH(3)), 'invalid-args'],
    ['that is gone', 'en', 'bible:gone', 'not-found'],
  ])('is never one %s', async (_which, lang, id, code) => {
    const o = await org();

    await expect(o.choose(lang, id)).rejects.toMatchObject({ code });
    expect(o.stored()).toEqual({});
  });

  it('is none once it is removed, also when the same one is imported again; the other choices stay', async () => {
    const o = await org();
    await o.choose('sv', SFB);
    await o.choose('en', WEB);

    await o.run('deleteBible', { id: WEB });
    await o.bible('WEB', 'eng', 4);

    expect(o.stored()).toEqual({ sv: SFB });
  });

  it.each([
    ['is said to be in another language', 'nb', {}],
    ['is said to be in none', null, {}],
    ['is said to be in the one it is in', 'sv', { sv: SFB }],
  ])('when it %s', async (_what, language, expected) => {
    const o = await org();
    await o.choose('sv', SFB);

    await o.run('setBibleLanguage', { id: SFB, language });

    expect(o.stored()).toEqual(expected);
  });

  it('is the same after the file is imported again', async () => {
    const o = await org();
    await o.choose('sv', SFB);

    await o.bible('SFB', 'eng', 4);

    expect([o.stored(), (await o.view<{ chosen: string | null }[]>('watchBiblesView'))[0]!.chosen]).toEqual([{ sv: SFB }, SFB]);
  });
});
