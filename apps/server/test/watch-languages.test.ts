// The languages of public outputs against every server adapter (spec 04 §6, LIVE-R80, R81): what an anonymous page is
// told of them, when, and that no screen, and no other organisation, gets any of it.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { PublicSlide, WatchEvent } from '@gp/core';
import { Church, psalms } from './church-bibles.ts';
import { device, setRole, startAdapter, type AdapterName, type Device, type Harness } from './harness.ts';
import { ownState, Window } from './live-window.ts';
import { randomViewer, Viewer } from './output-viewer.ts';

const adapters = (process.env.SYNC_ADAPTERS ?? 'node,node-sqlite,workers').split(',') as AdapterName[];

const UK = { lang: 'uk', text: 'Ліхтарі світять' };
const slide = (over: Record<string, unknown> = {}) => ({ kind: 'song', text: 'Lyktorna lyser', verses: null, image: null, credits: null, themeId: 'light', overlay: null, ...over }) as PublicSlide;
/** The languages each `meta` told of, in the order they came. */
const told = (v: Viewer) => v.events.flatMap((e) => (e.type === 'meta' ? [e.languages] : []));
const isMeta = (e: WatchEvent) => e.type === 'meta';

describe.each(adapters)('%s adapter: the languages of public outputs', (adapterName) => {
  let h: Harness;
  let org: string;
  let admin: Device;
  const open: (() => unknown)[] = [];
  const closeAll = async () => {
    for (const close of open.splice(0)) await close();
  };

  beforeAll(async () => {
    h = await startAdapter(adapterName);
  }, 60_000);
  afterAll(async () => {
    await closeAll();
    await h?.close();
  });
  beforeEach(async () => {
    await closeAll();
    ({ org, admin } = await church());
  });

  /** An organisation with an admin's device. */
  async function church() {
    const id = `org-${crypto.randomUUID()}`;
    await setRole(h, 'anna', id, 'admin');
    const d = await device(h, id, 'anna', 'admin');
    open.push(() => d.client.close());
    return { org: id, admin: d };
  }

  /** What an admin does, pushed. */
  async function push(d: Device, ...calls: [name: string, args: unknown][]) {
    for (const [name, args] of calls) await d.client.mutate(name as 'createDisplay', args as never);
    await d.client.sync();
    expect(d.client.rejected).toEqual([]);
  }

  /** The organisation's output at a code of its own, its kind as `kind`. */
  async function output(d: Device, kind: 'public' | 'screen' = 'public') {
    const code = Array.from(crypto.getRandomValues(new Uint8Array(7)), (b) => 'abcdefghjkmnpqrstuvwxyz'[b % 23]).join('');
    await push(d, ['createDisplay', { id: `D-${code}`, name: 'Kyrkkaffet', code, kind }]);
    return { id: `D-${code}`, code };
  }

  async function follow(code: string, kind: 'watch' | 'display' = 'watch') {
    const v = await Viewer.open(h, code, randomViewer(), kind);
    open.push(() => v.close());
    await v.next((e) => e.type !== 'meta'); // its `meta` and what is shown have come
    return v;
  }

  async function presents(of = org) {
    const w = await Window.open(h, of, 'anna');
    open.push(() => w.close());
    return w;
  }

  it('come first of all, before any slide (LIVE-R80)', async () => {
    const { code } = await output(admin);
    await push(admin, ['addTranslationLanguage', { lang: 'uk' }], ['addTranslationLanguage', { lang: 'am' }]);

    const v = await follow(code);

    expect(v.events[0]).toEqual({ type: 'meta', orgName: expect.any(String), outputName: 'Kyrkkaffet', languages: { original: 'sv', translated: ['uk', 'am'] } });
  });

  it('are not mentioned where the organisation translates to none (LIVE-R80)', async () => {
    const { code } = await output(admin);
    await push(admin, ['setSongLanguage', { lang: 'en' }]);

    const v = await follow(code);

    expect(v.events[0]).toEqual({ type: 'meta', orgName: expect.any(String), outputName: 'Kyrkkaffet' });
  });

  it('are told again to a page that is open when an admin changes them (LIVE-R80)', async () => {
    const { code } = await output(admin);
    const v = await follow(code);

    await push(admin, ['addTranslationLanguage', { lang: 'uk' }]);
    await v.next((e) => e.type === 'meta' && !!e.languages);
    await push(admin, ['setSongLanguage', { lang: 'en' }]);
    await v.next((e) => e.type === 'meta' && e.languages?.original === 'en');
    await push(admin, ['removeTranslationLanguage', { lang: 'uk' }]);
    await expect.poll(() => told(v).length).toBe(4);

    expect(told(v)).toEqual([undefined, { original: 'sv', translated: ['uk'] }, { original: 'en', translated: ['uk'] }, undefined]);
  });

  it('stay with the output when it is renamed (LIVE-R80)', async () => {
    const { id, code } = await output(admin);
    await push(admin, ['addTranslationLanguage', { lang: 'uk' }]);
    const v = await follow(code);

    await push(admin, ['renameDisplay', { id, name: 'Foajén' }]);

    expect(await v.next((e) => e.type === 'meta' && e.outputName === 'Foajén')).toMatchObject({ languages: { original: 'sv', translated: ['uk'] } });
  });

  it('are never told to a screen, neither as it opens nor as they change (LIVE-R80)', async () => {
    const { code } = await output(admin, 'screen');
    const { code: open_ } = await output(admin);
    await push(admin, ['addTranslationLanguage', { lang: 'uk' }]);
    const screen = await follow(code, 'display');
    const page = await follow(open_);

    await push(admin, ['addTranslationLanguage', { lang: 'am' }]);
    await page.next((e) => e.type === 'meta' && e.languages?.translated.length === 2);

    expect(screen.events.filter(isMeta)).toEqual([{ type: 'meta', orgName: expect.any(String), outputName: 'Kyrkkaffet' }]);
  });

  it('say which of them have a Bible to read in, of those offered and in the church; a screen is not told (LIVE-R84)', async () => {
    const c = await Church.open(h);
    open.push(() => c.close());
    const before = await follow((await c.output()).code);
    await c.bible('EN', 'eng', psalms('en'));
    await c.bible('SV', 'swe', psalms('sv'));
    await c.reads(['uk', 'en', 'am'], { sv: 'bible:sv', en: 'bible:en', uk: 'bible:gone', ru: 'bible:en' });

    const page = await follow((await c.output()).code);
    const screen = await follow((await c.output('screen')).code, 'display');

    expect(told(before)[0]).toBeUndefined();
    expect(told(page)).toEqual([{ original: 'sv', translated: ['uk', 'en', 'am'], bibles: ['sv', 'en'] }]);
    expect(told(screen)).toEqual([undefined]);
  });

  it('are told again to an open page when an Admin chooses a Bible, says another language of it, or removes it (LIVE-R84)', async () => {
    const c = await Church.open(h);
    open.push(() => c.close());
    const [sv, en] = [await c.bible('SV', 'swe', psalms('sv')), await c.bible('EN', 'eng', psalms('en'))];
    await c.push(['addTranslationLanguage', { lang: 'en' }]);
    const page = await follow((await c.output()).code);

    await c.push(['setWatchBible', { lang: 'sv', bibleId: sv }]);
    await expect.poll(() => told(page).length).toBe(2);
    await c.push(['setWatchBible', { lang: 'en', bibleId: en }]);
    await expect.poll(() => told(page).length).toBe(3);
    await c.push(['setBibleLanguage', { id: en, language: 'de' }]);
    await expect.poll(() => told(page).length).toBe(4);
    await c.push(['deleteBible', { id: sv }]);
    await expect.poll(() => told(page).length).toBe(5);

    expect(told(page).map((l) => l!.bibles)).toEqual([undefined, ['sv'], ['sv', 'en'], ['sv'], undefined]);
  });

  it('come with the slide as the owner sent them, and nothing of them while it is black (LIVE-R81)', async () => {
    const { id, code } = await output(admin);
    const v = await follow(code);
    const owner = await presents();

    owner.send({ type: 'own', state: ownState('S1', { outputs: [id], slide: slide({ translations: [UK] }) }) });
    const shown = await v.next((e) => e.type === 'slide');
    const from = v.events.length;
    owner.send({ type: 'own', state: ownState('S1', { outputs: [id], slide: null }) });
    await v.next((e) => e.type === 'idle', from);
    const late = await follow(code);

    expect(shown).toEqual({ type: 'slide', slide: slide({ translations: [UK] }), rev: 1 });
    expect([v.last(), late.last()]).toEqual([{ type: 'idle' }, { type: 'idle' }]);
  });

  it.each([
    ['no list', 'Ліхтарі'],
    ['an empty text', [UK, { lang: 'am', text: '' }]],
    ['more than there is room for', ['uk', 'am', 'en'].map((lang) => ({ lang, text: 'я'.repeat(5000) }))],
  ])('do not hold the slide back when they are wrong: %s (LIVE-R81)', async (_what, translations) => {
    const { id, code } = await output(admin);
    const v = await follow(code);
    const owner = await presents();

    owner.send({ type: 'own', state: ownState('S1', { outputs: [id], slide: slide({ translations }) }) });

    expect(await v.next((e) => e.type === 'slide')).toEqual({ type: 'slide', slide: slide(), rev: 1 });
  });

  it("come with a slideshow's lines in the original and the overlay's translations, and nothing else of a page (LIVE-R85)", async () => {
    const { id, code } = await output(admin);
    const v = await follow(code);
    const owner = await presents();
    const shown = slide({ translations: [{ ...UK, text: 'Ліхтарі\nHej', originalLines: [1] }], overlay: 'Kaffe', overlayTranslations: [{ lang: 'uk', text: 'Кава' }] });
    const more = { elementId: 'e1', state: 'review' };

    owner.send({ type: 'own', state: ownState('S1', { outputs: [id], slide: { ...shown, translations: shown.translations!.map((t) => ({ ...t, ...more })), ...more } as never }) });

    expect(await v.next((e) => e.type === 'slide')).toEqual({ type: 'slide', slide: shown, rev: 1 });
  });

  it("do not hold the slide and its own translations back when the overlay's are wrong (LIVE-R85)", async () => {
    const { id, code } = await output(admin);
    const v = await follow(code);
    const owner = await presents();

    owner.send({ type: 'own', state: ownState('S1', { outputs: [id], slide: slide({ translations: [UK], overlay: 'Kaffe', overlayTranslations: [{ lang: 'uk', text: '' }] }) }) });

    expect(await v.next((e) => e.type === 'slide')).toEqual({ type: 'slide', slide: slide({ translations: [UK], overlay: 'Kaffe' }), rev: 1 });
  });

  it("come over a Bible text for the overlay alone: what is reported of the verses is left out (LIVE-R84, R85)", async () => {
    const { id, code } = await output(admin);
    const v = await follow(code);
    const owner = await presents();
    const over = { kind: 'bible', text: '1 Ljus', verses: [{ n: 1, t: 'Ljus' }], overlay: 'Kaffe', overlayTranslations: [{ lang: 'uk', text: 'Кава' }] };

    owner.send({ type: 'own', state: ownState('S1', { outputs: [id], slide: slide({ ...over, translations: [UK] }) }) });

    expect(await v.next((e) => e.type === 'slide')).toEqual({ type: 'slide', slide: slide(over), rev: 1 });
  });

  it('two slides with the same text are told apart, and one told again is the same (LIVE-R82)', async () => {
    const { id, code } = await output(admin);
    const v = await follow(code);
    const owner = await presents();
    const chorus = (partIndex: number, rev: number) => owner.send({ type: 'own', state: ownState('S1', { outputs: [id], slide: slide(), pointer: { itemId: 'I1', partIndex, black: false, overlayId: null, rev } }) });

    chorus(1, 4);
    chorus(1, 4);
    chorus(2, 5);
    await v.next((e) => e.type === 'slide' && e.rev === 5);

    expect(new Set(v.events.flatMap((e) => (e.type === 'slide' ? [`${e.slide.text} ${e.rev}`] : []))).size).toBe(2);
  });

  it("are not in what a screen gets, whose slide is the projector's (LIVE-R81)", async () => {
    const { id, code } = await output(admin, 'screen');
    const screen = await follow(code, 'display');
    const owner = await presents();
    const canvas = { slide: { kind: 'song', text: 'Lyktorna lyser', verses: null, image: null, credits: null }, themeId: 'light', overlay: null };

    owner.send({ type: 'own', state: ownState('S1', { outputs: [id], slide: slide({ translations: [UK], overlay: 'Kaffe', overlayTranslations: [UK] }), canvas: canvas as never }) });
    await expect.poll(() => JSON.stringify(screen.events)).toContain('Lyktorna lyser');

    expect(JSON.stringify(screen.events)).not.toMatch(/ranslations|Ліхтарі/);
  });

  it("are the organisation's own: another's page hears nothing of its languages or texts (LIVE-R80, R81)", async () => {
    const other = await church();
    const { id } = await output(admin);
    const { code } = await output(other.admin);
    const v = await follow(code);
    const owner = await presents();

    await push(admin, ['addTranslationLanguage', { lang: 'uk' }]);
    owner.send({ type: 'own', state: ownState('S1', { outputs: [id, `D-${code}`], slide: slide({ translations: [UK], overlay: 'Kaffe', overlayTranslations: [UK] }) }) });
    await owner.sessions((x) => x[0]?.outputs.length === 1);
    await push(other.admin, ['addTranslationLanguage', { lang: 'am' }]); // its own page is told in its turn: nothing came before

    await v.next((e) => e.type === 'meta' && !!e.languages);
    expect(v.events.map((e) => (e.type === 'meta' ? (e.languages?.translated ?? null) : e.type))).toEqual([null, 'idle', ['am']]);
  });
});
