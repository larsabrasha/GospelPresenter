// A text written for a part that someone else has removed meanwhile (spec 02 SONG-R24): refused, kept in the song's
// history, and its writer's device told which song and part, on every server adapter (`sync-fixture.ts`).
import { describe, expect, it } from 'vitest';
import { parseSongSnapshot, PROTOCOL_VERSION, SCHEMA_VERSION, type MutatorCtx, type SeenPart } from '@gp/core';
import { handlePush } from '@gp/sync/server';
import { nodeOrgStore, openSqlite } from '@gp/server/node';
import { device, type Device } from './harness.ts';
import { adapters, syncFixture } from './sync-fixture.ts';

describe('a text that the history cannot take', () => {
  it('is not told of as kept, and the changes after it go through', async () => {
    const store = nodeOrgStore(openSqlite(':memory:', 'node:sqlite'));
    const alice: MutatorCtx = { userId: 'alice', role: 'admin' };
    store.query("CREATE TRIGGER no_room BEFORE INSERT ON song_versions BEGIN SELECT RAISE(ABORT, 'no room'); END");
    const mutations = [
      { name: 'createSong', args: { id: 'S', name: 'Ett' } },
      { name: 'updateSongPart', args: { id: 'GONE', content: 'Text', seen: { songId: 'S', songName: 'Ett', labelText: null, index: 0 } } },
      { name: 'createSong', args: { id: 'T', name: 'Två' } },
    ].map((m, i) => ({ ...m, id: i + 1, v: 1 }));

    const pushed = await handlePush(store, alice, { protocol: PROTOCOL_VERSION, schemaVersion: SCHEMA_VERSION, clientId: 'c1', mutations });

    expect(pushed).toEqual({ status: 200, body: { lastMutationId: 3, results: [{ id: 2, error: expect.stringMatching(/^error: /) }] } });
    expect(store.query('SELECT id FROM songs ORDER BY id').map((s) => s.id)).toEqual(['S', 'T']);
  });
});

describe.each(adapters)('%s adapter: a text for a part that is gone', (adapterName) => {
  const fx = syncFixture(adapterName);

  const seen: SeenPart = { songId: 'S1', songName: 'Song 1', labelText: 'Chorus', index: 1 };

  /** S1 with a Verse, a Chorus and a Bridge, known to alice and bob. */
  async function withParts() {
    await fx.seed();
    await fx.alice.client.mutate('addSongPart', { id: 'PA', songId: 'S1', labelText: 'Verse', content: 'Första' });
    await fx.alice.client.mutate('addSongPart', { id: 'PB', songId: 'S1', labelText: 'Chorus', content: 'Andra' });
    await fx.alice.client.mutate('addSongPart', { id: 'PC', songId: 'S1', labelText: 'Bridge', content: 'Tredje' });
    await fx.syncAll(fx.alice, fx.bob);
  }

  /** Bob writes in the Chorus without a network, as the song's page does. */
  const bobWrites = (content: string) => fx.bob.client.mutate('updateSongPart', { id: 'PB', content, seen });

  const parts = async (d: Device) => (await d.client.dump()).song_parts.toSorted((a, b) => Number(a.sort) - Number(b.sort)).map((p) => [p.id, p.content]);
  /** What the newest versions of S1 hold, newest first, as `d` has them. */
  const versions = async (d: Device) =>
    (await d.client.dump()).song_versions
      .filter((v) => v.song_id === 'S1')
      .toSorted((a, b) => Number(b.created_at) - Number(a.created_at) || (String(a.id) < String(b.id) ? 1 : -1))
      .map((v) => ({ id: String(v.id), by: v.user_id, parts: parseSongSnapshot(String(v.data)).parts.map((p) => [p.id, p.labelText, p.content]) }));

  it('is refused, and its writer told of the song and the part', async () => {
    await withParts();
    await bobWrites('Andra, omskriven');
    await fx.alice.client.mutate('removeSongPart', { id: 'PB' });

    await fx.syncAll(fx.alice, fx.bob);

    expect(fx.bob.client.rejected).toEqual([{ id: expect.any(Number), error: 'part-gone', of: { ...seen, partId: 'PB' } }]);
    await fx.expectConverged(fx.alice, fx.bob);
  });

  it("is in the song's history on every device, where its part was", async () => {
    await withParts();
    await bobWrites('Andra, omskriven');
    await fx.alice.client.mutate('removeSongPart', { id: 'PB' });

    await fx.syncAll(fx.alice, fx.bob);

    const [newest] = await versions(fx.alice);
    expect(newest).toMatchObject({
      by: 'bob',
      parts: [
        ['PA', 'Verse', 'Första'],
        ['PB', 'Chorus', 'Andra, omskriven'],
        ['PC', 'Bridge', 'Tredje'],
      ],
    });
  });

  it('is back in the song when that version is restored', async () => {
    await withParts();
    await bobWrites('Andra, omskriven');
    await fx.alice.client.mutate('removeSongPart', { id: 'PB' });
    await fx.syncAll(fx.alice, fx.bob);
    const [newest] = await versions(fx.bob);

    await fx.bob.client.mutate('restoreSongVersion', { songId: 'S1', versionId: newest!.id });
    await fx.syncAll(fx.bob, fx.alice);

    expect(await parts(fx.alice)).toEqual([
      ['PA', 'Första'],
      ['PB', 'Andra, omskriven'],
      ['PC', 'Tredje'],
    ]);
    await fx.expectConverged(fx.alice, fx.bob);
  });

  it('typed in many steps is one version, with the last of them', async () => {
    await withParts();
    for (const content of ['Ny', 'Ny text', 'Ny text här']) await bobWrites(content);
    await fx.alice.client.mutate('removeSongPart', { id: 'PB' });
    await fx.alice.client.sync();
    const before = (await versions(fx.alice)).length;

    await fx.syncAll(fx.bob, fx.alice);

    const after = await versions(fx.alice);
    expect([after.length - before, after[0]!.parts[1]]).toEqual([1, ['PB', 'Chorus', 'Ny text här']]);
  });

  it('written on two devices of one person is in the history as both wrote it', async () => {
    await withParts();
    const phone = await device(fx.h, fx.org, 'bob', 'user');
    fx.track(phone);
    await phone.client.sync();
    await bobWrites('Från datorn');
    await phone.client.mutate('updateSongPart', { id: 'PB', content: 'Från telefonen', seen });
    await fx.alice.client.mutate('removeSongPart', { id: 'PB' });

    await fx.syncAll(fx.alice, fx.bob, phone);

    const texts = (await versions(fx.alice)).slice(0, 2).map((v) => v.parts[1]);
    expect(texts).toEqual([
      ['PB', 'Chorus', 'Från telefonen'],
      ['PB', 'Chorus', 'Från datorn'],
    ]);
  });

  it("lets the writer's other changes through, those before it and those after", async () => {
    await withParts();
    await fx.bob.client.mutate('updateSongPart', { id: 'PA', content: 'Före', seen: { ...seen, labelText: 'Verse', index: 0 } });
    await bobWrites('Andra, omskriven');
    await fx.bob.client.mutate('updateSong', { id: 'S1', author: 'Bob' });
    await fx.alice.client.mutate('removeSongPart', { id: 'PB' });

    await fx.syncAll(fx.alice, fx.bob);

    const { tables } = await fx.server();
    expect([await parts(fx.alice), tables.songs.find((s) => s.id === 'S1')!.author, fx.bob.client.rejected.length]).toEqual([
      [
        ['PA', 'Före'],
        ['PC', 'Tredje'],
      ],
      'Bob',
      1,
    ]);
    await fx.expectConverged(fx.alice, fx.bob);
  });

  it('is told of too when the device already knew that the part was gone', async () => {
    await withParts();
    await fx.alice.client.mutate('removeSongPart', { id: 'PB' });
    await fx.syncAll(fx.alice, fx.bob);

    await bobWrites('De sista tecknen'); // the field writes as its part goes from the page
    await fx.syncAll(fx.bob);

    expect([fx.bob.client.rejected.map((r) => r.of?.partId), (await versions(fx.bob))[0]!.parts[1]]).toEqual([['PB'], ['PB', 'Chorus', 'De sista tecknen']]);
  });

  it('is refused and kept nowhere when the whole song is deleted for good', async () => {
    await withParts();
    await bobWrites('Andra, omskriven');
    await fx.alice.client.mutate('trashSong', { id: 'S1', at: 1 });
    await fx.alice.client.mutate('purgeSong', { id: 'S1' });

    await fx.syncAll(fx.alice, fx.bob);

    expect(fx.bob.client.rejected.map((r) => [r.error, r.of?.songName])).toEqual([['not-found', 'Song 1']]);
    await fx.expectConverged(fx.alice, fx.bob);
  });

  it('is saved as any other when the song is only in the trash', async () => {
    await withParts();
    await bobWrites('Andra, omskriven');
    await fx.alice.client.mutate('trashSong', { id: 'S1', at: 1 });

    await fx.syncAll(fx.alice, fx.bob);

    expect([fx.bob.client.rejected, (await parts(fx.alice))[1]]).toEqual([[], ['PB', 'Andra, omskriven']]);
  });

  it('is saved as any other when the part is back by then', async () => {
    await withParts();
    await fx.carol.client.mutate('updateSong', { id: 'S1', author: 'Carol' }); // so that the removal, by another, keeps a version
    await fx.carol.client.sync();
    await bobWrites('Andra, omskriven');
    await fx.alice.client.mutate('removeSongPart', { id: 'PB' });
    await fx.alice.client.sync();
    await fx.alice.client.pull();
    const withPart = (await versions(fx.alice)).find((v) => v.parts.length === 3)!;
    await fx.alice.client.mutate('restoreSongVersion', { songId: 'S1', versionId: withPart.id });

    await fx.syncAll(fx.alice, fx.bob);

    expect([fx.bob.client.rejected, (await parts(fx.alice))[1]]).toEqual([[], ['PB', 'Andra, omskriven']]);
  });

  it.each([
    ['a blank text', { content: ' ', seen }],
    ["a part's label", { labelText: 'Bridge' }],
  ])('is not refused when nothing written is lost: %s', async (_what, change) => {
    await withParts();
    await fx.bob.client.mutate('updateSongPart', { id: 'PB', ...change });
    await fx.alice.client.mutate('removeSongPart', { id: 'PB' });

    await fx.syncAll(fx.alice, fx.bob);

    expect(fx.bob.client.rejected).toEqual([]);
    await fx.expectConverged(fx.alice, fx.bob);
  });

  it('from an older app, which does not say what its writer saw, is passed over as before', async () => {
    await withParts();
    await fx.bob.client.mutate('updateSongPart', { id: 'PB', content: 'Andra, omskriven' });
    await fx.alice.client.mutate('removeSongPart', { id: 'PB' });
    await fx.alice.client.sync();
    const before = (await versions(fx.alice)).length;

    await fx.syncAll(fx.bob, fx.alice);

    expect([fx.bob.client.rejected, (await versions(fx.alice)).length - before]).toEqual([[], 0]);
    await fx.expectConverged(fx.alice, fx.bob);
  });
});
