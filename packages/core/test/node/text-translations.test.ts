// The translations of slideshows' and overlays' texts (docs/custom-slides.md, "Translations"): the mutators on a
// database as on a device and on the server.
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { blankPage, CUSTOM_LIMITS, LANGUAGES, TEXT_TRANSLATION_MAX, TRANSLATIONS_MAX_BYTES, type CustomPage, type MutatorArgs, type MutatorCtx, type MutatorName, type Role } from '@gp/core';
import { Core, runMutation, type Rows } from '../../src/core.ts';
import { TRASH_RETENTION_MS } from '../../src/trash.ts';

const NOW = 1_800_000_000_000;

const box = (id: string, text: string) => ({ id, kind: 'text' as const, x: 100, y: 100, w: 800, h: 160, text, size: 96, bold: false, italic: false, align: 'center' as const, color: null });
const pageOf = (...boxes: [id: string, text: string][]): CustomPage => ({ ...blankPage(), elements: boxes.map(([id, text]) => box(id, text)) });

/** An organisation with the slideshow CS (the texts a and b, and a shape r) and the overlay O (the text n). */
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
  const runAs = <N extends MutatorName>(role: Role, name: N, args: MutatorArgs<N>) => runMutation({ core, rows }, name, args, { userId: 'u', role, now: NOW } satisfies MutatorCtx);
  const run = <N extends MutatorName>(name: N, args: MutatorArgs<N>) => runAs('user', name, args);
  const shape = { id: 'r', kind: 'rect' as const, x: 0, y: 0, w: 10, h: 10, fill: null, stroke: null, strokeWidth: 0, radius: 0 };
  const first = pageOf(['a', 'Välkommen']);
  await run('createCustomSlide', { id: 'CS', name: 'Välkommen', pages: [{ ...first, elements: [...first.elements, shape] }, pageOf(['b', 'Kaffe'])], at: 1 });
  await run('createOverlay', { id: 'O', title: 'Kollekt', page: pageOf(['n', 'Kollekt']), at: 1 });
  /** A text of the slideshow written in Ukrainian, or as `over` says. */
  const write = (over: Partial<MutatorArgs<'setTextTranslation'>> = {}) =>
    run('setTextTranslation', { kind: 'slide', ownerId: 'CS', elementId: 'a', lang: 'uk', content: 'Ласкаво просимо', sourceText: 'Välkommen', ...over });
  /** Each translation's id, text and original. */
  const translations = () => rows('SELECT id, content, source_text FROM text_translations ORDER BY id');
  const ids = () => translations().map(([id]) => id);
  return { rows, run, runAs, write, translations, ids };
}

describe('writing a translation of a text on a page', () => {
  it('keeps one row a text and language, with what it belongs to and the original it was made from', async () => {
    const o = await org();

    await o.write();
    await o.write({ content: 'Вітаємо' });

    expect(o.rows('SELECT id, owner_kind, owner_id, element_id, lang, content, source_text FROM text_translations')).toEqual([['CS:a:uk', 'slide', 'CS', 'a', 'uk', 'Вітаємо', 'Välkommen']]);
  });

  it("writes an overlay's text as a slideshow's", async () => {
    const o = await org();

    await o.write({ kind: 'overlay', ownerId: 'O', elementId: 'n', content: 'Пожертва', sourceText: 'Kollekt' });

    expect(o.rows('SELECT id, owner_kind FROM text_translations')).toEqual([['O:n:uk', 'overlay']]);
  });

  it('removes the translation when the text is blank', async () => {
    const o = await org();
    await o.write();

    await o.write({ content: ' \n' });

    expect(o.translations()).toEqual([]);
  });

  it('confirms nothing when the original was changed and the writer saw the new one', async () => {
    const o = await org();
    await o.write();
    await o.run('updateCustomSlide', { id: 'CS', pages: [pageOf(['a', 'Hjärtligt välkommen'])], at: 2 });

    await o.write({ content: 'Щиро вітаємо', sourceText: 'Hjärtligt välkommen' });

    expect(o.translations()).toEqual([['CS:a:uk', 'Щиро вітаємо', 'Välkommen']]);
  });

  it('takes the original the writer saw where the page has another by now, so it is to be looked over', async () => {
    const o = await org();
    await o.run('updateCustomSlide', { id: 'CS', pages: [pageOf(['a', 'Hjärtligt välkommen'])], at: 2 });
    await o.write({ sourceText: 'Hjärtligt välkommen' });

    await o.write({ content: 'Вітаємо', sourceText: 'Välkommen' });

    expect(o.translations()).toEqual([['CS:a:uk', 'Вітаємо', 'Välkommen']]);
  });

  it.each([
    ['a text that is gone', { elementId: 'gone' }],
    ['something that is no text', { elementId: 'r' }],
    ['a slideshow there is not', { ownerId: 'gone' }],
    ["an overlay by a slideshow's id", { kind: 'overlay' as const }],
  ])('refuses %s, so nothing is lost without a word', async (_what, over) => {
    const o = await org();

    await expect(o.write(over)).rejects.toMatchObject({ code: 'not-found' });

    expect(o.translations()).toEqual([]);
  });

  it.each([
    ['a text longer than a translation may be', { content: 'x'.repeat(TEXT_TRANSLATION_MAX + 1) }],
    ['an original longer than a text may be', { sourceText: 'x'.repeat(CUSTOM_LIMITS.text + 1) }],
    ['a language there is not', { lang: 'xx' }],
    ['a kind there is not', { kind: 'song' as never }],
  ])('refuses %s', async (_what, over) => {
    const o = await org();

    await expect(o.write(over)).rejects.toMatchObject({ code: 'invalid-args' });
  });

  it.each(['kiosk', 'guest'] as const)('is refused for a %s, who may edit neither', async (role) => {
    const o = await org();
    const t = { lang: 'uk', content: 'x', sourceText: 'y' };

    await expect(o.runAs(role, 'setTextTranslation', { kind: 'slide', ownerId: 'CS', elementId: 'a', ...t })).rejects.toMatchObject({ code: 'forbidden' });
    await expect(o.runAs(role, 'confirmTextTranslation', { kind: 'overlay', ownerId: 'O', elementId: 'n', ...t })).rejects.toMatchObject({ code: 'forbidden' });
  });
});

describe('two who write the same translation', () => {
  it("keeps another's text that the writer had not seen, and tells them", async () => {
    const o = await org();
    await o.write({ content: 'Annas', replaces: '' });

    await expect(o.write({ content: 'Eriks', replaces: '' })).rejects.toMatchObject({ code: 'newer-change' });
    await expect(o.write({ content: '', replaces: 'Eriks' })).rejects.toMatchObject({ code: 'newer-change' });

    expect(o.translations()).toEqual([['CS:a:uk', 'Annas', 'Välkommen']]);
  });

  it('writes over the text the writer saw', async () => {
    const o = await org();
    await o.write({ content: 'Annas', replaces: '' });

    await o.write({ content: 'Eriks', replaces: 'Annas' });

    expect(o.translations()).toEqual([['CS:a:uk', 'Eriks', 'Välkommen']]);
  });
});

describe('"Översättningen stämmer"', () => {
  it('takes the original the person saw as the one the translation goes with', async () => {
    const o = await org();
    await o.write();

    await o.run('confirmTextTranslation', { kind: 'slide', ownerId: 'CS', elementId: 'a', lang: 'uk', content: 'Ласкаво просимо', sourceText: 'Hjärtligt välkommen' });

    expect(o.translations()).toEqual([['CS:a:uk', 'Ласкаво просимо', 'Hjärtligt välkommen']]);
  });

  it('confirms nothing where the translation is another by then', async () => {
    const o = await org();
    await o.write({ content: 'Вітаємо' });

    await o.run('confirmTextTranslation', { kind: 'slide', ownerId: 'CS', elementId: 'a', lang: 'uk', content: 'Ласкаво просимо', sourceText: 'Hjärtligt välkommen' });

    expect(o.translations()).toEqual([['CS:a:uk', 'Вітаємо', 'Välkommen']]);
  });
});

describe('copies of a text', () => {
  const pages = [pageOf(['a', 'Välkommen'], ['a2', 'Välkommen']), pageOf(['b', 'Kaffe'])];

  it('have its translations, in the change that saves them', async () => {
    const o = await org();
    await o.write();
    await o.write({ lang: 'am', content: 'እንኳን ደህና መጡ' });

    await o.run('updateCustomSlide', { id: 'CS', pages, copies: [{ from: 'a', to: 'a2' }], at: 2 });

    expect(o.ids()).toEqual(['CS:a2:am', 'CS:a2:uk', 'CS:a:am', 'CS:a:uk']);
    expect(o.translations().find(([id]) => id === 'CS:a2:uk')).toEqual(['CS:a2:uk', 'Ласкаво просимо', 'Välkommen']);
  });

  it("have them on an overlay's page too", async () => {
    const o = await org();
    await o.write({ kind: 'overlay', ownerId: 'O', elementId: 'n', content: 'Пожертва', sourceText: 'Kollekt' });

    await o.run('updateOverlay', { id: 'O', page: pageOf(['n', 'Kollekt'], ['n2', 'Kollekt']), copies: [{ from: 'n', to: 'n2' }], at: 2 });

    expect(o.rows('SELECT id, owner_kind FROM text_translations ORDER BY id')).toEqual([['O:n2:uk', 'overlay'], ['O:n:uk', 'overlay']]);
  });

  it('have them when the copy is of a copy made before the same save', async () => {
    const o = await org();
    await o.write();

    await o.run('updateCustomSlide', { id: 'CS', pages: [pageOf(['a', 'Välkommen'], ['a3', 'Välkommen'])], copies: [{ from: 'a', to: 'a2' }, { from: 'a2', to: 'a3' }], at: 2 });

    expect(o.ids()).toContain('CS:a3:uk');
  });

  it('have them when the text was cut, saved without, and then pasted', async () => {
    const o = await org();
    await o.write();
    await o.run('updateCustomSlide', { id: 'CS', pages: [pageOf(['b', 'Kaffe'])], at: 2 });

    await o.run('updateCustomSlide', { id: 'CS', pages: [pageOf(['b', 'Kaffe'], ['a2', 'Välkommen'])], copies: [{ from: 'a', to: 'a2' }], at: 3 });

    expect(o.ids()).toContain('CS:a2:uk');
  });

  it('leave a translation the copy has already as it is', async () => {
    const o = await org();
    await o.write();
    await o.write({ elementId: 'b', content: 'Кава', sourceText: 'Kaffe' });

    await o.run('updateCustomSlide', { id: 'CS', pages, copies: [{ from: 'a', to: 'b' }], at: 2 });

    expect(o.translations()).toEqual([['CS:a:uk', 'Ласкаво просимо', 'Välkommen'], ['CS:b:uk', 'Кава', 'Kaffe']]);
  });

  it('are not made when the save itself is refused for a newer one', async () => {
    const o = await org();
    await o.write();
    await o.run('updateCustomSlide', { id: 'CS', pages: [pageOf(['a', 'Välkommen'])], at: 9 });

    // As a shell runs it: the refusal is thrown before anything is copied.
    await expect(o.run('updateCustomSlide', { id: 'CS', pages, copies: [{ from: 'a', to: 'a2' }], at: 2 })).rejects.toMatchObject({ code: 'newer-change' });

    expect(o.ids()).toEqual(['CS:a:uk']);
  });
});

describe("a change of an overlay by a slideshow's id", () => {
  const asOverlay = { kind: 'overlay', ownerId: 'CS' } as const;

  it.each([
    ['a save with copies', 'updateOverlay', { id: 'CS', page: pageOf(['z', 'Välkommen']), copies: [{ from: 'a', to: 'z' }], at: 2 }],
    ['a confirmation', 'confirmTextTranslation', { ...asOverlay, elementId: 'a', lang: 'uk', content: 'Ласкаво просимо', sourceText: 'Ny text' }],
    ['a deletion', 'deleteOverlay', { id: 'CS' }],
  ] as const)("leaves the slideshow's translations as they are: %s", async (_what, name, args) => {
    const o = await org();
    await o.write();

    await o.run(name, args as never);

    expect(o.rows('SELECT id, owner_kind, source_text FROM text_translations')).toEqual([['CS:a:uk', 'slide', 'Välkommen']]);
  });

  it.each(['Інше', ''])('is refused when it writes "%s" over the slideshow’s', async (content) => {
    const o = await org();
    await o.write();

    await expect(o.write({ ...asOverlay, content })).rejects.toMatchObject({ code: 'not-found' });

    expect(o.translations()).toEqual([['CS:a:uk', 'Ласкаво просимо', 'Välkommen']]);
  });
});

describe('a text removed from its page', () => {
  it('keeps its translation, unseen, so Ångra brings both back', async () => {
    const o = await org();
    await o.write();

    await o.run('updateCustomSlide', { id: 'CS', pages: [pageOf(['b', 'Kaffe'])], at: 2 });
    await o.run('updateCustomSlide', { id: 'CS', pages: [pageOf(['a', 'Välkommen'])], at: 3 });

    expect(o.translations()).toEqual([['CS:a:uk', 'Ласкаво просимо', 'Välkommen']]);
  });
});

describe('deleting for good', () => {
  /** The slideshow and the overlay, each with a translation. */
  async function translated() {
    const o = await org();
    await o.write();
    await o.write({ kind: 'overlay', ownerId: 'O', elementId: 'n', content: 'Пожертва', sourceText: 'Kollekt' });
    return o;
  }

  it('takes a slideshow’s translations with it, but not before it leaves the trash', async () => {
    const o = await translated();
    await o.run('trashCustomSlide', { id: 'CS', at: 5 });
    const trashed = o.ids();

    await o.run('purgeCustomSlide', { id: 'CS' });

    expect([trashed, o.ids()]).toEqual([['CS:a:uk', 'O:n:uk'], ['O:n:uk']]);
  });

  it.each([
    ['emptied', 'emptyTrash', {}],
    ['past its 30 days', 'purgeExpiredTrash', { now: NOW }],
  ] as const)('takes them when the trash is %s', async (_what, name, args) => {
    const o = await translated();
    await o.run('createCustomSlide', { id: 'CS2', name: 'Kvar', pages: [pageOf(['k', 'Kvar'])], at: 1 });
    await o.write({ ownerId: 'CS2', elementId: 'k', content: 'Тут', sourceText: 'Kvar' });
    await o.run('trashCustomSlide', { id: 'CS', at: NOW - TRASH_RETENTION_MS });

    await o.run(name, args as never);

    expect(o.ids()).toEqual(['CS2:k:uk', 'O:n:uk']);
  });

  it('takes an overlay’s translations with it', async () => {
    const o = await translated();

    await o.run('deleteOverlay', { id: 'O' });

    expect(o.ids()).toEqual(['CS:a:uk']);
  });
});

describe('how much translated text a slideshow may have', () => {
  const long = 'አ'.repeat(TEXT_TRANSLATION_MAX);
  /** Texts enough that their translations to every language pass the limit. */
  const many = Array.from({ length: 10 }, (_, i): [string, string] => [`m${i}`, 'Kort']);

  /** A slideshow of `many` with as many translations as it may have. */
  async function full() {
    const o = await org();
    await o.run('updateCustomSlide', { id: 'CS', pages: [pageOf(...many)], at: 2 });
    const fill = async () => {
      for (const { code } of LANGUAGES) for (const [elementId] of many) await o.write({ elementId, lang: code, content: long, sourceText: 'Kort' });
    };
    const refused = await fill().then(() => null, (e: { code: string }) => e.code);
    // The shell rolls a refused change back; here the row it wrote is taken out by hand.
    o.rows('DELETE FROM text_translations WHERE rowid = (SELECT max(rowid) FROM text_translations)');
    return { ...o, refused, size: () => Number(o.rows('SELECT sum(length(CAST(content AS BLOB))) FROM text_translations')[0]![0]) };
  }

  it('is a megabyte: one more is refused, and one may still be removed', async () => {
    const o = await full();
    const before = o.ids().length;

    await o.write({ elementId: 'm0', lang: LANGUAGES[0].code, content: '' });

    expect([o.refused, o.size() < TRANSLATIONS_MAX_BYTES, o.ids().length]).toEqual(['limit', true, before - 1]);
  });

  it('counts those of texts no longer there last: they go to make room', async () => {
    const o = await full();
    await o.run('updateCustomSlide', { id: 'CS', pages: [pageOf(['m0', 'Kort'], ['ny', 'Ny'])], at: 3 });

    await o.write({ elementId: 'ny', content: long, sourceText: 'Ny' });

    const elements = new Set(o.rows('SELECT element_id FROM text_translations').map(([e]) => e));
    expect([...elements].toSorted()).toEqual(['m0', 'ny']);
  });

  it('never stops a save of the pages: a copy there is no room for is without translations', async () => {
    const o = await full();
    const before = o.ids();

    await o.run('updateCustomSlide', { id: 'CS', pages: [pageOf(...many, ['c', 'Kort'])], copies: [{ from: 'm0', to: 'c' }], at: 3 });

    expect([o.rows("SELECT json_array_length(pages, '$[0].elements') FROM custom_slides WHERE id = 'CS'"), o.ids()]).toEqual([[[many.length + 1]], before]);
  });
});
