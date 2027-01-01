// MCP's tools for the song library (docs/mcp.md "Songs"; Lars, 2026-12-08): an assistant finds and reads songs, makes
// one from text it was given (split into labelled parts by the assistant, not here), and changes what the song's page
// changes: its details, its parts, its arrangements, the trash and its history. Every change is the mutator the page
// runs, so the song keeps a version first (SONG-R20) and restore_song_version undoes what an assistant did.
import { z } from 'zod';
import { FIELD_RULES, LIMITS, MutationError, parseSongSnapshot } from './mutation.ts';
import type { MutatorName } from './mutator-args.ts';
import { prepareSong, rankSongs } from './search.ts';
import { id, LOCALE, pick, tool, type McpToolContext, type Row, type Tool } from './mcp-tool.ts';
import { labelsView } from './views/lists.ts';
import { libraryLyrics, songHistoryView, songPageView, songsView } from './views/lists-songs.ts';
import type { RunSql } from './views/sql.ts';

const limit = (dflt: number, max: number) => z.number().int().min(1).max(max).default(dflt).describe(`At most this many (${dflt} if left out).`);
const nullable = <T extends z.ZodType>(t: T, what: string) => t.nullable().optional().describe(`${what}; left out keeps it, null clears it.`);
// A song's fields within the limits the app keeps (FIELD_RULES, LIMITS); the mutators check them again.
const songName = z.string().trim().min(1).max(FIELD_RULES.name.max);
const author = z.string().trim().max(FIELD_RULES.author.max);
const publisher = z.string().trim().max(FIELD_RULES.publisher.max);
const year = z.number().int().min(0).max(9999);
const ccli = z.string().trim().max(FIELD_RULES.ccli.max);
const label = z
  .string()
  .trim()
  .max(FIELD_RULES.label.max)
  .nullable()
  .describe('The part\'s label, such as "Vers 1" or "Refräng", best one of list_song_labels (another text makes a new label); null for none.');
const partText = z.string().max(FIELD_RULES.partContent.max).describe("The part's text, its lines as they are sung.");
const arrangementName = z.string().trim().max(FIELD_RULES.arrangementName.max);
const partIds = z.array(id).max(500).describe("The song's part ids (get_song) in the order sung, a part as often as it is sung.");

const songRow = (r: Row) => pick(r, ['id', 'name', 'author', 'ccli']);

/** The songs, by name; with a query, the ones that match, best first, as the songs page's search ranks them (SONG-R30). */
async function songs(sql: RunSql, query: string | undefined, max: number) {
  const all = (await songsView(LOCALE, sql)) as Row[];
  if (!query?.trim()) return all.slice(0, max).map(songRow);
  const lyrics = await libraryLyrics(sql);
  const prepared = new Map(
    all.map((s) => {
      const parts = lyrics.get(String(s.id)) ?? [];
      return [s, prepareSong({ name: String(s.name), author: String(s.author ?? ''), firstPart: parts[0] ?? '', lyrics: parts.join('\n') })];
    }),
  );
  return rankSongs(all, (s) => prepared.get(s)!, query).slice(0, max).map(songRow);
}

/** A song's text part by part with each part's label, and its arrangements as orders of those parts. */
async function song(sql: RunSql, songId: string) {
  const page = (await songPageView({ id: songId }, sql)) as { song: Row | null; parts: Row[]; arrangements: Row[]; labels: Row[] };
  // A trashed song, or a draft not yet made with Skapa, is in no list, so not here either; nor is it changed here.
  if (!page.song || page.song.deletedAt !== null || page.song.draft !== null) throw new MutationError('not-found', 'no such song');
  const labels = new Map(page.labels.map((l) => [l.id, l.text]));
  const parts = page.parts.map((p) => ({ id: p.id, label: labels.get(p.labelId) ?? null, text: p.content }));
  const arrangements = page.arrangements.map((a) => ({ id: a.id, name: a.name, partIds: JSON.parse(String(a.partIds)) as string[] }));
  return { ...songRow(page.song), publisher: page.song.publisher ?? null, year: page.song.year ?? null, parts, arrangements };
}

/** The song a part or an arrangement is of, refused when it is not one of a song `song` reads. */
async function songOf(sql: RunSql, table: 'song_parts' | 'song_arrangements', rowId: string, what: string): Promise<string> {
  const [r] = await sql(`SELECT song_id FROM ${table} WHERE id = ?`, [rowId]);
  if (!r) throw new MutationError('not-found', `no such ${what}`);
  const songId = String(r[0]);
  await song(sql, songId);
  return songId;
}

/** Runs `mutator` on a song `song` reads, and answers with the song after it. */
async function change(cx: McpToolContext, songId: string, mutator: MutatorName, args: object) {
  await song(cx.sql, songId);
  await cx.mutate(mutator, args);
  return { song: await song(cx.sql, songId) };
}

export const SONG_TOOLS: Record<string, Tool<z.ZodType>> = {
  search_songs: tool({
    kind: 'read',
    description: "Searches the organisation's song library by name, author and lyrics, best match first.",
    args: z.object({ query: z.string().min(1).max(200), limit: limit(20, 100) }),
    run: (a, cx) => songs(cx.sql, a.query, a.limit),
  }),
  list_songs: tool({
    kind: 'read',
    description: "Lists the organisation's songs by name.",
    args: z.object({ limit: limit(200, 5000) }),
    run: (a, cx) => songs(cx.sql, undefined, a.limit),
  }),
  get_song: tool({
    kind: 'read',
    description: "A song's details, its text part by part (each with its id and label, such as Vers 1 or Refräng), and its arrangements as orders of part ids.",
    args: z.object({ songId: id }),
    run: (a, cx) => song(cx.sql, a.songId),
  }),
  list_song_labels: tool({
    kind: 'read',
    description: "The labels a song's parts are given (Vers 1, Refräng, Brygga ...), in the organisation's order.",
    args: z.object({}),
    run: async (_a, cx) => ((await labelsView({}, cx.sql)) as Row[]).map((l) => String(l.text)),
  }),
  create_song: tool({
    kind: 'change',
    description:
      'Adds a song to the library, with its text split into parts as it is sung: a verse, the chorus once, a bridge, each with its label. ' +
      'Search first (search_songs): a song of the same name is added beside it, not replaced. Arrangements name parts by their place in `parts`, from 0. ' +
      'Returns its id and the song.',
    args: z.object({
      name: songName,
      author: author.optional(),
      publisher: publisher.optional(),
      year: year.optional(),
      ccli: ccli.optional().describe('Its CCLI song number.'),
      parts: z.array(z.object({ label, text: partText })).min(1).max(LIMITS.partsPerSong),
      arrangements: z
        .array(z.object({ name: arrangementName.optional(), parts: z.array(z.number().int().min(0)).max(500).describe('Places in `parts`, from 0, in the order sung.') }))
        .max(LIMITS.arrangementsPerSong)
        .optional(),
    }),
    run: async (a, cx) => {
      const songId = cx.newId();
      const parts = a.parts.map((p) => ({ id: cx.newId(), labelText: p.label || null, content: p.text }));
      const outside = (a.arrangements ?? []).flatMap((x) => x.parts).filter((i) => i >= parts.length);
      if (outside.length) throw new MutationError('invalid-args', `an arrangement names a part past the last (${parts.length - 1}): ${outside.join(', ')}`);
      const arrangements = (a.arrangements ?? []).map((x) => ({ id: cx.newId(), name: x.name || null, partIds: x.parts.map((i) => parts[i]!.id) }));
      // One mutation, all or nothing: the import's, which adds a song beside one of the same name.
      const fields = { author: a.author || null, publisher: a.publisher || null, ccli: a.ccli || null };
      await cx.mutate('importSongs', { songs: [{ id: songId, name: a.name, ...fields, parts, arrangements, replaces: null }] });
      if (a.year !== undefined) await cx.mutate('updateSong', { id: songId, year: a.year });
      return { songId, song: await song(cx.sql, songId) };
    },
  }),
  update_song: tool({
    kind: 'change',
    description: "Changes a song's name, author, publisher, year or CCLI number. Answers with the song after it.",
    args: z.object({
      songId: id,
      name: songName.optional().describe('Left out keeps it.'),
      author: nullable(author, 'Its author'),
      publisher: nullable(publisher, 'Its publisher'),
      year: nullable(year, 'Its year'),
      ccli: nullable(ccli, 'Its CCLI song number'),
    }),
    run: ({ songId, ...fields }, cx) => change(cx, songId, 'updateSong', { id: songId, ...fields }),
  }),
  add_song_part: tool({
    kind: 'change',
    description: 'Adds a part to a song, after another part or last. Its arrangements do not take it: update_arrangement does. Answers with the song after it.',
    args: z.object({ songId: id, label, text: partText, afterPartId: id.optional().describe('Add it right after this part (get_song); last if left out.') }),
    run: (a, outer) =>
      outer.atomic(async (cx) => {
        const s = await song(cx.sql, a.songId);
        const at = a.afterPartId ? s.parts.findIndex((p) => p.id === a.afterPartId) : -1;
        if (a.afterPartId && at === -1) throw new MutationError('not-found', 'no such part in this song');
        const partId = cx.newId();
        await cx.mutate('addSongPart', { id: partId, songId: a.songId, labelText: a.label || null, content: a.text });
        if (a.afterPartId) await cx.mutate('moveSongPart', { id: partId, toIndex: at + 1 });
        return { partId, song: await song(cx.sql, a.songId) };
      }),
  }),
  update_song_part: tool({
    kind: 'change',
    description: "Changes a part's label, its text, or both; left out keeps it. Answers with the song after it.",
    args: z.object({ partId: id, label: label.optional(), text: partText.optional() }),
    run: async (a, cx) => {
      const songId = await songOf(cx.sql, 'song_parts', a.partId, 'part');
      return change(cx, songId, 'updateSongPart', { id: a.partId, labelText: a.label === undefined ? undefined : a.label || null, content: a.text });
    },
  }),
  move_song_part: tool({
    kind: 'change',
    description: "Moves a part to a place among the song's parts, from 0. Its arrangements keep their own order. Answers with the song after it.",
    args: z.object({ partId: id, toIndex: z.number().int().min(0).max(LIMITS.partsPerSong) }),
    run: async (a, cx) => change(cx, await songOf(cx.sql, 'song_parts', a.partId, 'part'), 'moveSongPart', { id: a.partId, toIndex: a.toIndex }),
  }),
  // Not `remove`: the song's history brings it back (docs/mcp.md, destructiveHint is for what cannot come back).
  remove_song_part: tool({
    kind: 'change',
    description: "Removes a part from a song and from every arrangement of it; restore_song_version brings it back. Ask the user first. Answers with the song after it.",
    args: z.object({ partId: id }),
    run: async (a, cx) => change(cx, await songOf(cx.sql, 'song_parts', a.partId, 'part'), 'removeSongPart', { id: a.partId }),
  }),
  create_arrangement: tool({
    kind: 'change',
    description: `Adds an arrangement to a song: an order its parts are sung in, with a name (such as "Kort"), at most ${LIMITS.arrangementsPerSong} a song. Returns its id and the song.`,
    args: z.object({ songId: id, name: arrangementName.optional(), partIds }),
    run: async (a, cx) => {
      const arrangementId = cx.newId();
      const after = await change(cx, a.songId, 'createArrangement', { id: arrangementId, songId: a.songId, name: a.name || null, partIds: a.partIds });
      return { arrangementId, ...after };
    },
  }),
  update_arrangement: tool({
    kind: 'change',
    description: "Changes an arrangement's name, its order of parts written whole, or both; left out keeps it. Answers with the song after it.",
    args: z.object({ arrangementId: id, name: nullable(arrangementName, 'Its name'), partIds: partIds.optional() }),
    run: async (a, cx) => {
      const songId = await songOf(cx.sql, 'song_arrangements', a.arrangementId, 'arrangement');
      return change(cx, songId, 'updateArrangement', { id: a.arrangementId, name: a.name === undefined ? undefined : a.name || null, partIds: a.partIds });
    },
  }),
  remove_arrangement: tool({
    kind: 'change',
    description: "Removes an arrangement; a presentation's item that chose it shows the song's parts as written. restore_song_version brings it back. Ask the user first.",
    args: z.object({ arrangementId: id }),
    run: async (a, cx) => change(cx, await songOf(cx.sql, 'song_arrangements', a.arrangementId, 'arrangement'), 'removeArrangement', { id: a.arrangementId }),
  }),
  trash_song: tool({
    kind: 'change',
    description: 'Moves a song to the trash (Papperskorgen), where it can be restored in the app; presentations that show it keep it. Ask the user first.',
    args: z.object({ songId: id }),
    run: async (a, cx) => {
      await song(cx.sql, a.songId);
      await cx.mutate('trashSong', { id: a.songId, at: cx.now() });
      return { trashed: a.songId };
    },
  }),
  list_song_versions: tool({
    kind: 'read',
    description:
      'A song as it was before its changes, newest first: each version with its time and the song then. One person\'s changes within 30 minutes are one version.',
    args: z.object({ songId: id, limit: limit(5, 50) }),
    run: async (a, cx) => {
      await song(cx.sql, a.songId);
      const { versions } = (await songHistoryView({ id: a.songId }, cx.sql)) as { versions: Row[] };
      return versions.slice(0, a.limit).map((v) => {
        const s = parseSongSnapshot(String(v.data));
        return {
          versionId: v.id,
          at: new Date(Number(v.createdAt)).toISOString(),
          ...pick(s, ['name', 'author', 'publisher', 'year', 'ccli']),
          parts: s.parts.map((p) => ({ id: p.id, label: p.labelText, text: p.content })),
          arrangements: s.arrangements,
        };
      });
    },
  }),
  restore_song_version: tool({
    kind: 'change',
    description: 'Gives a song back what it had in a version (list_song_versions): its details, parts and arrangements, and its translations as they were then (a version from before a part was translated takes that translation away; one that says nothing of translations leaves those of the parts that stay). The song as it is now is kept as a version first. Answers with the song after it.',
    args: z.object({ songId: id, versionId: z.string().min(1).max(200) }),
    run: (a, cx) => change(cx, a.songId, 'restoreSongVersion', { songId: a.songId, versionId: a.versionId }),
  }),
};
