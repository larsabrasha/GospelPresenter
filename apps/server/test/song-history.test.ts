// Song history (spec 02 SONG-R20–R24 as decided in D9 and on 2026-10-31): the mutators run on a
// server database with a clock the test sets, as the sync engine runs them (`ctx.now`).
import { describe, expect, it } from 'vitest';
import { LANGUAGES, LEGACY_LIMITS, LIMITS, parseSongSnapshot, SONG_VERSION_LIMIT, SONG_VERSION_WINDOW_MS, type MutatorName } from '@gp/core';
import { runMutation } from '@gp/core/core';
import { nodeOrgStore, openSqlite } from '../src/node.ts';

const MIN = 60 * 1000;

function org() {
  const store = nodeOrgStore(openSqlite(':memory:', 'node:sqlite'));
  const clock = { now: 1_000_000_000 };
  /** Runs a mutator as `user` would through the sync, at the clock's time; `client` runs it as a device does (no clock). */
  const run = (name: MutatorName, args: unknown, user = 'alice', client = false) =>
    store.transaction(() => runMutation(store, name, args, { userId: user, role: 'admin', ...(client ? {} : { now: clock.now }) }));
  const versions = (song = 'S') =>
    store.query('SELECT id, user_id, created_at, name, data FROM song_versions WHERE song_id = ? ORDER BY created_at, id', [song]) as {
      id: string;
      user_id: string;
      created_at: number;
      name: string;
      data: string;
    }[];
  const parts = (song = 'S') => store.query('SELECT id, content, label_id FROM song_parts WHERE song_id = ? ORDER BY sort', [song]);
  const song = (id = 'S') => store.query('SELECT name, author, publisher, year, ccli FROM songs WHERE id = ?', [id])[0];
  return { store, clock, run, versions, parts, song };
}

/** A song "Ett" with two parts and an arrangement of them, made at the clock's time. */
async function withSong() {
  const o = org();
  await o.run('createSong', { id: 'S', name: 'Ett', author: 'A' });
  await o.run('addSongPart', { id: 'P1', songId: 'S', labelText: 'Verse', content: 'Första' });
  await o.run('addSongPart', { id: 'P2', songId: 'S', labelText: 'Chorus', content: 'Andra' });
  await o.run('createArrangement', { id: 'A1', songId: 'S', name: 'Kort', partIds: ['P1', 'P2', 'P1'] });
  return o;
}

describe('keeping versions of a song', () => {
  it('SONG-R20: keeps the song as it was before a change', async () => {
    const o = await withSong();
    const before = o.versions().length;
    o.clock.now += 31 * MIN;

    await o.run('updateSongPart', { id: 'P1', content: 'Ändrad' });

    const newest = parseSongSnapshot(o.versions().at(-1)!.data);
    expect(o.versions().length).toBe(before + 1);
    expect(newest.parts.map((p) => p.content)).toEqual(['Första', 'Andra']);
  });

  it('SONG-R20: keeps no new version for changes by the same person within 30 minutes', async () => {
    const o = await withSong();
    o.clock.now += 31 * MIN;
    await o.run('updateSongPart', { id: 'P1', content: 'Ett' });
    const count = o.versions().length;

    o.clock.now += SONG_VERSION_WINDOW_MS - 1;
    await o.run('updateSongPart', { id: 'P1', content: 'Två' });

    expect(o.versions().length).toBe(count);
  });

  it('keeps a new version when someone else changes the song within 30 minutes', async () => {
    const o = await withSong();
    o.clock.now += 31 * MIN;
    await o.run('updateSongPart', { id: 'P1', content: 'Alices text' });

    o.clock.now += MIN;
    await o.run('updateSongPart', { id: 'P1', content: 'Bobs text' }, 'bob');

    expect(parseSongSnapshot(o.versions().at(-1)!.data).parts[0]!.content).toBe('Alices text');
  });

  it('keeps no version of a new song before it has parts', async () => {
    const o = org();
    await o.run('createSong', { id: 'S', name: 'Ny' });

    await o.run('addSongPart', { id: 'P1', songId: 'S', labelText: null, content: 'Första' });

    expect(o.versions()).toEqual([]);
  });

  it('keeps no version on a device: versions come with the sync', async () => {
    const o = await withSong();
    const count = o.versions().length;
    o.clock.now += 31 * MIN;

    await o.run('updateSongPart', { id: 'P1', content: 'Ändrad' }, 'alice', true);

    expect(o.versions().length).toBe(count);
  });

  it('keeps no version when the song is as the newest version has it', async () => {
    const o = await withSong();
    o.clock.now += 31 * MIN;
    await o.run('updateSong', { id: 'S', author: 'B' });
    await o.run('updateSong', { id: 'S', author: 'A' }); // back as the newest version has it
    const count = o.versions().length;

    o.clock.now += 1;
    await o.run('updateSong', { id: 'S', author: 'C' }, 'bob');

    expect(o.versions().length).toBe(count);
  });

  it('D9: keeps the whole song: its fields, parts with their labels, and arrangements', async () => {
    const o = await withSong();
    await o.run('updateSong', { id: 'S', publisher: 'F', year: 1999, ccli: '123' });
    o.clock.now += 31 * MIN;

    await o.run('updateSong', { id: 'S', name: 'Nytt namn' });

    expect(parseSongSnapshot(o.versions().at(-1)!.data)).toEqual({
      name: 'Ett',
      author: 'A',
      publisher: 'F',
      year: 1999,
      ccli: '123',
      parts: [
        { id: 'P1', labelId: 'label:verse', labelText: 'Verse', labelColor: expect.any(String), content: 'Första' },
        { id: 'P2', labelId: 'label:chorus', labelText: 'Chorus', labelColor: expect.any(String), content: 'Andra' },
      ],
      arrangements: [{ id: 'A1', name: 'Kort', partIds: ['P1', 'P2', 'P1'] }],
      translations: [],
    });
  });

  it.each([
    ['moveSongPart', { id: 'P2', toIndex: 0 }],
    ['removeSongPart', { id: 'P2' }],
    ['updateArrangement', { id: 'A1', name: 'Lång' }],
    ['appendArrangementPart', { id: 'A1', partId: 'P2' }],
    ['removeArrangementPart', { id: 'A1', index: 0, partId: 'P1' }],
    ['moveArrangementPart', { id: 'A1', index: 0, partId: 'P1', by: 1 }],
    ['removeArrangement', { id: 'A1' }],
  ] as const)('SONG-R20: %s keeps a version first', async (name, args) => {
    const o = await withSong();
    const count = o.versions().length;
    o.clock.now += 31 * MIN;

    await o.run(name, args);

    expect(o.versions().length).toBe(count + 1);
  });

  it('SONG-R21: keeps at most 50 versions, dropping the oldest', async () => {
    const o = await withSong();
    for (let i = 0; i < SONG_VERSION_LIMIT + 5; i++) {
      o.clock.now += 31 * MIN;
      await o.run('updateSongPart', { id: 'P1', content: `Text ${i}` });
    }

    const kept = o.versions();
    expect(kept.length).toBe(SONG_VERSION_LIMIT);
    expect(parseSongSnapshot(kept.at(-1)!.data).parts[0]!.content).toBe(`Text ${SONG_VERSION_LIMIT + 3}`);
  });

  it('D9: an import that replaces a song keeps a version of it first', async () => {
    const o = await withSong();
    o.clock.now += 1;

    await o.run('importSongs', {
      songs: [{ id: 'NEW', name: 'Ett', author: null, publisher: null, ccli: null, parts: [{ id: 'Q1', labelText: null, content: 'Från filen' }], arrangements: [], replaces: 'S' }],
    });

    expect(parseSongSnapshot(o.versions().at(-1)!.data).parts.map((p) => p.content)).toEqual(['Första', 'Andra']);
  });

  it('deletes the versions with the song when it is purged', async () => {
    const o = await withSong();
    o.clock.now += 31 * MIN;
    await o.run('updateSongPart', { id: 'P1', content: 'Ändrad' });
    await o.run('trashSong', { id: 'S', at: o.clock.now });

    await o.run('purgeSong', { id: 'S' });

    expect(o.versions()).toEqual([]);
  });
});

describe('restoring a version', () => {
  /** The song changed after a version of it was kept: a part's text, a part removed, one added, the arrangement and the name. */
  async function changed() {
    const o = await withSong();
    o.clock.now += 31 * MIN;
    await o.run('updateSong', { id: 'S', name: 'Två', author: 'B' });
    const version = o.versions().at(-1)!.id;
    await o.run('updateSongPart', { id: 'P1', content: 'Ny text' });
    await o.run('removeSongPart', { id: 'P2' });
    await o.run('addSongPart', { id: 'P3', songId: 'S', labelText: 'Bridge', content: 'Tredje' });
    await o.run('createArrangement', { id: 'A2', songId: 'S', partIds: ['P3'] });
    return { ...o, version };
  }

  it('D9: gives the song back its fields, its parts with their ids, and its arrangements', async () => {
    const o = await changed();

    await o.run('restoreSongVersion', { songId: 'S', versionId: o.version });

    expect(o.song()).toMatchObject({ name: 'Ett', author: 'A' });
    expect(o.parts().map((p) => [p.id, p.content])).toEqual([
      ['P1', 'Första'],
      ['P2', 'Andra'],
    ]);
    expect(o.store.query('SELECT id, part_ids FROM song_arrangements WHERE song_id = ?', ['S'])).toEqual([{ id: 'A1', part_ids: '["P1","P2","P1"]' }]);
  });

  it('SONG-R22: keeps the song as it is before restoring, even within 30 minutes', async () => {
    const o = await changed();

    await o.run('restoreSongVersion', { songId: 'S', versionId: o.version });

    expect(parseSongSnapshot(o.versions().at(-1)!.data).parts.map((p) => p.content)).toEqual(['Ny text', 'Tredje']);
  });

  it("gives a part its label again, by its text if the label was deleted", async () => {
    const o = await changed();
    await o.run('deleteLabel', { id: 'label:chorus' });

    await o.run('restoreSongVersion', { songId: 'S', versionId: o.version });

    const chorus = o.store.query(`SELECT id FROM labels WHERE text = 'Chorus'`)[0] as { id: string };
    expect(o.parts().find((p) => p.id === 'P2')?.label_id).toBe(chorus.id);
  });

  it('runs the same on a device, without keeping a version there', async () => {
    const o = await changed();
    const count = o.versions().length;

    await o.run('restoreSongVersion', { songId: 'S', versionId: o.version }, 'alice', true);

    expect(o.parts().map((p) => p.content)).toEqual(['Första', 'Andra']);
    expect(o.versions().length).toBe(count);
  });

  it("refuses a version that is not the song's", async () => {
    const o = await changed();
    await o.run('createSong', { id: 'OTHER', name: 'Annan' });

    await expect(o.run('restoreSongVersion', { songId: 'OTHER', versionId: o.version })).rejects.toMatchObject({ code: 'not-found' });
  });
});

describe("a song's translations in its history (SONG-R63)", () => {
  /** The song with P1 and P2 in Ukrainian, P2's made from another text than it has, 31 minutes ago. */
  async function translated() {
    const o = await withSong();
    await o.run('setPartTranslation', { partId: 'P1', lang: 'uk', content: 'Перший', sourceText: 'Första' });
    await o.run('setPartTranslation', { partId: 'P2', lang: 'uk', content: 'Другий', sourceText: 'Andra, förut' });
    o.clock.now += 31 * MIN;
    const translations = () => o.store.query('SELECT id, content, source_text FROM song_part_translations ORDER BY id').map((r) => Object.values(r));
    return { ...o, translations };
  }
  const both = [
    ['P1:uk', 'Перший', 'Första'],
    ['P2:uk', 'Другий', 'Andra, förut'],
  ];

  it("are in each version, their original left out where it is the part's text", async () => {
    const o = await translated();

    await o.run('updateSongPart', { id: 'P1', content: 'Ändrad' });

    expect(parseSongSnapshot(o.versions().at(-1)!.data).translations).toEqual([
      { partId: 'P1', lang: 'uk', content: 'Перший', sourceText: null },
      { partId: 'P2', lang: 'uk', content: 'Другий', sourceText: 'Andra, förut' },
    ]);
  });

  it.each([
    ['a removed part', 'removeSongPart', { id: 'P2' }],
    ['a translation typed over', 'setPartTranslation', { partId: 'P1', lang: 'uk', content: 'Інший', sourceText: 'Första' }],
    ['a translation confirmed', 'confirmPartTranslation', { partId: 'P2', lang: 'uk', content: 'Другий', sourceText: 'Andra' }],
    ['one language more', 'setPartTranslation', { partId: 'P1', lang: 'en', content: 'First', sourceText: 'Första' }],
    ['an import over the song', 'importSongs', { songs: [{ id: 'N', name: 'Ett', author: null, publisher: null, ccli: null, parts: [{ id: 'N1', labelText: null, content: 'Ny' }], arrangements: [], replaces: 'S' }] }],
  ] as const)('are as they were again once the version before %s is restored', async (_what, name, args) => {
    const o = await translated();
    await o.run(name, args);

    await o.run('restoreSongVersion', { songId: 'S', versionId: o.versions().at(-1)!.id });

    expect(o.translations()).toEqual(both);
  });

  it('stay on the parts that stay when a version from before there were any is restored', async () => {
    const o = await translated();
    const old = { name: 'Ett', author: 'A', publisher: null, year: null, ccli: null, parts: [{ id: 'P1', labelId: null, labelText: null, labelColor: null, content: 'Gammal text' }], arrangements: [] };
    o.store.query('INSERT INTO song_versions (id, song_id, user_id, created_at, name, data) VALUES (?, ?, ?, ?, ?, ?)', ['OLD', 'S', 'alice', 1, 'Ett', JSON.stringify(old)]);

    await o.run('restoreSongVersion', { songId: 'S', versionId: 'OLD' });

    expect([o.translations(), o.parts().map((p) => p.content)]).toEqual([[both[0]], ['Gammal text']]);
  });

  it('are kept in a version before a whole text is pasted over them, even within 30 minutes', async () => {
    const o = await translated();
    await o.run('updateSong', { id: 'S', author: 'B' });
    o.clock.now += MIN;
    await o.run('setPartTranslation', { partId: 'P1', lang: 'uk', content: 'Щойно написано', sourceText: 'Första' });
    o.clock.now += MIN;

    await o.run('pasteTranslation', { songId: 'S', lang: 'uk', parts: [{ partId: 'P1', content: 'Вставлено', sourceText: 'Första' }] });

    expect(parseSongSnapshot(o.versions().at(-1)!.data).translations?.map((t) => t.content)).toEqual(['Щойно написано', 'Другий']);
  });

  describe('within half an hour of the newest version (SONG-R67)', () => {
    /** The same, Alice's change of P1's translation right after a version. */
    async function justWritten() {
      const o = await translated();
      await o.run('updateSong', { id: 'S', author: 'B' });
      o.clock.now += MIN;
      await o.run('setPartTranslation', { partId: 'P1', lang: 'uk', content: 'Від Аліси', sourceText: 'Första', replaces: 'Перший' });
      o.clock.now += MIN;
      const count = o.versions().length;
      const newest = () => parseSongSnapshot(o.versions().at(-1)!.data).translations?.map((t) => t.content);
      const kept = () => o.versions().length - count;
      return { ...o, newest, kept };
    }
    const bobs = { partId: 'P1', lang: 'uk', content: 'Від Боба', sourceText: 'Första' };

    it('are kept before one that its writer never saw is written over', async () => {
      const o = await justWritten();

      await o.run('setPartTranslation', { ...bobs, replaces: 'Перший' }, 'bob');

      expect(o.newest()).toEqual(['Від Аліси', 'Другий']);
    });

    it('are kept before one that its writer never saw is removed', async () => {
      const o = await justWritten();

      await o.run('setPartTranslation', { ...bobs, content: '', replaces: 'Перший' }, 'bob');

      expect(o.newest()).toEqual(['Від Аліси', 'Другий']);
    });

    it.each([
      ['its writer saw the one there is', { ...bobs, replaces: 'Від Аліси' }],
      ['the text is the one there is', { ...bobs, content: 'Від Аліси', replaces: 'Перший' }],
      ['the part had none in that language', { ...bobs, lang: 'am', replaces: '' }],
      ['an older app says nothing of what its writer saw', bobs],
    ])('are in no version more when %s', async (_what, args) => {
      const o = await justWritten();

      await o.run('setPartTranslation', args, 'bob');

      expect(o.kept()).toBe(0);
    });

    it('are kept before their part is removed', async () => {
      const o = await justWritten();

      await o.run('removeSongPart', { id: 'P1' });

      expect(o.newest()).toEqual(['Від Аліси', 'Другий']);
    });

    it('are in no version more when a part without any is removed', async () => {
      const o = await justWritten();
      await o.run('addSongPart', { id: 'P3', songId: 'S', labelText: null, content: 'Ny' });

      await o.run('removeSongPart', { id: 'P3' });

      expect(o.kept()).toBe(0);
    });
  });

  it('are kept once per half hour however many translate the song, so what was before them stays in the history', async () => {
    const o = await translated();
    await o.run('updateSong', { id: 'S', author: 'B' });
    const before = o.versions().map((v) => v.id);

    for (let i = 0; i < SONG_VERSION_LIMIT; i++) {
      o.clock.now += 5000;
      const [user, lang] = i % 2 ? ['alice', 'uk'] : ['bob', 'am'];
      await o.run('setPartTranslation', { partId: 'P1', lang, content: `Text ${i}`, sourceText: 'Första' }, user);
      await o.run('confirmPartTranslation', { partId: 'P1', lang, content: `Text ${i}`, sourceText: 'Första' }, user);
    }

    expect(o.versions().map((v) => v.id)).toEqual(before);
  });

  it('are kept before a translation changed half an hour after the newest version, whoever changes it', async () => {
    const o = await translated();
    const count = o.versions().length;

    await o.run('setPartTranslation', { partId: 'P1', lang: 'uk', content: 'Інший', sourceText: 'Första' }, 'bob');

    expect(o.versions().length).toBe(count + 1);
  });

  it("are kept before someone else's change of the song itself, even within half an hour", async () => {
    const o = await translated();
    await o.run('setPartTranslation', { partId: 'P1', lang: 'uk', content: 'Інший', sourceText: 'Första' });
    o.clock.now += MIN;

    await o.run('updateSongPart', { id: 'P2', content: 'Bobs text' }, 'bob');

    expect(parseSongSnapshot(o.versions().at(-1)!.data).translations?.[0]).toMatchObject({ content: 'Інший' });
  });

  it("leave out one of an imported version that no mutator would write", async () => {
    const o = await translated();
    const version = { name: 'Ett', author: 'A', publisher: null, year: null, ccli: null, parts: [{ id: 'P1', labelId: null, labelText: null, labelColor: null, content: 'Första' }], arrangements: [] };
    const t = (partId: string, lang: string, content: string) => ({ partId, lang, content, sourceText: null });
    const data = JSON.stringify({ ...version, translations: [t('P1', 'xx', 'a'), t('GONE', 'uk', 'b'), t('P1', 'am', ' '), t('P1', 'uk', 'Добре')] });
    o.store.query('INSERT INTO song_versions (id, song_id, user_id, created_at, name, data) VALUES (?, ?, ?, ?, ?, ?)', ['ODD', 'S', 'alice', 1, 'Ett', data]);

    await o.run('restoreSongVersion', { songId: 'S', versionId: 'ODD' });

    expect(o.translations()).toEqual([['P1:uk', 'Добре', 'Första']]);
  });
});

describe("a renamed song's items (PRES-R36)", () => {
  /** The song "Ett" in presentation P (item I) and template T (item J). */
  async function inPresentationAndTemplate() {
    const o = await withSong();
    await o.run('createPresentation', { id: 'P', name: 'Söndag' });
    await o.run('addSongToPresentation', { itemId: 'I', presentationId: 'P', songId: 'S' });
    await o.run('createTemplate', { id: 'T', name: 'Gudstjänst' });
    await o.run('addSongToPresentation', { itemId: 'J', presentationId: 'T', songId: 'S' });
    const titles = () => o.store.query('SELECT id, title FROM presentation_items ORDER BY id').map((r) => [r.id, r.title]);
    return { ...o, titles };
  }

  it('take the new name in presentations and templates', async () => {
    const o = await inPresentationAndTemplate();

    await o.run('updateSong', { id: 'S', name: 'Två' });

    expect(o.titles()).toEqual([
      ['I', 'Två'],
      ['J', 'Två'],
    ]);
  });

  it('take the new name over a title of their own', async () => {
    const o = await inPresentationAndTemplate();
    await o.run('renameItem', { itemId: 'I', title: 'Inledning' });

    await o.run('updateSong', { id: 'S', name: 'Två' });

    expect(o.titles()).toEqual([
      ['I', 'Två'],
      ['J', 'Två'],
    ]);
  });

  it('keep their titles when only the author changes', async () => {
    const o = await inPresentationAndTemplate();
    await o.run('renameItem', { itemId: 'I', title: 'Inledning' });

    await o.run('updateSong', { id: 'S', author: 'B' });

    expect(o.titles()).toEqual([
      ['I', 'Inledning'],
      ['J', 'Ett'],
    ]);
  });

  it('take the name a restored version gives the song', async () => {
    const o = await inPresentationAndTemplate();
    o.clock.now += 31 * MIN;
    await o.run('updateSong', { id: 'S', name: 'Två' });
    o.clock.now += 31 * MIN;
    await o.run('updateSong', { id: 'S', name: 'Tre' });
    const named2 = o.versions().at(-1)!.id;

    await o.run('restoreSongVersion', { songId: 'S', versionId: named2 });

    expect(o.titles()).toEqual([
      ['I', 'Två'],
      ['J', 'Två'],
    ]);
  });
});

describe('a song with as much translated as it may have (SONG-R66)', () => {
  const long = 'አ'.repeat(5000);

  it('has a version the database and an import take, though it is as long as a song may be and its originals are changed', async () => {
    const o = org();
    const ids = Array.from({ length: LIMITS.partsPerSong }, () => crypto.randomUUID());
    await o.run('createSong', { id: 'S', name: 'Ett' });
    for (const id of ids) await o.run('addSongPart', { id, songId: 'S', labelText: null, content: long });
    for (let i = 0; i < LIMITS.arrangementsPerSong; i++) await o.run('createArrangement', { id: `A${i}`, songId: 'S', name: null, partIds: Array.from({ length: 500 }, (_, n) => ids[n % ids.length]) });
    const full = async () => {
      for (const partId of ids) await o.run('setPartTranslation', { partId, lang: 'uk', content: long, sourceText: long }); // one language is over 1 MB
    };
    await expect(full()).rejects.toMatchObject({ code: 'limit' });
    for (const id of ids) await o.run('updateSongPart', { id, content: long.replace('አ', 'ኣ') });
    o.clock.now += 31 * MIN;

    await o.run('updateSong', { id: 'S', author: 'B' });

    const { data } = o.versions().at(-1)!;
    expect(parseSongSnapshot(data).translations!.every((t) => t.sourceText === long)).toBe(true);
    expect(Buffer.byteLength(data)).toBeLessThanOrEqual(LEGACY_LIMITS.value);
  });

  it('is changed as before with more than that from an import, its versions saying nothing of the translations', async () => {
    const o = await withSong();
    for (const { code } of LANGUAGES) o.store.query('INSERT INTO song_part_translations (id, song_id, part_id, lang, content, source_text) VALUES (?, ?, ?, ?, ?, ?)', [`P1:${code}`, 'S', 'P1', code, long, long]);
    o.clock.now += 31 * MIN;

    await o.run('updateSong', { id: 'S', author: 'B' });
    await o.run('restoreSongVersion', { songId: 'S', versionId: o.versions().at(-1)!.id });

    expect(parseSongSnapshot(o.versions().at(-1)!.data).translations).toBeUndefined();
    expect(o.store.query('SELECT count(*) AS n FROM song_part_translations')).toEqual([{ n: LANGUAGES.length }]);
  });
});

describe("a version from a zip that names another song's part", () => {
  /** T's part Q1, in Ukrainian, brought into S by a version restored. */
  async function moved() {
    const o = await withSong();
    await o.run('createSong', { id: 'T', name: 'Två' });
    await o.run('addSongPart', { id: 'Q1', songId: 'T', labelText: null, content: 'Tredje' });
    await o.run('setPartTranslation', { partId: 'Q1', lang: 'uk', content: 'Третій', sourceText: 'Tredje' });
    const version = { name: 'Ett', author: 'A', publisher: null, year: null, ccli: null, parts: [{ id: 'Q1', labelId: null, labelText: null, labelColor: null, content: 'Tredje' }], arrangements: [] };
    o.store.query('INSERT INTO song_versions (id, song_id, user_id, created_at, name, data) VALUES (?, ?, ?, ?, ?, ?)', ['ZIP', 'S', 'alice', 1, 'Ett', JSON.stringify(version)]);
    const before = o.versions().at(-1)!.id;
    await o.run('restoreSongVersion', { songId: 'S', versionId: 'ZIP' });
    return { ...o, before };
  }
  const songs = (o: Awaited<ReturnType<typeof moved>>) => o.store.query('SELECT id FROM songs ORDER BY id').map((r) => r.id);

  it('brings its translations along, so they are in that song and its history', async () => {
    const o = await moved();
    o.clock.now += 31 * MIN;

    await o.run('updateSong', { id: 'S', author: 'B' });

    expect(parseSongSnapshot(o.versions().at(-1)!.data).translations).toEqual([{ partId: 'Q1', lang: 'uk', content: 'Третій', sourceText: null }]);
  });

  it.each([
    ['S', ['T']],
    ['T', ['S']],
  ])('leaves %s to be deleted for good', async (id, left) => {
    const o = await moved();
    await o.run('trashSong', { id, at: 1 });

    await o.run('emptyTrash', {});

    expect(songs(o)).toEqual(left);
  });

  it.each([
    ['an import over the song', 'importSongs', { songs: [{ id: 'N', name: 'Ett', author: null, publisher: null, ccli: null, parts: [{ id: 'N1', labelText: null, content: 'Ny' }], arrangements: [], replaces: 'S' }] }, ['N1']],
    ['another version restored', 'restoreSongVersion', undefined, ['P1']],
  ] as const)('leaves the part to be taken out by %s', async (_what, name, args, parts) => {
    const o = await moved();

    await o.run(name, args ?? { songId: 'S', versionId: o.before });

    expect(o.parts().map((p) => p.id)).toEqual(parts);
  });
});
