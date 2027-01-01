// What the song's history holds of texts written for parts that are gone (spec 02 SONG-R24): within a song's limits, in
// the song's order, and never in place of a text that is nowhere else. Pushes to a server database, on a clock that
// moves 10 ms at each look.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FIELD_RULES, LEGACY_LIMITS, LEGACY_TABLES, legacyRowsSchema, LIMITS, parseSongSnapshot, PROTOCOL_VERSION, SCHEMA_VERSION, type SeenPart } from '@gp/core';
import { handlePush } from '@gp/sync/server';
import { nodeOrgStore, openSqlite } from '@gp/server/node';

afterEach(() => vi.restoreAllMocks());

type Change = [name: string, args: object];

/** An organisation, pushed to as `who` from a device of theirs; the answer is the refusals' codes. */
function org() {
  let now = 1_800_000_000_000;
  vi.spyOn(Date, 'now').mockImplementation(() => (now += 10));
  const store = nodeOrgStore(openSqlite(':memory:', 'node:sqlite'));
  const sent = new Map<string, number>();
  const push = async (who: string, changes: Change[], device = who) => {
    const from = sent.get(device) ?? 0;
    sent.set(device, from + changes.length);
    const mutations = changes.map(([name, args], i) => ({ id: from + i + 1, name, v: 1, args }));
    const { body } = await handlePush(store, { userId: who, role: 'user' }, { protocol: PROTOCOL_VERSION, schemaVersion: SCHEMA_VERSION, clientId: device, mutations });
    return (body as { results: { error: string }[] }).results.map((r) => r.error);
  };
  /** S's versions, newest first. */
  const versions = () => store.query("SELECT id, data FROM song_versions WHERE song_id = 'S' ORDER BY created_at DESC, id DESC").map((v) => ({ id: String(v.id), data: String(v.data), parts: parseSongSnapshot(String(v.data)).parts }));
  const restoreNewest = () => push('bob', [['restoreSongVersion', { songId: 'S', versionId: versions()[0]!.id }]]);
  return { store, push, versions, restoreNewest };
}

const seen = (over: Partial<SeenPart> = {}): SeenPart => ({ songId: 'S', songName: 'Ett', labelText: 'Chorus', index: 1, ...over });
const write = (id: string, content: string, over: Partial<SeenPart> = {}): Change => ['updateSongPart', { id, content, seen: seen(over) }];

/** S with PA (Verse) and PC (Bridge), and PB (Chorus) between them removed. */
async function withGone() {
  const o = org();
  await o.push('alice', [
    ['createSong', { id: 'S', name: 'Ett' }],
    ['addSongPart', { id: 'PA', songId: 'S', labelText: 'Verse', content: 'A' }],
    ['addSongPart', { id: 'PB', songId: 'S', labelText: 'Chorus', content: 'B' }],
    ['addSongPart', { id: 'PC', songId: 'S', labelText: 'Bridge', content: 'C' }],
    ['removeSongPart', { id: 'PB' }],
  ]);
  return o;
}

/** S with `count` parts, none of them gone. */
async function withParts(count: number) {
  const o = org();
  await o.push('alice', [['createSong', { id: 'S', name: 'Ett' }], ...Array.from({ length: count }, (_, i): Change => ['addSongPart', { id: `P${i}`, songId: 'S', labelText: null, content: 'A' }])]);
  return o;
}

describe("a text for a part that is gone keeps to the song's limits", () => {
  it('its names are shortened to what a name may be, and the text is kept', async () => {
    const o = await withGone();

    const refused = await o.push('bob', [write('PB', 'B2', { labelText: 'L'.repeat(5000), songName: 'N'.repeat(5000) })]);

    const part = o.versions()[0]!.parts[1]!;
    expect([refused, part.content, part.labelText]).toEqual([['part-gone'], 'B2', 'L'.repeat(FIELD_RULES.label.max)]);
  });

  it('a restore makes no label longer than one may be', async () => {
    const o = await withGone();
    await o.push('bob', [write('PB', 'B2', { labelText: 'L'.repeat(5000) })]);

    await o.restoreNewest();

    expect(o.store.query('SELECT max(length(text)) AS longest FROM labels')).toEqual([{ longest: FIELD_RULES.label.max }]);
  });

  it('the export can be imported', async () => {
    const o = await withGone();

    await o.push('bob', [write('PB', 'B2', { labelText: 'L'.repeat(LEGACY_LIMITS.value + 1) })]);

    const rows = Object.fromEntries(LEGACY_TABLES.map((t) => [t, o.store.query(`SELECT * FROM ${t}`)]));
    expect(legacyRowsSchema.safeParse(rows).success).toBe(true);
  });

  it('a version has no more parts than a song may, and the texts past that are not told of as kept', async () => {
    const o = await withGone(); // two parts are left
    const room = LIMITS.partsPerSong - 2;

    const refused = await o.push('bob', Array.from({ length: room + 3 }, (_, i) => write(`X${i}`, 'x')));
    await o.restoreNewest();

    expect(refused).toEqual([...Array<string>(room).fill('part-gone'), 'limit', 'limit', 'limit']);
    expect(o.store.query("SELECT count(*) AS n FROM song_parts WHERE song_id = 'S'")).toEqual([{ n: LIMITS.partsPerSong }]);
  });

  it('a song that is full already has no version with one part more', async () => {
    const o = await withParts(LIMITS.partsPerSong);
    const before = o.versions();

    const refused = await o.push('bob', [write('GONE', 'x')]);

    expect([refused, o.versions()]).toEqual([['limit'], before]);
  });

  it('a version is never larger than an import takes', async () => {
    const o = await withGone();
    o.store.query("UPDATE song_parts SET content = ? WHERE id = 'PA'", ['A'.repeat(LEGACY_LIMITS.value - 100)]); // as an import may bring it
    const before = o.versions();

    const refused = await o.push('bob', [write('PB', 'B2')]);

    expect([refused, o.versions().length]).toEqual([['too-large'], before.length]);
  });

  it('a version always reads: a text with half a surrogate pair makes none', async () => {
    const o = await withGone();
    const before = o.versions();

    const refused = await o.push('bob', [write('PB', 'B2 \ud83d')]);

    expect([refused, o.versions()]).toEqual([['invalid'], before]);
  });
});

describe('a text for a part that is gone takes the place of no other', () => {
  const holds = (o: Awaited<ReturnType<typeof withGone>>, text: string) => o.versions().some((v) => v.parts.some((p) => p.content === text));

  it.each([
    ['the same device', 'bob'],
    ['another device of the same person', 'bob-2'],
  ])("another's text in a part that went later stays in the history, when %s writes in it", async (_what, device) => {
    const o = await withGone();
    await o.push('bob', [write('PB', 'B2')]);
    await o.push('alice', [['updateSongPart', { id: 'PA', content: 'Alices text' }]]);
    await o.push('bob', [write('PB', 'B3')]); // the first version with Alice's text
    await o.push('bob', [['removeSongPart', { id: 'PA' }]]);

    await o.push('bob', [write('PA', 'Bobs text', { labelText: 'Verse', index: 0 })], device);

    expect([holds(o, 'Alices text'), holds(o, 'Bobs text'), holds(o, 'B3')]).toEqual([true, true, true]);
  });

  it('the same text from two devices is one version', async () => {
    const o = await withGone();
    await o.push('bob', [write('PB', 'B2')]);
    const before = o.versions().length;

    await o.push('bob', [write('PB', 'B2')], 'bob-2');

    expect(o.versions().length).toBe(before);
  });
});

describe('the newest version has the rest of the push too', () => {
  const contents = (parts: { content: string }[]) => parts.map((p) => p.content);

  it('so a restore of it takes back nothing that was written after the text', async () => {
    const o = await withGone();
    await o.push('bob', [write('PB', 'B2'), ['updateSongPart', { id: 'PA', content: 'A2' }], ['updateSong', { id: 'S', author: 'Bob' }]]);

    await o.restoreNewest();

    expect(contents(o.store.query("SELECT content FROM song_parts WHERE song_id = 'S' ORDER BY sort") as { content: string }[])).toEqual(['A2', 'B2', 'C']);
    expect(o.store.query('SELECT author FROM songs')).toEqual([{ author: 'Bob' }]);
  });

  it('and the one below it still has what was written over', async () => {
    const o = await withGone();

    await o.push('bob', [write('PB', 'B2'), ['updateSongPart', { id: 'PA', content: 'A2' }]]);

    expect(o.versions().slice(0, 2).map((v) => contents(v.parts))).toEqual([
      ['A2', 'B2', 'C'],
      ['A', 'B2', 'C'],
    ]);
  });

  it('with every text for a part that was gone, also of one the push itself removed', async () => {
    const o = await withGone();

    await o.push('bob', [write('PB', 'B2'), ['removeSongPart', { id: 'PA' }], write('PA', 'A2', { labelText: 'Verse', index: 0 }), ['updateSongPart', { id: 'PC', content: 'C2' }]]);

    expect(contents(o.versions()[0]!.parts)).toEqual(['A2', 'B2', 'C2']);
  });

  it('and is one version only where nothing else was written', async () => {
    const o = await withGone();
    const before = o.versions().length;

    await o.push('bob', [write('PB', 'B2'), write('PB', 'B3')]);

    expect(o.versions().length - before).toBe(1);
  });
});

it('a text is kept and told of together, or neither: a push cut off between them leaves nothing behind', async () => {
  const o = await withGone();
  const before = o.versions();
  o.store.query("CREATE TRIGGER cut_off BEFORE INSERT ON sync_mutation_result BEGIN SELECT RAISE(ABORT, 'cut off'); END");

  await expect(o.push('bob', [write('PB', 'B2')])).rejects.toThrow('cut off');

  expect(o.versions()).toEqual(before);
});

it('two parts that are gone stand as the song had them, whichever was written in first', async () => {
  const o = await withGone();
  await o.push('alice', [['removeSongPart', { id: 'PC' }], ['addSongPart', { id: 'PD', songId: 'S', labelText: null, content: 'D' }]]);

  await o.push('bob', [write('PC', 'C2', { labelText: 'Bridge', index: 2 }), write('PB', 'B2')]);

  expect(o.versions()[0]!.parts.map((p) => p.id)).toEqual(['PA', 'PB', 'PC', 'PD']);
});

it.each([
  ['the disk is full', 'database or disk is full', 'error: not kept (Error, disk-full)'],
  ['a cause there is no code for', 'no room', 'error: not kept (Error, other)'],
])('a text that could not be kept is told of by a code, without the text: %s', async (_what, says, told) => {
  const o = await withGone();
  o.store.query(`CREATE TRIGGER no_room BEFORE INSERT ON song_versions BEGIN SELECT RAISE(ABORT, '${says}'); END`);

  const refused = await o.push('bob', [write('PB', 'B2')]);

  expect(refused).toEqual([told]);
});
