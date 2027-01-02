// What a slideshow's shown page, or the overlay over it, is sent in to a public output besides its own texts
// (pageTranslationsView; spec 04 LIVE-R85).
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { blankPage, customPageTexts, PUBLIC_SLIDE_LIMITS, type CustomPage, type MutatorArgs, type MutatorCtx, type MutatorName, type PublicTranslation, type TextOwner } from '@gp/core';
import { Core, runMutation, type Rows } from '../../src/core.ts';

const at = 1_800_000_000_000;
const admin: MutatorCtx = { userId: 'a', role: 'admin', now: at };

/** A page of texts, each [id, text], from the top down. */
const pageOf = (...texts: [id: string, text: string][]): CustomPage => ({
  ...blankPage(),
  elements: texts.map(([id, text], i) => ({ id, kind: 'text', x: 0, y: i * 100, w: 100, h: 100, text, size: 96, bold: false, italic: false, align: 'center', color: null })),
});
const FIKA = pageOf(['a', 'Välkommen!'], ['b', 'Ta med en vän'], ['c', '18:30']);

/** An organisation translating to Ukrainian and Arabic, with a slideshow C of `page`, shown as the item I, and an overlay O of the same. */
async function org(page = FIKA) {
  const db = new DatabaseSync(':memory:');
  const rows = (sql: string, params: unknown[] = []) => {
    const st = db.prepare(sql);
    st.setReturnArrays(true);
    return st.all(...(params as never[])) as unknown as Rows;
  };
  const core = new Core();
  core.runSync('migrateOrgSchema', rows);
  const run = <N extends MutatorName>(name: N, args: MutatorArgs<N>) => runMutation({ core, rows }, name, args, admin);
  await run('addTranslationLanguage', { lang: 'uk' });
  await run('addTranslationLanguage', { lang: 'ar' });
  await run('createCustomSlide', { id: 'C', name: 'Fika', pages: [page], at });
  await run('createOverlay', { id: 'O', title: 'Fika', page, at });
  await run('createPresentation', { id: 'P', name: 'Söndag' });
  await run('addCustomSlideToPresentation', { itemId: 'I', presentationId: 'P', slideId: 'C' });
  const translate = (elementId: string, lang: string, content: string, sourceText: string, kind: TextOwner = 'slide') =>
    run('setTextTranslation', { kind, ownerId: kind === 'slide' ? 'C' : 'O', elementId, lang, content, sourceText });
  const sent = (of: { itemId: string } | { overlayId: string } = { itemId: 'I' }, shown = page) => core.view('pageTranslationsView', { ...of, texts: customPageTexts(shown) }, rows) as Promise<PublicTranslation[]>;
  return { run, translate, sent };
}

describe("a shown page's translations (LIVE-R85)", () => {
  it('have every text in the language, in the order the page is read, where all are translated', async () => {
    const o = await org(pageOf(['a', 'Välkommen!'], ['b', 'Ta med en vän']));
    await o.translate('b', 'uk', 'Беріть друзів', 'Ta med en vän');
    await o.translate('a', 'uk', 'Ласкаво просимо!', 'Välkommen!');

    expect(await o.sent()).toEqual([{ lang: 'uk', text: 'Ласкаво просимо!\nБеріть друзів' }]);
  });

  it('have the original for a text without one, and say which lines that is', async () => {
    const o = await org(pageOf(['a', 'Välkommen!'], ['b', 'Ta med en vän\noch ett gott humör'], ['c', 'Hej då']));
    await o.translate('a', 'uk', 'Ласкаво\nпросимо!', 'Välkommen!');
    await o.translate('c', 'uk', 'Бувай', 'Hej då');

    expect(await o.sent()).toEqual([{ lang: 'uk', text: 'Ласкаво\nпросимо!\nTa med en vän\noch ett gott humör\nБувай', originalLines: [2, 3] }]);
  });

  it('have the original for a text to be looked over, as its original has changed', async () => {
    const o = await org(pageOf(['a', 'Välkommen!'], ['b', 'Ta med en vän']));
    await o.translate('a', 'uk', 'Ласкаво просимо!', 'Välkommen!');
    await o.translate('b', 'uk', 'Беріть друзів', 'Ta med en granne');

    expect(await o.sent()).toEqual([{ lang: 'uk', text: 'Ласкаво просимо!\nTa med en vän', originalLines: [1] }]);
  });

  it('are left out in a language with none of its texts, so the page is the original whole', async () => {
    const o = await org();
    await o.translate('a', 'uk', 'Ласкаво просимо!', 'Välkommen!');

    expect((await o.sent()).map((t) => t.lang)).toEqual(['uk']);
  });

  it('are there for a page with nothing to translate, a time alone, so nothing is said to be missing', async () => {
    const o = await org(pageOf(['c', '18:30']));

    expect(await o.sent()).toEqual(['uk', 'ar'].map((lang) => ({ lang, text: '18:30', originalLines: [0] })));
  });

  it("are the overlay's own where it has a text of the same id as the slideshow", async () => {
    const o = await org(pageOf(['a', 'Välkommen!']));
    await o.translate('a', 'uk', 'Бiлдспель', 'Välkommen!');
    await o.translate('a', 'uk', 'Оверлей', 'Välkommen!', 'overlay');

    expect([await o.sent({ overlayId: 'O' }), await o.sent()]).toEqual([[{ lang: 'uk', text: 'Оверлей' }], [{ lang: 'uk', text: 'Бiлдспель' }]]);
  });

  it('go with the texts that are shown, not with those the page has come to have since', async () => {
    const o = await org(pageOf(['a', 'Välkommen!']));
    await o.translate('a', 'uk', 'Ласкаво просимо!', 'Välkommen!');
    await o.run('updateCustomSlide', { id: 'C', pages: [pageOf(['a', 'Hej då!'])], at: at + 1 });

    expect([await o.sent(), await o.sent({ itemId: 'I' }, pageOf(['a', 'Hej då!']))]).toEqual([[{ lang: 'uk', text: 'Ласкаво просимо!' }], []]);
  });

  it('are left out whole, never cut, where they are longer than a slide may be', async () => {
    const o = await org(pageOf(['a', 'Ett'], ['b', 'Två']));
    await o.translate('a', 'uk', 'я'.repeat(3000), 'Ett');
    await o.translate('b', 'uk', 'я'.repeat(PUBLIC_SLIDE_LIMITS.text - 3000), 'Två');
    await o.translate('a', 'ar', 'ع', 'Ett');

    expect((await o.sent()).map((t) => t.lang)).toEqual(['ar']);
  });

  it('leave out a language taken out of the list', async () => {
    const o = await org();
    await o.translate('a', 'uk', 'Ласкаво просимо!', 'Välkommen!');

    await o.run('removeTranslationLanguage', { lang: 'uk' });

    expect(await o.sent()).toEqual([]);
  });

  it('are none for a page without texts, an item that is gone, or one that is no slideshow', async () => {
    const o = await org();
    await o.translate('a', 'uk', 'Ласкаво просимо!', 'Välkommen!');
    await o.run('addHeaderToPresentation', { itemId: 'H', presentationId: 'P', title: 'Rubrik' });

    expect([await o.sent({ itemId: 'I' }, blankPage()), await o.sent({ itemId: 'X' }), await o.sent({ itemId: 'H' })]).toEqual([[], [], []]);
  });
});
