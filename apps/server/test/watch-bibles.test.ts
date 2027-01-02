// A Bible slide in the guests' languages against every server adapter (spec 04 §6, LIVE-R84): the verses on the slide and
// no others, from the organisation's own Bibles, to public outputs alone, after the slide itself.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { bibleSlideText, type BibleSlide, type PublicSlide, type WatchEvent } from '@gp/core';
import { Church, psalms, verse } from './church-bibles.ts';
import { startAdapter, type AdapterName, type Harness } from './harness.ts';
import { ownState, Window } from './live-window.ts';
import { randomViewer, Viewer } from './output-viewer.ts';

const adapters = (process.env.SYNC_ADAPTERS ?? 'node,node-sqlite,workers').split(',') as AdapterName[];

const SV = psalms('sv', { headings: true });
/** What the presenting window reports of Psalm 51's verses, as the item has them. */
const runs = (...numbers: number[]): BibleSlide => numbers.map((n) => ({ n, t: SV[0]!.verses.find(([c, v]) => c === 51 && v === n)![2] }));
const slide = (verses: BibleSlide, over: Partial<PublicSlide> = {}): PublicSlide => ({ kind: 'bible', text: bibleSlideText(verses), verses, image: null, credits: 'Psaltaren 51 · SV', themeId: 'light', overlay: null, ...over });
const slides = (v: Viewer) => v.events.flatMap((e) => (e.type === 'slide' ? [e.slide] : []));
const translated = (e: WatchEvent) => e.type === 'slide' && !!e.slide.translations;
const at = (itemId: string, partIndex = 0, rev = 1) => ({ itemId, partIndex, black: false, overlayId: null, rev });

describe.each(adapters)('%s adapter: Bible texts in the guests’ languages', (adapterName) => {
  let h: Harness;
  let church: Church;
  const logged: Record<string, unknown>[] = [];
  const open: (() => unknown)[] = [];
  const closeAll = async () => {
    for (const close of open.splice(0)) await close();
  };

  beforeAll(async () => {
    h = await startAdapter(adapterName, { log: (e) => logged.push(e) });
  }, 60_000);
  afterAll(async () => {
    await closeAll();
    await h?.close();
  });
  beforeEach(async () => {
    await closeAll();
    logged.length = 0;
    church = await newChurch();
  });

  /** A church with a Swedish, an English and a Russian Bible, and a presentation; nothing chosen for its guests. */
  async function newChurch() {
    const c = await Church.open(h);
    open.push(() => c.close());
    await c.bible('SV', 'swe', SV);
    await c.bible('EN', 'eng', psalms('en'));
    await c.bible('RU', null, psalms('ru', { headings: true, before: true }));
    await c.push(['createPresentation', { id: 'P', name: 'Söndag' }]);
    return c;
  }
  const choose = (c = church) => c.reads(['en', 'ru'], { en: 'bible:en', ru: 'bible:ru' });

  async function follow(code: string, kind: 'watch' | 'display' = 'watch') {
    const v = await Viewer.open(h, code, randomViewer(), kind);
    open.push(() => v.close());
    await v.next((e) => e.type !== 'meta');
    return v;
  }
  async function presents(c = church) {
    const w = await Window.open(h, c.org, 'anna');
    open.push(() => w.close());
    return w;
  }
  /** Shows a slide, and then a song's: what came of the first is all there, as an organisation's work is done in turn. */
  async function showThenSong(owner: Window, v: Viewer, outputs: string[], first: PublicSlide, pointer = at('I1')) {
    owner.send({ type: 'own', state: ownState('S1', { outputs, slide: first, pointer }) });
    await v.next((e) => e.type === 'slide');
    await new Promise((r) => setTimeout(r, 150)); // a fixed wait: what must not come says nothing when it does not
    owner.send({ type: 'own', state: ownState('S1', { outputs, slide: { ...slide([]), kind: 'song', text: 'Sången', verses: null }, pointer: at('I2', 0, 2) }) });
    await v.next((e) => e.type === 'slide' && e.slide.kind === 'song');
    return slides(v).filter((s) => s.kind === 'bible');
  }

  it('come after the slide itself, each with its own Bible’s numbers and its place (LIVE-R84)', async () => {
    await choose();
    await church.passage('I1', 3, 4, SV);
    const { id, code } = await church.output();
    const v = await follow(code);
    const owner = await presents();

    owner.send({ type: 'own', state: ownState('S1', { outputs: [id], slide: slide(runs(3, 4)), pointer: at('I1') }) });
    await v.next(translated);

    const [first, then] = v.events.filter((e) => e.type === 'slide');
    expect(first).toEqual({ type: 'slide', slide: slide(runs(3, 4)), rev: 1 });
    expect(then).toEqual({
      type: 'slide',
      rev: 1,
      slide: {
        ...slide(runs(3, 4)),
        lang: 'sv',
        places: { sv: 'Psaltaren 51:3-4 · SV', en: 'Psalms 51:3-4 · SV' },
        translations: [
          { lang: 'en', text: `1 ${verse('en', 51, 1)} 2 ${verse('en', 51, 2)}`, verses: [{ n: 1, t: verse('en', 51, 1) }, { n: 2, t: verse('en', 51, 2) }], credits: 'Psalms 51:1-2 · EN' },
          { lang: 'ru', text: `3 ${verse('ru', 51, 1)} 4 ${verse('ru', 51, 2)}`, verses: [{ n: 3, t: verse('ru', 51, 1) }, { n: 4, t: verse('ru', 51, 2) }], credits: 'Psalms 50:3-4 · RU' },
        ],
      },
    });
  });

  it('are there at once for the item’s next slide, and for a guest who comes later (LIVE-R84)', async () => {
    await choose();
    await church.passage('I1', 3, 12, SV);
    const parts = (JSON.parse(String((await church.admin.client.query(`SELECT content FROM presentation_items WHERE id = 'I1'`))[0]!.content)) as { slides: BibleSlide[] }).slides;
    const { id, code } = await church.output();
    const v = await follow(code);
    const owner = await presents();
    const show = (i: number) => owner.send({ type: 'own', state: ownState('S1', { outputs: [id], slide: slide(parts[i]!), pointer: at('I1', i, i + 1) }) });

    show(0);
    await v.next(translated);
    show(1);
    const second = await v.next((e) => e.type === 'slide' && e.rev === 2);
    const late = await follow(code);

    expect([translated(second), late.last()]).toEqual([true, second]);
  });

  it('are none, and the slide as it came, where no Bible is chosen (LIVE-R84)', async () => {
    await church.push(['addTranslationLanguage', { lang: 'en' }]);
    await church.passage('I1', 3, 4, SV);
    const { id, code } = await church.output();
    const v = await follow(code);

    expect(await showThenSong(await presents(), v, [id], slide(runs(3, 4)))).toEqual([slide(runs(3, 4))]);
  });

  it('are never what a changed client sends with the slide (LIVE-R84)', async () => {
    await church.passage('I1', 3, 4, SV);
    const { id, code } = await church.output();
    const v = await follow(code);
    const made = { lang: 'sv', places: { sv: 'Made up', en: 'Made up' }, translations: [{ lang: 'en', text: 'Made up', verses: [{ n: 1, t: 'Made up' }], credits: 'Psalms 51:1 · EN' }] };

    expect(await showThenSong(await presents(), v, [id], slide(runs(3, 4), made))).toEqual([slide(runs(3, 4))]);
  });

  it.each([
    ['another verse than the item’s slide has', runs(5), 'I1', 0],
    ['a slide the item does not have', runs(3, 4), 'I1', 7],
    ['an item of another presentation', runs(3, 4), 'I9', 0],
    ['an item that is not there', runs(3, 4), 'I0', 0],
  ])('are not to be had by naming %s (LIVE-R84)', async (_what, verses, itemId, partIndex) => {
    await choose();
    await church.passage('I1', 3, 4, SV);
    await church.push(['createPresentation', { id: 'P2', name: 'En annan dag' }]);
    await church.passage('I9', 3, 4, SV, 'P2');
    const { id, code } = await church.output();
    const v = await follow(code);

    const owner = await presents();

    const refused = await showThenSong(owner, v, [id], slide(verses), at(itemId, partIndex));
    owner.send({ type: 'own', state: ownState('S1', { outputs: [id], slide: slide(runs(3, 4)), pointer: at('I1', 0, 3) }) });
    await v.next(translated); // the item's own slide, which has them: only what was named was wrong

    expect(refused.at(-1)).toEqual(slide(verses, { translations: [] })); // and that there are none is said
  });

  it('never come from another church’s Bibles (LIVE-R84)', async () => {
    await choose();
    const other = await Church.open(h);
    open.push(() => other.close());
    await other.push(['createPresentation', { id: 'P', name: 'Söndag' }]);
    await other.reads(['en'], { en: 'bible:en' });
    await other.passage('I1', 3, 4, SV);
    const { id, code } = await other.output();
    const v = await follow(code);

    expect(await showThenSong(await presents(other), v, [id], slide(runs(3, 4)))).toEqual([slide(runs(3, 4))]);
  });

  it('are never told to a screen, whose picture is the same as without them (LIVE-R84)', async () => {
    await choose();
    await church.passage('I1', 3, 4, SV);
    const [screen, page] = [await church.output('screen'), await church.output()];
    const [tv, v] = [await follow(screen.code, 'display'), await follow(page.code)];
    const owner = await presents();
    const { kind, text, verses, image, credits } = slide(runs(3, 4));
    const canvas = { slide: { kind, text, verses, image, credits }, themeId: 'light', overlay: null };

    owner.send({ type: 'own', state: ownState('S1', { outputs: [screen.id, page.id], slide: slide(runs(3, 4)), canvas, pointer: at('I1') }) });
    await v.next(translated);
    await tv.next((e) => e.type === 'canvas');

    expect(tv.events.filter((e) => e.type !== 'meta' && e.type !== 'idle')).toEqual([{ type: 'canvas', canvas, now: expect.any(Number) }]);
  });

  it('leave out a Bible that does not read, and the others come; its text is in no log (LIVE-R84)', async () => {
    await choose();
    await church.passage('I1', 3, 4, SV);
    await h.orgSql!(church.org, `UPDATE bible_texts SET chunk = '[[51, 1, "Markörvers' WHERE chunk LIKE '%en 51.1 %'`);
    const { id, code } = await church.output();
    const v = await follow(code);
    const owner = await presents();

    owner.send({ type: 'own', state: ownState('S1', { outputs: [id], slide: slide(runs(3, 4)), pointer: at('I1') }) });
    const e = (await v.next(translated)) as Extract<WatchEvent, { type: 'slide' }>;
    await expect.poll(() => logged.some((l) => l.event === 'live-bible-failed')).toBe(true);

    expect(e.slide.translations!.map((t) => t.lang)).toEqual(['ru']);
    expect(logged.filter((l) => l.event === 'live-bible-failed')).toEqual([{ event: 'live-bible-failed', orgId: church.org, error: 'SyntaxError', code: 'invalid-json', at: expect.any(Array) }]);
    expect(JSON.stringify(logged)).not.toMatch(/Mark|51\.\d/);
  });

  it.each([
    ['is removed', (c: Church) => c.push(['deleteBible', { id: 'bible:sv' }])],
    ['has another text by now', async (c: Church) => void (await c.bible('SV', 'swe', psalms('ny', { headings: true })))],
  ])('are none, and the page is told so, where the Bible the passage is from %s (LIVE-R84)', async (_what, change) => {
    await choose();
    await church.passage('I1', 3, 4, SV);
    await change(church);
    const { id, code } = await church.output();
    const v = await follow(code);

    expect(await showThenSong(await presents(), v, [id], slide(runs(3, 4)))).toEqual([slide(runs(3, 4)), slide(runs(3, 4), { translations: [] })]);
  });

  it.each<[string, (c: Church) => Promise<unknown>, string[]]>([
    ['nothing', async () => {}, ['Psalms 51:1-2 · EN', 'Psalms 50:3-4 · RU']],
    ['the choice, to none', (c) => c.reads([], {}), []],
    ['the choice, to one language', (c) => c.reads([], { ru: 'bible:ru' }), ['Psalms 50:3-4 · RU']],
    ['the item’s text', (c) => h.orgSql!(c.org, `UPDATE presentation_items SET content = replace(content, 'sv ', 'xx ') WHERE id = 'I1'`), []],
    ['a Bible, removed', (c) => c.push(['deleteBible', { id: 'bible:en' }]), ['Psalms 50:3-4 · RU']],
    ['a Bible, to another text', (c) => c.bible('EN', 'eng', psalms('zz')), ['Psalms 51:1-2 · EN', 'Psalms 50:3-4 · RU']],
    ['the languages, to none', (c) => c.push(['removeTranslationLanguage', { lang: 'en' }], ['removeTranslationLanguage', { lang: 'ru' }]), []],
  ])('are not what was found before a change of %s (LIVE-R84)', async (what, change, expected) => {
    await choose();
    await church.passage('I1', 3, 4, SV);
    const { id, code } = await church.output();
    const v = await follow(code);
    const owner = await presents();
    owner.send({ type: 'own', state: ownState('S1', { outputs: [id], slide: slide(runs(3, 4)), pointer: at('I1') }) });
    await v.next(translated);

    await change(church);
    const before = slides(v).length;
    owner.send({ type: 'own', state: ownState('S1', { outputs: [id], slide: slide(runs(3, 4)), pointer: at('I1', 0, 2) }) });
    await v.next((e) => e.type === 'slide' && e.rev === 2);
    await showThenSong(owner, v, [id], slide(runs(3, 4)), at('I1', 0, 2));

    const after = slides(v).slice(before).filter((s) => s.kind === 'bible');
    const places = (s: PublicSlide | undefined) => (s?.translations ?? []).map((t) => t.credits);
    expect(places(after.at(-1))).toEqual(expected);
    // Nor for a moment: at first the slide alone, or all there is to have.
    expect(after.filter((s) => s.translations && JSON.stringify(places(s)) !== JSON.stringify(expected))).toEqual([]);
    if (what.includes('another text')) expect(JSON.stringify(after)).not.toContain('en 51.');
  });

  it('are found for an item of 1.x too,which does not say which Bible it is from (LIVE-R84)', async () => {
    await choose();
    await church.passage('I1', 3, 4, SV);
    await h.orgSql!(church.org, `UPDATE presentation_items SET source_id = 'I1', content = json_set(content, '$.translation', '') WHERE id = 'I1'`);
    const { id, code } = await church.output();
    const v = await follow(code);
    const owner = await presents();

    owner.send({ type: 'own', state: ownState('S1', { outputs: [id], slide: slide(runs(3, 4)), pointer: at('I1') }) });

    expect(await v.next(translated)).toMatchObject({ slide: { lang: 'sv', translations: [{ credits: 'Psalms 51:1-2 · EN' }, { credits: 'Psalms 50:3-4 · RU' }] } });
  });
});
