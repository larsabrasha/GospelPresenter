// Custom slides (docs/custom-slides.md) on each server adapter: made, changed, synced, put in a presentation as a
// reference, and trashed, restored and purged as a song is.
import { describe, expect, it } from 'vitest';
import { blankPage, PROTOCOL_VERSION, SCHEMA_VERSION, type CustomPage } from '@gp/core';
import { api, serverDump, setRole, type Device } from './harness.ts';
import { adapters, syncFixture } from './sync-fixture.ts';

const withText = (text: string): CustomPage => ({
  ...blankPage(),
  elements: [{ id: 't1', kind: 'text', x: 100, y: 100, w: 800, h: 160, text, size: 96, bold: false, italic: false, align: 'center', color: null }],
});

describe.each(adapters)('%s adapter: custom slides', (adapterName) => {
  const fx = syncFixture(adapterName);

  it('syncs a slide made on one device, and a change of its pages, to the others', async () => {
    await fx.bob.client.mutate('createCustomSlide', { id: 'CS', name: 'Välkommen', pages: [blankPage()], at: 1 });
    await fx.bob.client.mutate('updateCustomSlide', { id: 'CS', pages: [withText('Hej'), blankPage()], at: 2 });
    await fx.syncAll(fx.bob, fx.alice);

    const [row] = (await fx.alice.client.dump()).custom_slides;
    expect([row?.name, row?.updated_at, (JSON.parse(String(row?.pages)) as CustomPage[]).map((p) => p.elements.length)]).toEqual(['Välkommen', 2, [1, 0]]);
  });

  it('SYNC-R23: a change made offline before one made online is refused when it arrives, and its device is told', async () => {
    await fx.alice.client.mutate('createCustomSlide', { id: 'CS', name: 'Välkommen', pages: [blankPage()], at: 1 });
    await fx.syncAll(fx.alice, fx.bob);
    fx.bob.net.online = false;
    await fx.bob.client.mutate('updateCustomSlide', { id: 'CS', pages: [withText('Från iPad offline')], at: 10 });
    await fx.alice.client.mutate('updateCustomSlide', { id: 'CS', pages: [withText('Från webben')], at: 20 });
    await fx.alice.client.sync();

    fx.bob.net.online = true;
    await fx.syncAll(fx.bob, fx.alice);

    const pages = JSON.parse(String((await fx.server()).tables.custom_slides[0]?.pages)) as CustomPage[];
    expect([pages[0]?.elements.map((e) => ('text' in e ? e.text : null)), fx.bob.client.rejected.map((r) => r.error)]).toEqual([['Från webben'], ['newer-change']]);
    await fx.expectConverged(fx.alice, fx.bob);
  });

  it('SYNC-R23: a rename made offline and new pages made online later both land, each field its own', async () => {
    await fx.alice.client.mutate('createCustomSlide', { id: 'CS', name: 'Välkommen', pages: [blankPage()], at: 1 });
    await fx.syncAll(fx.alice, fx.bob);
    fx.bob.net.online = false;
    await fx.bob.client.mutate('updateCustomSlide', { id: 'CS', name: 'Välkommen hit', at: 10 });
    await fx.alice.client.mutate('updateCustomSlide', { id: 'CS', pages: [withText('Från webben')], at: 20 });
    await fx.alice.client.sync();

    fx.bob.net.online = true;
    await fx.syncAll(fx.bob, fx.alice);

    const [row] = (await fx.server()).tables.custom_slides;
    const pages = JSON.parse(String(row?.pages)) as CustomPage[];
    expect([row?.name, pages[0]?.elements.length, row?.name_at, row?.pages_at, row?.updated_at, fx.bob.client.rejected]).toEqual(['Välkommen hit', 1, 10, 20, 20, []]);
    await fx.expectConverged(fx.alice, fx.bob);
  });

  it('SYNC-R23: a change made offline after the last one online is kept', async () => {
    await fx.alice.client.mutate('createCustomSlide', { id: 'CS', name: 'Välkommen', pages: [blankPage()], at: 1 });
    await fx.syncAll(fx.alice, fx.bob);
    await fx.alice.client.mutate('updateCustomSlide', { id: 'CS', pages: [withText('Från webben')], at: 10 });
    await fx.alice.client.sync();
    fx.bob.net.online = false;
    await fx.bob.client.mutate('updateCustomSlide', { id: 'CS', pages: [withText('Från iPad offline')], at: 20 });

    fx.bob.net.online = true;
    await fx.syncAll(fx.bob, fx.alice);

    expect([(await fx.server()).tables.custom_slides[0]?.updated_at, fx.bob.client.rejected]).toEqual([20, []]);
    await fx.expectConverged(fx.alice, fx.bob);
  });

  it('refuses pages that are not a slide’s, and changes nothing', async () => {
    await fx.alice.client.mutate('createCustomSlide', { id: 'CS', name: 'Välkommen', pages: [blankPage()], at: 1 });

    await expect(fx.alice.client.mutate('updateCustomSlide', { id: 'CS', pages: [], at: 2 } as never)).rejects.toThrow();
    expect((await fx.alice.client.dump()).custom_slides[0]?.updated_at).toBe(1);
  });

  describe('its seconds for each page', () => {
    const secondsOn = async (d: Device) => (await d.client.dump()).custom_slides.map((r) => [r.page_seconds, r.page_seconds_at]);
    const made = () => fx.alice.client.mutate('createCustomSlide', { id: 'CS', name: 'Välkommen', pages: [blankPage()], at: 1 });

    it('are off in a new slideshow, and set on one device are so on the others', async () => {
      await made();
      const before = await secondsOn(fx.alice);

      await fx.alice.client.mutate('updateCustomSlide', { id: 'CS', pageSeconds: 8, at: 2 });
      await fx.syncAll(fx.alice, fx.bob);

      expect([before, await secondsOn(fx.bob)]).toEqual([[[null, null]], [[8, 2]]]);
      await fx.expectConverged(fx.alice, fx.bob);
    });

    it('are turned off again with null', async () => {
      await made();
      await fx.alice.client.mutate('updateCustomSlide', { id: 'CS', pageSeconds: 8, at: 2 });

      await fx.alice.client.mutate('updateCustomSlide', { id: 'CS', pageSeconds: null, at: 3 });
      await fx.syncAll(fx.alice, fx.bob);

      expect([await secondsOn(fx.bob), fx.alice.client.rejected]).toEqual([[[null, 3]], []]);
    });

    it('SYNC-R23: set offline before they were online are refused when they arrive, turned off or not', async () => {
      await made();
      await fx.syncAll(fx.alice, fx.bob);
      fx.bob.net.online = false;
      await fx.bob.client.mutate('updateCustomSlide', { id: 'CS', pageSeconds: 30, at: 10 });
      await fx.alice.client.mutate('updateCustomSlide', { id: 'CS', pageSeconds: null, at: 20 });
      await fx.alice.client.sync();

      fx.bob.net.online = true;
      await fx.syncAll(fx.bob, fx.alice);

      expect([await secondsOn(fx.bob), fx.bob.client.rejected.map((r) => r.error)]).toEqual([[[null, 20]], ['newer-change']]);
      await fx.expectConverged(fx.alice, fx.bob);
    });

    it('SYNC-R23: set offline, and new pages made online later, both land', async () => {
      await made();
      await fx.syncAll(fx.alice, fx.bob);
      fx.bob.net.online = false;
      await fx.bob.client.mutate('updateCustomSlide', { id: 'CS', pageSeconds: 8, at: 10 });
      await fx.alice.client.mutate('updateCustomSlide', { id: 'CS', pages: [withText('Från webben')], at: 20 });
      await fx.alice.client.sync();

      fx.bob.net.online = true;
      await fx.syncAll(fx.bob, fx.alice);

      expect([await secondsOn(fx.alice), fx.bob.client.rejected]).toEqual([[[8, 10]], []]);
      await fx.expectConverged(fx.alice, fx.bob);
    });

    it('stay through new pages, as Ångra and a new PDF write them, a new name, and the trash', async () => {
      await made();
      await fx.alice.client.mutate('updateCustomSlide', { id: 'CS', pageSeconds: 8, at: 2 });

      await fx.alice.client.mutate('updateCustomSlide', { id: 'CS', pages: [withText('Ny')], at: 3 });
      await fx.alice.client.mutate('updateCustomSlide', { id: 'CS', name: 'Nytt namn', at: 4 });
      await fx.alice.client.mutate('trashCustomSlide', { id: 'CS', at: 5 });
      await fx.alice.client.mutate('restoreCustomSlide', { id: 'CS' });
      await fx.syncAll(fx.alice);

      expect((await fx.server()).tables.custom_slides.map((r) => [r.page_seconds, r.page_seconds_at, r.deleted_at])).toEqual([[8, 2, null]]);
    });

    it.each([3, 600])('may be %i', async (pageSeconds) => {
      await made();

      await fx.alice.client.mutate('updateCustomSlide', { id: 'CS', pageSeconds, at: 2 });
      await fx.syncAll(fx.alice);

      expect((await fx.server()).tables.custom_slides[0]?.page_seconds).toBe(pageSeconds);
    });

    it('are checked by the server, whatever the app let through: whole, and from 3 to 600', async () => {
      await made();
      await fx.syncAll(fx.alice);
      const mutations = [2, 601, 0, -8, 7.5, '8'].map((pageSeconds, i) => ({ id: i + 1, name: 'updateCustomSlide', v: 1, args: { id: 'CS', pageSeconds, at: 2 } }));
      const body = { protocol: PROTOCOL_VERSION, schemaVersion: SCHEMA_VERSION, clientId: crypto.randomUUID(), mutations };

      const r = await api<{ results: { error: string }[] }>(fx.h, 'POST', '/api/sync/push', { user: 'bob', org: fx.org, body });

      expect([r.body.results.map((x) => x.error), (await fx.server()).tables.custom_slides[0]?.page_seconds]).toEqual([mutations.map(() => 'invalid-args'), null]);
    });

    it('are as they were in the organisation an export is imported into', async () => {
      await made();
      await fx.alice.client.mutate('updateCustomSlide', { id: 'CS', pageSeconds: 8, at: 2 });
      await fx.syncAll(fx.alice);
      const { tables } = await fx.server();
      const other = `org-${crypto.randomUUID()}`;
      await setRole(fx.h, 'alice', other, 'admin');

      const r = await api(fx.h, 'POST', '/api/import/legacy', { user: 'alice', org: other, body: tables });

      expect([r.status, (await serverDump(fx.h, other, 'alice')).tables.custom_slides]).toEqual([200, tables.custom_slides]);
    });
  });

  it('puts a slide in a presentation as a reference, titled by its name', async () => {
    await fx.seed();
    await fx.alice.client.mutate('createCustomSlide', { id: 'CS', name: 'Kollekt', pages: [blankPage()], at: 1 });

    await fx.alice.client.mutate('addCustomSlideToPresentation', { itemId: 'I9', presentationId: 'P', slideId: 'CS', afterItemId: 'I1' });
    await fx.syncAll(fx.alice);

    expect((await fx.items(fx.alice)).map((i) => [i.id, i.type, i.title, i.source_id])).toEqual([
      ['I1', 'song', 'Song 1', 'S1'],
      ['I9', 'custom', 'Kollekt', 'CS'],
      ['I2', 'song', 'Song 2', 'S2'],
    ]);
  });

  it('renames a slide’s items when the slide is renamed, on every device', async () => {
    await fx.seed();
    await fx.alice.client.mutate('createCustomSlide', { id: 'CS', name: 'Nytt bildspel', pages: [blankPage()], at: 1 });
    await fx.alice.client.mutate('addCustomSlideToPresentation', { itemId: 'I9', presentationId: 'P', slideId: 'CS', afterItemId: 'I1' });

    await fx.alice.client.mutate('updateCustomSlide', { id: 'CS', name: 'Mitt bildspel', at: 2 });
    await fx.syncAll(fx.alice, fx.bob);

    expect((await fx.items(fx.bob)).map((i) => [i.id, i.title])).toEqual([['I1', 'Song 1'], ['I9', 'Mitt bildspel'], ['I2', 'Song 2']]);
  });

  it('trashes, restores and purges a slide; purging one not in the trash is refused', async () => {
    await fx.alice.client.mutate('createCustomSlide', { id: 'CS', name: 'Kollekt', pages: [blankPage()], at: 1 });
    await expect(fx.alice.client.mutate('purgeCustomSlide', { id: 'CS' })).rejects.toMatchObject({ code: 'not-in-trash' });

    await fx.alice.client.mutate('trashCustomSlide', { id: 'CS', at: 5 });
    const trashed = (await fx.alice.client.dump()).custom_slides[0]?.deleted_at;
    await fx.alice.client.mutate('restoreCustomSlide', { id: 'CS' });
    const restored = (await fx.alice.client.dump()).custom_slides[0]?.deleted_at;
    await fx.alice.client.mutate('trashCustomSlide', { id: 'CS', at: 6 });
    await fx.alice.client.mutate('purgeCustomSlide', { id: 'CS' });
    await fx.syncAll(fx.alice);

    expect([trashed, restored, (await fx.server()).tables.custom_slides]).toEqual([5, null, []]);
  });
});
