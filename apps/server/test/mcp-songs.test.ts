// MCP's tools for the song library (docs/mcp.md "Songs"): an assistant makes a song from text it split into parts, and
// changes its details, parts, arrangements, trash and history as the song's page does, against every server adapter.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { McpKeyCreated } from '@gp/core';
import { api, device, setRole, startAdapter, type AdapterName, type Harness } from './harness.ts';

const adapters = (process.env.SYNC_ADAPTERS ?? 'node,node-sqlite,workers').split(',').filter((a) => a !== 'remote') as AdapterName[];

type Rpc = { jsonrpc: '2.0'; id: number; result?: { content: { text: string }[]; isError?: boolean } };
type Part = { id: string; label: string | null; text: string };
type Song = { id: string; name: string; author: string | null; ccli: string | null; parts: Part[]; arrangements: { id: string; name: string | null; partIds: string[] }[] };

for (const adapter of adapters) {
  describe(`MCP: the song library (${adapter})`, () => {
    let h: Harness;
    beforeAll(async () => {
      h = await startAdapter(adapter);
    }, 60_000);
    afterAll(async () => {
      await h?.close();
    });

    let org: string;
    let key: string;
    let su: string;
    beforeEach(async () => {
      org = `org-${crypto.randomUUID()}`;
      su = `su-${crypto.randomUUID()}`;
      const suToken = await setRole(h, su, org, 'superAdmin');
      const userId = `u-${crypto.randomUUID()}`;
      const session = await setRole(h, userId, org, 'user');
      expect((await api(h, 'PUT', `/api/users/${userId}/mcp`, { token: suToken, body: { enabled: true } })).status).toBe(200);
      key = (await api<McpKeyCreated>(h, 'POST', '/api/auth/mcp-keys', { token: session, body: { name: 'Claude' } })).body.secret;
    });

    let rpcId = 0;
    async function call<T = Song>(name: string, args: unknown = {}) {
      const r = await api<Rpc>(h, 'POST', '/api/mcp', { token: key, body: { jsonrpc: '2.0', id: ++rpcId, method: 'tools/call', params: { name, arguments: args } } });
      expect(r.status).toBe(200);
      return { value: JSON.parse(r.body.result!.content[0]!.text) as T, isError: !!r.body.result!.isError };
    }

    /** A device makes the song S (Härlig är jorden) with the parts V1 (Vers 1), C (Refräng) and V2 (Vers 2), and the arrangement A: V1, C, C. */
    async function seed() {
      const d = await device(h, org, su, 'superAdmin');
      await d.client.mutate('createSong', { id: 'S', name: 'Härlig är jorden' });
      await d.client.mutate('addSongPart', { id: 'V1', songId: 'S', labelText: 'Vers 1', content: 'Härlig är jorden' });
      await d.client.mutate('addSongPart', { id: 'C', songId: 'S', labelText: 'Refräng', content: 'Härlig är Guds himmel' });
      await d.client.mutate('addSongPart', { id: 'V2', songId: 'S', labelText: 'Vers 2', content: 'Tiderna växla' });
      await d.client.mutate('createArrangement', { id: 'A', songId: 'S', name: 'Kort', partIds: ['V1', 'C', 'C'] });
      await d.client.sync();
      await d.client.close();
    }
    const texts = (s: Song) => s.parts.map((p) => p.text);

    it('create_song adds a song with its parts in order, each with its label, which search_songs finds', async () => {
      const made = await call<{ songId: string; song: Song }>('create_song', {
        name: 'Blott en dag',
        author: 'Lina Sandell',
        parts: [
          { label: 'Vers 1', text: 'Blott en dag, ett ögonblick i sänder' },
          { label: 'Vers 2', text: 'Själv han är mig alla dagar nära' },
        ],
      });

      const found = await call<{ id: string }[]>('search_songs', { query: 'ögonblick' });

      expect([made.value.song.parts.map((p) => [p.label, p.text]), found.value.map((s) => s.id)]).toEqual([
        [
          ['Vers 1', 'Blott en dag, ett ögonblick i sänder'],
          ['Vers 2', 'Själv han är mig alla dagar nära'],
        ],
        [made.value.songId],
      ]);
    });

    it("create_song's arrangement names the parts by their place, from 0", async () => {
      const made = await call<{ song: Song }>('create_song', {
        name: 'Blott en dag',
        parts: [{ label: 'Vers 1', text: 'Blott en dag' }, { label: 'Refräng', text: 'Själv han är mig' }],
        arrangements: [{ name: 'Med refräng', parts: [0, 1, 0, 1] }],
      });

      const [v1, c] = made.value.song.parts.map((p) => p.id);
      expect(made.value.song.arrangements).toMatchObject([{ name: 'Med refräng', partIds: [v1, c, v1, c] }]);
    });

    it('create_song refuses an arrangement naming a place past the last part, and adds nothing', async () => {
      const r = await call<{ error: string }>('create_song', { name: 'Blott en dag', parts: [{ label: null, text: 'Blott en dag' }], arrangements: [{ parts: [0, 1] }] });

      expect([r.isError, r.value.error, (await call<unknown[]>('list_songs')).value]).toEqual([true, 'invalid-args', []]);
    });

    it('list_song_labels lists the label a new song gave a part', async () => {
      await call('create_song', { name: 'Blott en dag', parts: [{ label: 'Brygga', text: 'Blott en dag' }] });

      const labels = await call<string[]>('list_song_labels');

      expect(labels.value).toContain('Brygga');
    });

    it('update_song changes the fields named and keeps the rest', async () => {
      await seed();

      const r = await call<{ song: Song }>('update_song', { songId: 'S', author: 'Ingemann', ccli: null });

      expect(r.value.song).toMatchObject({ name: 'Härlig är jorden', author: 'Ingemann', ccli: null });
    });

    it('add_song_part puts the part right after the one named', async () => {
      await seed();

      const r = await call<{ partId: string; song: Song }>('add_song_part', { songId: 'S', label: 'Vers 3', text: 'Själarna komma', afterPartId: 'V1' });

      expect(texts(r.value.song)).toEqual(['Härlig är jorden', 'Själarna komma', 'Härlig är Guds himmel', 'Tiderna växla']);
    });

    it('update_song_part changes the text and keeps the label', async () => {
      await seed();

      const r = await call<{ song: Song }>('update_song_part', { partId: 'V2', text: 'Tiderna växla, släkten följa släktens gång' });

      expect(r.value.song.parts[2]).toEqual({ id: 'V2', label: 'Vers 2', text: 'Tiderna växla, släkten följa släktens gång' });
    });

    it('move_song_part moves a part to the place named', async () => {
      await seed();

      const r = await call<{ song: Song }>('move_song_part', { partId: 'V2', toIndex: 1 });

      expect(r.value.song.parts.map((p) => p.id)).toEqual(['V1', 'V2', 'C']);
    });

    it('remove_song_part takes the part out of the song and of its arrangements', async () => {
      await seed();

      const r = await call<{ song: Song }>('remove_song_part', { partId: 'C' });

      expect([r.value.song.parts.map((p) => p.id), r.value.song.arrangements[0]!.partIds]).toEqual([['V1', 'V2'], ['V1']]);
    });

    it('create_arrangement keeps a part as often as it is named', async () => {
      await seed();

      const r = await call<{ arrangementId: string; song: Song }>('create_arrangement', { songId: 'S', name: 'Lång', partIds: ['V1', 'C', 'V2', 'C', 'C'] });

      expect(r.value.song.arrangements.find((a) => a.id === r.value.arrangementId)).toEqual({ id: r.value.arrangementId, name: 'Lång', partIds: ['V1', 'C', 'V2', 'C', 'C'] });
    });

    it("update_arrangement writes the order whole and keeps the name", async () => {
      await seed();

      const r = await call<{ song: Song }>('update_arrangement', { arrangementId: 'A', partIds: ['V2', 'C'] });

      expect(r.value.song.arrangements).toEqual([{ id: 'A', name: 'Kort', partIds: ['V2', 'C'] }]);
    });

    it('remove_arrangement takes the arrangement away', async () => {
      await seed();

      const r = await call<{ song: Song }>('remove_arrangement', { arrangementId: 'A' });

      expect(r.value.song.arrangements).toEqual([]);
    });

    it('trash_song takes the song out of what the tools reach', async () => {
      await seed();

      await call('trash_song', { songId: 'S' });

      expect((await call<{ error: string }>('get_song', { songId: 'S' })).value.error).toBe('not-found');
    });

    it('update_song does not change a song in the trash', async () => {
      await seed();
      await call('trash_song', { songId: 'S' });

      const r = await call<{ error: string }>('update_song', { songId: 'S', name: 'Ny' });

      expect([r.isError, r.value.error]).toEqual([true, 'not-found']);
    });

    it('list_song_versions gives the song as it was before a change', async () => {
      await seed();
      await call('update_song_part', { partId: 'V1', text: 'Fel text' });

      const versions = await call<{ versionId: string; parts: Part[] }[]>('list_song_versions', { songId: 'S' });

      expect(versions.value[0]!.parts[0]).toEqual({ id: 'V1', label: 'Vers 1', text: 'Härlig är jorden' });
    });

    it('restore_song_version gives the song back its text of that version', async () => {
      await seed();
      await call('update_song_part', { partId: 'V1', text: 'Fel text' });
      const [version] = (await call<{ versionId: string }[]>('list_song_versions', { songId: 'S' })).value;

      const r = await call<{ song: Song }>('restore_song_version', { songId: 'S', versionId: version!.versionId });

      expect(texts(r.value.song)).toEqual(['Härlig är jorden', 'Härlig är Guds himmel', 'Tiderna växla']);
    });
  });
}
