// The songs' translations (spec 02 SONG-R59 to R70): the mutators on a database with foreign keys on, as on a device
// and on the server, and what a translation is worth against its original.
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import {
  FIELD_RULES, isTranslationLanguages, LANGUAGES, linesGone, pastedParagraphs, TRANSLATION_LANGUAGES_MAX, translationLanguages, translationProgress, translationState,
  type MutatorCtx, type MutatorArgs, type MutatorName,
} from '@gp/core';
import { Core, runMutation, type Rows } from '../../src/core.ts';

const admin: MutatorCtx = { userId: 'a', role: 'admin', now: 1_800_000_000_000 };

/** An organisation with the song S (parts P1 and P2) and the song T (part Q1). */
async function org() {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON');
  const rows = (sql: string, params: unknown[] = []) => {
    const st = db.prepare(sql);
    st.setReturnArrays(true);
    return st.all(...(params as never[])) as unknown as Rows;
  };
  const core = new Core();
  core.runSync('migrateOrgSchema', rows);
  const run = <N extends MutatorName>(name: N, args: MutatorArgs<N>) => runMutation({ core, rows }, name, args, admin);
  await run('createSong', { id: 'S', name: 'Ett' });
  await run('addSongPart', { id: 'P1', songId: 'S', labelText: null, content: 'Första' });
  await run('addSongPart', { id: 'P2', songId: 'S', labelText: null, content: 'Andra' });
  await run('createSong', { id: 'T', name: 'Två' });
  await run('addSongPart', { id: 'Q1', songId: 'T', labelText: null, content: 'Tredje' });
  /** Each translation's id, text and original. */
  const translations = () => rows('SELECT id, content, source_text FROM song_part_translations ORDER BY id');
  const languages = () => rows("SELECT value FROM org_settings WHERE id = 'translationLanguages'")[0]?.[0];
  return { rows, run, translations, languages };
}

/** The same with P1 and P2 in Ukrainian and P1 in English. */
async function translated() {
  const o = await org();
  await o.run('setPartTranslation', { partId: 'P1', lang: 'uk', content: 'Перший', sourceText: 'Första' });
  await o.run('setPartTranslation', { partId: 'P2', lang: 'uk', content: 'Другий', sourceText: 'Andra' });
  await o.run('setPartTranslation', { partId: 'P1', lang: 'en', content: 'First', sourceText: 'Första' });
  return o;
}

describe('writing a translation (SONG-R60, R61)', () => {
  it('keeps the text with the original the writer saw, not the one the part has here', async () => {
    const o = await org();

    await o.run('setPartTranslation', { partId: 'P1', lang: 'uk', content: 'Перший', sourceText: 'Den första' });

    expect(o.translations()).toEqual([['P1:uk', 'Перший', 'Den första']]);
  });

  it('keeps the original it was made from while its text is changed', async () => {
    const o = await translated();
    await o.run('updateSongPart', { id: 'P2', content: 'Ny text' });

    await o.run('setPartTranslation', { partId: 'P2', lang: 'uk', content: 'Другий!', sourceText: 'Ny text' });

    expect(o.translations()).toContainEqual(['P2:uk', 'Другий!', 'Andra']);
  });

  it('is removed when its text is blank, the other languages kept', async () => {
    const o = await translated();

    await o.run('setPartTranslation', { partId: 'P1', lang: 'uk', content: ' \n ', sourceText: 'Första' });

    expect(o.translations().map(([id]) => id)).toEqual(['P1:en', 'P2:uk']);
  });

  it('does nothing for a part that is gone', async () => {
    const o = await org();

    await o.run('setPartTranslation', { partId: 'X', lang: 'uk', content: 'Перший', sourceText: 'Första' });

    expect(o.translations()).toEqual([]);
  });

  it.each([
    ['a language there is not', { partId: 'P1', lang: 'xx', content: 'a', sourceText: 'b' }],
    ['a text over the most a part takes', { partId: 'P1', lang: 'uk', content: 'x'.repeat(FIELD_RULES.partContent.max + 1), sourceText: 'b' }],
    ['an original over the most a part takes', { partId: 'P1', lang: 'uk', content: 'a', sourceText: 'x'.repeat(FIELD_RULES.partContent.max + 1) }],
  ])('refuses %s', async (_what, args) => {
    const o = await org();

    const run = o.run('setPartTranslation', args);

    await expect(run).rejects.toMatchObject({ code: 'invalid-args' });
  });

  it('goes with the original the person saw once confirmed, its text as it was', async () => {
    const o = await translated();

    await o.run('confirmPartTranslation', { partId: 'P2', lang: 'uk', content: 'Другий', sourceText: 'Ny text' });

    expect(o.translations()).toContainEqual(['P2:uk', 'Другий', 'Ny text']);
  });

  it('is not confirmed when its text is another than the person saw', async () => {
    const o = await translated();

    await o.run('confirmPartTranslation', { partId: 'P2', lang: 'uk', content: 'Інший', sourceText: 'Ny text' });

    expect(o.translations()).toContainEqual(['P2:uk', 'Другий', 'Andra']);
  });

  it('makes no translation when a missing one is confirmed', async () => {
    const o = await org();

    await o.run('confirmPartTranslation', { partId: 'P1', lang: 'uk', content: 'Перший', sourceText: 'Första' });

    expect(o.translations()).toEqual([]);
  });
});

describe('a text for a part that is gone (SONG-R67)', () => {
  const gone = { partId: 'X', lang: 'uk', sourceText: 'Första' };

  it.each([
    ['typed', 'setPartTranslation', { ...gone, content: 'Перший', replaces: '' }],
    ['pasted, with no part of the song left', 'pasteTranslation', { songId: 'S', lang: 'uk', parts: [{ partId: 'X', content: 'Перший', sourceText: 'Första' }] }],
  ] as const)('is refused, so its writer hears of it: %s', async (_what, name, args) => {
    const o = await org();

    const run = o.run(name, args as never);

    await expect(run).rejects.toMatchObject({ code: 'not-found' });
  });

  it.each([
    ['typed', 'setPartTranslation', { ...gone, content: ' ', replaces: 'Перший' }],
    ['pasted', 'pasteTranslation', { songId: 'S', lang: 'uk', parts: [{ partId: 'X', content: '', sourceText: 'Första' }] }],
  ] as const)('is not when it is blank, as nothing is lost: %s', async (_what, name, args) => {
    const o = await org();

    await o.run(name, args as never);

    expect(o.translations()).toEqual([]);
  });
});

describe('pasting a whole translation in (SONG-R63)', () => {
  it('replaces the texts of the parts it names, with the originals seen, and leaves the rest', async () => {
    const o = await translated();

    await o.run('pasteTranslation', { songId: 'S', lang: 'uk', parts: [{ partId: 'P1', content: 'Новий', sourceText: 'Första nu' }] });

    expect(o.translations()).toEqual([
      ['P1:en', 'First', 'Första'],
      ['P1:uk', 'Новий', 'Första nu'],
      ['P2:uk', 'Другий', 'Andra'],
    ]);
  });

  it("leaves out a part of another song and one that is gone", async () => {
    const o = await org();
    const part = (partId: string) => ({ partId, content: 'Текст', sourceText: 'Text' });

    await o.run('pasteTranslation', { songId: 'S', lang: 'uk', parts: [part('Q1'), part('X'), part('P1')] });

    expect(o.translations()).toEqual([['P1:uk', 'Текст', 'Text']]);
  });
});

describe('how much translated text a song may have (SONG-R66)', () => {
  const long = 'አ'.repeat(FIELD_RULES.partContent.max);
  /** S with P1 in every language there is room for, and the next one. */
  async function full() {
    const o = await org();
    for (const { code: lang } of LANGUAGES) {
      const refused = await o.run('setPartTranslation', { partId: 'P1', lang, content: long, sourceText: long }).then(
        () => null,
        (e: unknown) => e,
      );
      if (refused) return { ...o, refused, lang };
    }
    throw new Error('never full');
  }

  it('is refused past TRANSLATIONS_MAX_BYTES, typed or pasted', async () => {
    const o = await full();

    const pasted = o.run('pasteTranslation', { songId: 'S', lang: o.lang, parts: [{ partId: 'P1', content: long, sourceText: long }] });

    expect(o.refused).toMatchObject({ code: 'limit' });
    await expect(pasted).rejects.toMatchObject({ code: 'limit' });
  });

  it("does not stop the song's own changes, a translation removed, or another song's", async () => {
    const o = await full();

    await o.run('updateSongPart', { id: 'P1', content: 'Ny text' });
    await o.run('addSongPart', { id: 'P3', songId: 'S', labelText: null, content: long });
    await o.run('setPartTranslation', { partId: 'P1', lang: LANGUAGES[0].code, content: '', sourceText: 'Ny text' });
    await o.run('setPartTranslation', { partId: 'Q1', lang: 'uk', content: long, sourceText: 'Tredje' });

    expect(o.translations().map(([id]) => id)).toEqual(expect.arrayContaining(['Q1:uk']));
  });
});

describe('what goes away with its part or song', () => {
  it("a removed part's translations go, the other parts' stay", async () => {
    const o = await translated();

    await o.run('removeSongPart', { id: 'P1' });

    expect(o.translations().map(([id]) => id)).toEqual(['P2:uk']);
  });

  it.each([
    ['purgeSong', { id: 'S' }],
    ['emptyTrash', {}],
  ] as const)("a song's translations go with it (%s), another song's stay", async (name, args) => {
    const o = await translated();
    await o.run('setPartTranslation', { partId: 'Q1', lang: 'uk', content: 'Третій', sourceText: 'Tredje' });
    await o.run('trashSong', { id: 'S', at: 1 });

    await o.run(name, args as never);

    expect([o.translations().map(([id]) => id), o.rows('SELECT id FROM songs')]).toEqual([['Q1:uk'], [['T']]]);
  });

  it('an import over a song takes its parts and their translations away', async () => {
    const o = await translated();

    await o.run('importSongs', { songs: [{ id: 'N', name: 'Ett', author: null, publisher: null, ccli: null, parts: [{ id: 'N1', labelText: null, content: 'Ny' }], arrangements: [], replaces: 'S' }] });

    expect([o.translations(), o.rows("SELECT id FROM song_parts WHERE song_id = 'S'")]).toEqual([[], [['N1']]]);
  });
});

describe('the languages (SONG-R59, R64)', () => {
  it('are listed in the order they were added, each once', async () => {
    const o = await org();

    for (const lang of ['uk', 'am', 'uk']) await o.run('addTranslationLanguage', { lang });

    expect(o.languages()).toBe('["uk","am"]');
  });

  it('are at most TRANSLATION_LANGUAGES_MAX', async () => {
    const o = await org();
    const codes = LANGUAGES.map((l) => l.code);
    for (const lang of codes.slice(0, TRANSLATION_LANGUAGES_MAX)) await o.run('addTranslationLanguage', { lang });

    const oneMore = o.run('addTranslationLanguage', { lang: codes[TRANSLATION_LANGUAGES_MAX]! });

    await expect(oneMore).rejects.toMatchObject({ code: 'limit' });
  });

  it('keep their translations when taken out of the list', async () => {
    const o = await translated();
    await o.run('addTranslationLanguage', { lang: 'uk' });
    const before = o.translations();

    await o.run('removeTranslationLanguage', { lang: 'uk' });

    expect([o.languages(), o.translations()]).toEqual(['[]', before]);
  });

  it('have a code each, as a browser names it without its region', () => {
    const codes = LANGUAGES.map((l) => l.code);

    expect([new Set(codes).size, codes.filter((c) => !/^[a-z]{2,3}$/.test(c))]).toEqual([codes.length, []]);
  });

  it.each([
    [undefined, []],
    ['nonsense', []],
    ['{"uk":1}', []],
    ['["uk","xx",3,"am","uk"]', ['uk', 'am']],
  ])('read from the stored value %s as %j', (stored, expected) => {
    expect(translationLanguages(stored)).toEqual(expected);
  });

  it.each([
    ['[]', true],
    ['["uk","am"]', true],
    ['["uk","uk"]', false],
    ['["xx"]', false],
    ['nonsense', false],
    [JSON.stringify(LANGUAGES.slice(0, TRANSLATION_LANGUAGES_MAX + 1).map((l) => l.code)), false],
  ])('a stored list %s is one the mutators write: %s', (value, expected) => {
    expect(isTranslationLanguages(value)).toBe(expected);
  });
});

describe('whether a translation goes with its original (SONG-R62)', () => {
  it.each([
    ['the same text', 'Härlig är jorden\nhärlig är', 'Härlig är jorden\nhärlig är', 'ready'],
    ['white space at the ends of lines', 'Härlig är jorden  \nhärlig är\t', 'Härlig är jorden\nhärlig är', 'ready'],
    ['blank lines', '\nHärlig är jorden\n\nhärlig är\n', 'Härlig är jorden\nhärlig är', 'ready'],
    ["Windows' line ends", 'Härlig är jorden\r\nhärlig är', 'Härlig är jorden\nhärlig är', 'ready'],
    ['a comma', 'Härlig är jorden,\nhärlig är', 'Härlig är jorden\nhärlig är', 'review'],
    ['a line that is two', 'Härlig är\njorden', 'Härlig är jorden', 'review'],
    ['lines in another order', 'härlig är\nHärlig är jorden', 'Härlig är jorden\nhärlig är', 'review'],
    ['white space first on a line', ' Härlig är jorden', 'Härlig är jorden', 'review'],
  ])('%s: %#', (_what, original, sourceText, expected) => {
    expect(translationState(original, { sourceText })).toBe(expected);
  });

  it('is missing without a translation', () => {
    expect(translationState('Härlig är jorden', undefined)).toBe('missing');
  });

  it.each([
    ['a line changed', 'Ett\nTvå', 'Ett\nTre', ['Två']],
    ['a line added', 'Ett', 'Ett\nTvå', []],
    ['lines in another order', 'Ett\nTvå', 'Två\nEtt', []],
    ['only white space at the end of a line', 'Ett \nTvå', 'Ett\nTvå', []],
  ])('the lines it was made from that are gone: %s', (_what, sourceText, original, expected) => {
    expect(linesGone(sourceText, original)).toEqual(expected);
  });
});

describe('how far a song is translated (SONG-R69)', () => {
  const parts = [
    { id: 'P1', content: 'Ett' },
    { id: 'P2', content: 'Två' },
    { id: 'P3', content: ' \n' },
  ];
  const t = (partId: string, sourceText: string, lang = 'uk') => ({ partId, lang, content: 'Текст', sourceText });

  it.each([
    ['nothing, another language left out', [t('P1', 'Ett', 'en')], { state: 'none', done: 0, of: 2 }],
    ['a part of it', [t('P1', 'Ett')], { state: 'some', done: 1, of: 2 }],
    ['every part with text', [t('P1', 'Ett'), t('P2', 'Två')], { state: 'ready', done: 2, of: 2 }],
    ['one to look over, though another is missing', [t('P1', 'Ett förut')], { state: 'review', done: 1, of: 2 }],
  ])('%s', (_what, translations, expected) => {
    expect(translationProgress(parts, translations, 'uk')).toEqual(expected);
  });

  it('is none for a song without text', () => {
    expect(translationProgress([parts[2]!], [], 'uk')).toEqual({ state: 'none', done: 0, of: 0 });
  });
});

describe('a pasted text divided at the blank lines (SONG-R70)', () => {
  it.each([
    ['a blank line between', 'a\nb\n\nc', ['a\nb', 'c']],
    ['several blank lines, and lines of only spaces', 'a\n\n \t\n\nb', ['a', 'b']],
    ['blank lines around it', '\n\na\n\n', ['a']],
    ["Windows' line ends", 'a\r\nb\r\n\r\nc', ['a\nb', 'c']],
    ['spaces at the ends of lines, those first kept', '  a  \nb ', ['  a\nb']],
    ['no blank line', 'a\nb', ['a\nb']],
    ['nothing but blank lines', ' \n\n', []],
  ])('%s', (_what, pasted, expected) => {
    expect(pastedParagraphs(pasted)).toEqual(expected);
  });
});

describe("the view of songs' translations", () => {
  type View = { original: string; languages: string[]; translations: { partId: string; lang: string }[] };
  const view = (o: Awaited<ReturnType<typeof org>>, songIds: string[]) => new Core().view<View>('songTranslationsView', { songIds }, async (sql, params) => o.rows(sql, params as unknown[]));

  it('has every language of the songs asked for, chosen or not, and of no other song', async () => {
    const o = await translated();
    await o.run('setPartTranslation', { partId: 'Q1', lang: 'uk', content: 'Третій', sourceText: 'Tredje' });

    const { translations } = await view(o, ['S']);

    expect(translations.map((t) => `${t.partId}:${t.lang}`)).toEqual(['P1:en', 'P1:uk', 'P2:uk']);
  });

  it('lists the languages without the one the songs are written in, which is Swedish until someone says', async () => {
    const o = await org();
    for (const lang of ['uk', 'en', 'sv']) await o.run('addTranslationLanguage', { lang });
    const before = await view(o, []);
    await o.run('setSongLanguage', { lang: 'en' });

    const after = await view(o, []);

    expect([before.original, before.languages, after.original, after.languages]).toEqual(['sv', ['uk', 'en'], 'en', ['uk', 'sv']]);
  });
});
