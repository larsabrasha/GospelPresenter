// The translations of slideshows' and overlays' texts (docs/custom-slides.md, "Translations") on each server adapter:
// two who write at once, copies, deleting for good, what the server itself refuses, and the import.
import { describe, expect, it } from 'vitest';
import { blankPage, CUSTOM_LIMITS, LEGACY_TABLES, PROTOCOL_VERSION, SCHEMA_VERSION, type CustomPage } from '@gp/core';
import { api, device, serverDump, setRole, type Device } from './harness.ts';
import { adapters, syncFixture } from './sync-fixture.ts';

const text = (id: string, content: string, x = 100): CustomPage['elements'][number] => ({ id, kind: 'text', x, y: 100, w: 800, h: 160, text: content, size: 96, bold: false, italic: false, align: 'center', color: null });
const page = (...elements: CustomPage['elements']): CustomPage => ({ ...blankPage(), elements });
/** The slideshow CS's text `a` in Ukrainian. */
const uk = { kind: 'slide' as const, ownerId: 'CS', elementId: 'a', lang: 'uk', content: 'Ласкаво просимо', sourceText: 'Välkommen' };
/** A translation as long as it may be, in letters of three bytes: about 55 of them are a megabyte. */
const longest = { content: 'አ'.repeat(4000), sourceText: 'አ'.repeat(CUSTOM_LIMITS.text) };
const errors = (d: Device) => d.client.rejected.map((r) => r.error);

describe.each(adapters)('%s adapter: the translations of slideshows and overlays', (adapterName) => {
  const fx = syncFixture(adapterName);
  const rowsOn = async (d: Device) => (await d.client.dump()).text_translations.map((t) => [t.id, t.content, t.source_text]);

  /** The slideshow CS with the text `a`, and the overlay O with `b`, on everyone's device. */
  async function slideshow() {
    await fx.alice.client.mutate('createCustomSlide', { id: 'CS', name: 'Välkommen', pages: [page(text('a', 'Välkommen'))], at: 1 });
    await fx.alice.client.mutate('createOverlay', { id: 'O', title: 'Kollekt', page: page(text('b', 'Kollekt')), at: 1 });
    await fx.syncAll(fx.alice, fx.bob, fx.carol);
  }

  it('reach every device, a slideshow’s and an overlay’s', async () => {
    await slideshow();

    await fx.bob.client.mutate('setTextTranslation', uk);
    await fx.bob.client.mutate('setTextTranslation', { ...uk, kind: 'overlay', ownerId: 'O', elementId: 'b', content: 'Збір', sourceText: 'Kollekt' });
    await fx.syncAll(fx.bob, fx.alice);

    expect(await rowsOn(fx.alice)).toEqual([['CS:a:uk', 'Ласкаво просимо', 'Välkommen'], ['O:b:uk', 'Збір', 'Kollekt']]);
    await fx.expectConverged(fx.alice, fx.bob);
  });

  it('written while another moves the text on the page: both are kept, and the translation still goes with it', async () => {
    await slideshow();
    await fx.bob.client.mutate('setTextTranslation', uk);
    await fx.alice.client.mutate('updateCustomSlide', { id: 'CS', pages: [page(text('a', 'Välkommen', 500))], at: 5 });

    await fx.syncAll(fx.alice, fx.bob);

    const [row] = (await fx.server()).tables.custom_slides;
    expect([(JSON.parse(String(row!.pages)) as CustomPage[])[0]!.elements[0]!.x, await rowsOn(fx.alice), errors(fx.alice), errors(fx.bob)]).toEqual([500, [['CS:a:uk', 'Ласкаво просимо', 'Välkommen']], [], []]);
    await fx.expectConverged(fx.alice, fx.bob);
  });

  it('written while another changes the text say what they were made from', async () => {
    await slideshow();
    await fx.bob.client.mutate('setTextTranslation', uk);
    await fx.alice.client.mutate('updateCustomSlide', { id: 'CS', pages: [page(text('a', 'Välkommen hit'))], at: 5 });

    await fx.syncAll(fx.alice, fx.bob);

    expect(await rowsOn(fx.alice)).toEqual([['CS:a:uk', 'Ласкаво просимо', 'Välkommen']]);
  });

  it('written by two at once: the first to arrive stays, and the other is told', async () => {
    await slideshow();
    await fx.bob.client.mutate('setTextTranslation', { ...uk, content: 'Bobs', replaces: '' });
    await fx.carol.client.mutate('setTextTranslation', { ...uk, content: 'Carols', replaces: '' });

    await fx.syncAll(fx.bob, fx.carol);

    expect([await rowsOn(fx.carol), errors(fx.bob), errors(fx.carol)]).toEqual([[['CS:a:uk', 'Bobs', 'Välkommen']], [], ['newer-change']]);
    await fx.expectConverged(fx.bob, fx.carol);
  });

  it('typed in two steps before they are sent are the writer’s own, and both steps land', async () => {
    await slideshow();
    await fx.bob.client.mutate('setTextTranslation', { ...uk, content: 'Лас', replaces: '' });
    await fx.bob.client.mutate('setTextTranslation', { ...uk, replaces: 'Лас' });

    await fx.syncAll(fx.bob, fx.alice);

    expect([await rowsOn(fx.alice), errors(fx.bob)]).toEqual([[['CS:a:uk', 'Ласкаво просимо', 'Välkommen']], []]);
  });

  it('go with a copy of the text, one made elsewhere since too, and are there again after Ångra', async () => {
    await slideshow();
    await fx.bob.client.mutate('setTextTranslation', uk);
    await fx.bob.client.sync();
    // Alice has not seen the translation when she copies the text.
    await fx.alice.client.mutate('updateCustomSlide', { id: 'CS', pages: [page(text('a', 'Välkommen'), text('c', 'Välkommen'))], copies: [{ from: 'a', to: 'c' }], at: 5 });
    await fx.syncAll(fx.alice, fx.bob);
    const copied = await rowsOn(fx.bob);

    await fx.alice.client.mutate('updateCustomSlide', { id: 'CS', pages: [page()], at: 6 });
    await fx.syncAll(fx.alice, fx.bob);
    await fx.alice.client.mutate('updateCustomSlide', { id: 'CS', pages: [page(text('a', 'Välkommen'), text('c', 'Välkommen'))], at: 7 });
    await fx.syncAll(fx.alice, fx.bob);

    expect(copied).toEqual([['CS:a:uk', 'Ласкаво просимо', 'Välkommen'], ['CS:c:uk', 'Ласкаво просимо', 'Välkommen']]);
    expect(await rowsOn(fx.bob)).toEqual(copied);
    await fx.expectConverged(fx.alice, fx.bob);
  });

  it('go with a slideshow deleted for good, and one written offline meanwhile is refused, its writer told', async () => {
    await slideshow();
    await fx.bob.client.mutate('setTextTranslation', uk);
    await fx.syncAll(fx.bob, fx.alice, fx.carol);
    await fx.carol.client.mutate('setTextTranslation', { ...uk, lang: 'am', content: 'እንኳን' });
    await fx.alice.client.mutate('trashCustomSlide', { id: 'CS', at: 5 });
    await fx.alice.client.mutate('purgeCustomSlide', { id: 'CS' });

    await fx.syncAll(fx.alice, fx.carol, fx.bob);

    const { tables } = await fx.server();
    expect([tables.custom_slides, tables.text_translations, errors(fx.carol)]).toEqual([[], [], ['not-found']]);
    await fx.expectConverged(fx.alice, fx.bob, fx.carol);
  });

  it('are checked by the server, whatever the app let through: length, language, the text, and how many copies', async () => {
    await slideshow();
    const calls = [
      ['setTextTranslation', { ...uk, content: 'x'.repeat(4001) }],
      ['setTextTranslation', { ...uk, sourceText: 'x'.repeat(CUSTOM_LIMITS.text + 1) }],
      ['setTextTranslation', { ...uk, lang: 'xx' }],
      ['setTextTranslation', { ...uk, kind: 'song' }],
      ['setTextTranslation', { ...uk, elementId: 'gone' }],
      ['setTextTranslation', { ...uk, kind: 'overlay' }],
      ['updateCustomSlide', { id: 'CS', copies: Array.from({ length: CUSTOM_LIMITS.pages * CUSTOM_LIMITS.elements + 1 }, () => ({ from: 'a', to: 'c' })), at: 5 }],
    ] as const;
    const body = { protocol: PROTOCOL_VERSION, schemaVersion: SCHEMA_VERSION, clientId: crypto.randomUUID(), mutations: calls.map(([name, args], i) => ({ id: i + 1, name, v: 1, args })) };

    const r = await api<{ results: { id: number; error: string }[] }>(fx.h, 'POST', '/api/sync/push', { user: 'bob', org: fx.org, body });

    expect(r.body.results.map((x) => [x.id, x.error])).toEqual([[1, 'invalid-args'], [2, 'invalid-args'], [3, 'invalid-args'], [4, 'invalid-args'], [5, 'not-found'], [6, 'not-found'], [7, 'invalid-args']]);
    expect((await fx.server()).tables.text_translations).toEqual([]);
  });

  it('fill a slideshow to a megabyte on the server and no more, and its pages can still be saved', async () => {
    const ids = Array.from({ length: 30 }, (_, i) => `t${i}`);
    await fx.alice.client.mutate('createCustomSlide', { id: 'CS', name: 'Långt', pages: [page(...ids.map((id) => text(id, 'Kort')))], at: 1 });
    await fx.alice.client.sync();
    const mutations = ['uk', 'am'].flatMap((lang) => ids.map((elementId) => ({ name: 'setTextTranslation', v: 1, args: { ...uk, elementId, lang, ...longest } })));
    const body = { protocol: PROTOCOL_VERSION, schemaVersion: SCHEMA_VERSION, clientId: crypto.randomUUID(), mutations: mutations.map((m, i) => ({ id: i + 1, ...m })) };

    const r = await api<{ results: { error: string }[] }>(fx.h, 'POST', '/api/sync/push', { user: 'bob', org: fx.org, body });
    await fx.alice.client.sync();
    await fx.alice.client.mutate('updateCustomSlide', { id: 'CS', name: 'Långt än', at: 5 });
    await fx.alice.client.sync();

    const { tables } = await fx.server();
    const bytes = tables.text_translations.reduce((n, t) => n + Buffer.byteLength(String(t.content)) + Buffer.byteLength(String(t.source_text)), 0);
    expect([r.status, new Set(r.body.results.map((x) => x.error)), bytes <= 1_000_000, bytes > 900_000]).toEqual([200, new Set(['limit']), true, true]);
    expect([tables.custom_slides[0]!.name, errors(fx.alice)]).toEqual(['Långt än', []]);
    await fx.expectConverged(fx.alice);
  });

  it('are neither read nor written by another organisation', async () => {
    await slideshow();
    await fx.bob.client.mutate('setTextTranslation', uk);
    await fx.bob.client.sync();
    const other = `org-${crypto.randomUUID()}`;
    await setRole(fx.h, 'erik', other, 'admin');
    const erik = await device(fx.h, other, 'erik', 'admin');
    fx.track(erik);

    await expect(erik.client.mutate('setTextTranslation', { ...uk, content: 'Eriks' })).rejects.toMatchObject({ code: 'not-found' });
    await erik.client.sync();

    expect([await rowsOn(erik), (await fx.server()).tables.text_translations.map((t) => t.content)]).toEqual([[], ['Ласкаво просимо']]);
  });

  describe('in an import', () => {
    const empty = Object.fromEntries(LEGACY_TABLES.map((t) => [t, []]));
    const send = (body: unknown, org = fx.org) => api<{ error?: string; detail?: string }>(fx.h, 'POST', '/api/import/legacy', { user: 'alice', org, body });

    /** What the organisation exports, with a slideshow and an overlay and a translation of each. */
    async function exported() {
      await slideshow();
      await fx.bob.client.mutate('setTextTranslation', uk);
      await fx.bob.client.mutate('setTextTranslation', { ...uk, kind: 'overlay', ownerId: 'O', elementId: 'b', content: 'Збір', sourceText: 'Kollekt' });
      await fx.syncAll(fx.bob, fx.alice);
      return (await fx.server()).tables;
    }

    it('are as they were in the other organisation', async () => {
      const tables = await exported();
      const other = `org-${crypto.randomUUID()}`;
      await setRole(fx.h, 'alice', other, 'admin');

      const r = await send(tables, other);

      const there = (await serverDump(fx.h, other, 'alice')).tables;
      expect([r.status, tables.text_translations.length, there.text_translations, there.custom_slides]).toEqual([200, 2, tables.text_translations, tables.custom_slides]);
    });

    it('keep the text they have here when the zip is imported again', async () => {
      const tables = await exported();
      await fx.alice.client.mutate('setTextTranslation', { ...uk, content: 'Ändrad här' });
      await fx.alice.client.sync();

      await send(tables);

      expect((await fx.server()).tables.text_translations.map((t) => t.content)).toEqual(['Ändrad här', 'Збір']);
    });

    it('stay out with a slideshow deleted for good here since, and the rest of the zip comes in', async () => {
      const tables = await exported();
      await fx.alice.client.mutate('trashCustomSlide', { id: 'CS', at: 5 });
      await fx.alice.client.mutate('purgeCustomSlide', { id: 'CS' });
      await fx.alice.client.sync();

      const r = await send({ ...tables, songs: [{ id: 'song-1', name: 'Ny', author: null, publisher: null, year: null, ccli: null, deleted_at: null, draft: null }] });

      const now = (await fx.server()).tables;
      expect([r.status, now.custom_slides, now.text_translations.map((t) => t.id), now.songs.map((s) => s.id)]).toEqual([200, [], ['O:b:uk'], ['song-1']]);
    });

    it('of a slideshow deleted for good here, written elsewhere since, and of one that is an overlay here, stay out', async () => {
      const tables = await exported();
      await fx.alice.client.mutate('trashCustomSlide', { id: 'CS', at: 5 });
      await fx.alice.client.mutate('purgeCustomSlide', { id: 'CS' });
      await fx.alice.client.sync();
      // Neither was ever here, so no deletion here names them: only what they belong to keeps them out.
      const unknown = [
        { id: 'CS:a:am', owner_kind: 'slide', owner_id: 'CS', element_id: 'a', lang: 'am', content: 'እንኳን', source_text: 'Välkommen' },
        { id: 'O:b:am', owner_kind: 'slide', owner_id: 'O', element_id: 'b', lang: 'am', content: 'መባ', source_text: 'Kollekt' },
      ];

      const r = await send({ ...tables, text_translations: [...tables.text_translations, ...unknown] });

      expect([r, (await fx.server()).tables.text_translations.map((t) => t.id)]).toEqual([{ status: 200, body: { ok: true, textTranslationsLeftOut: 0 } }, ['O:b:uk']]);
    });

    it('that are more than a slideshow may have are left out for that one only, and the answer says how many', async () => {
      const tables = await exported();
      const other = `org-${crypto.randomUUID()}`;
      await setRole(fx.h, 'alice', other, 'admin');
      const many = Array.from({ length: 60 }, (_, i) => ({ id: `CS:t${i}:uk`, owner_kind: 'slide', owner_id: 'CS', element_id: `t${i}`, lang: 'uk', content: longest.content, source_text: longest.sourceText }));

      const r = await send({ ...empty, custom_slides: tables.custom_slides, overlays: tables.overlays, text_translations: [...many, ...tables.text_translations] }, other);

      const there = (await serverDump(fx.h, other, 'alice')).tables;
      // The 60, and the slideshow's own one of before.
      expect([r, there.custom_slides.length, there.text_translations.map((t) => t.id)]).toEqual([{ status: 200, body: { ok: true, textTranslationsLeftOut: 61 } }, 1, ['O:b:uk']]);
    });

    it('are refused, and named, in a language there is not', async () => {
      const r = await send({ ...empty, text_translations: [{ id: 'CS:a:xx', owner_kind: 'slide', owner_id: 'CS', element_id: 'a', lang: 'xx', content: 'x', source_text: 'y' }] });

      expect(r).toEqual({ status: 400, body: { error: 'invalid-rows', detail: 'text_translations CS:a:xx: a translation that does not read' } });
    });
  });
});
