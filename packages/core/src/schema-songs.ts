import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

// The songs' synced tables (spec 02) and their labels, beside the others in schema.ts, which lists them as synced.

/** A part label (spec 02 "Part label"). The id comes from the text, so two devices converge (SYNC-A12). */
export const labels = sqliteTable('labels', {
  id: text('id').primaryKey(),
  text: text('text').notNull(),
  color: text('color').notNull(),
  sort: integer('sort').notNull(),
});

export const songs = sqliteTable('songs', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  author: text('author'),
  publisher: text('publisher'),
  year: integer('year'),
  ccli: text('ccli'),
  /** Set while the song is in the trash. */
  deletedAt: integer('deleted_at'),
  /**
   * 1 while the song is a draft: made in the add dialog and not yet created there with Skapa (Lars, 2026-11-25). Kept as
   * it is typed, so nothing is lost, but in no list, search or count until then; null for a song.
   */
  draft: integer('draft'),
});

/** One part is one slide (spec 02). `sort` is 0-based and contiguous per song. */
export const songParts = sqliteTable('song_parts', {
  id: text('id').primaryKey(),
  songId: text('song_id')
    .notNull()
    .references(() => songs.id),
  sort: integer('sort').notNull(),
  labelId: text('label_id').references(() => labels.id),
  content: text('content').notNull(),
});

/**
 * A part's text in another language (spec 02 "Translation"), its id `{part_id}:{lang}` (`translationId`), so two devices
 * that write the same one meet in one row. `sourceText` is the part's text it was made from: where the part's text is
 * another now, the translation is to be looked over (`translationState`). Never blank: a blank one is no row.
 */
export const songPartTranslations = sqliteTable('song_part_translations', {
  id: text('id').primaryKey(),
  songId: text('song_id')
    .notNull()
    .references(() => songs.id),
  partId: text('part_id')
    .notNull()
    .references(() => songParts.id),
  /** One of LANGUAGES' codes (translations.ts). */
  lang: text('lang').notNull(),
  content: text('content').notNull(),
  sourceText: text('source_text').notNull(),
});

/**
 * A named order of a song's parts (spec 02 "Arrangement"). `partIds` is a JSON
 * array of part ids; a part may appear several times. `sort` orders a song's
 * arrangements, so "the first arrangement" (the default) is the same on every
 * device (02 Q8).
 */
export const songArrangements = sqliteTable('song_arrangements', {
  id: text('id').primaryKey(),
  songId: text('song_id')
    .notNull()
    .references(() => songs.id),
  name: text('name'),
  partIds: text('part_ids').notNull(),
  sort: integer('sort').notNull(),
});

/**
 * Sheet music, recordings and links on a song, for the band (spec 02 "Song material", Lars 2026-11-01): a file
 * (`kind` 'file', a PDF or an audio file, its blob named by `hash`, fetched when it is opened) or a web address
 * (`kind` 'link', Spotify, YouTube or any).
 * `sort` orders a song's material. Not part of the song's versions: a change here keeps none.
 */
export const songMaterials = sqliteTable('song_materials', {
  id: text('id').primaryKey(),
  songId: text('song_id')
    .notNull()
    .references(() => songs.id),
  kind: text('kind').notNull(),
  title: text('title').notNull(),
  url: text('url'),
  hash: text('hash'),
  contentType: text('content_type'),
  size: integer('size'),
  sort: integer('sort').notNull(),
  createdAt: integer('created_at').notNull(),
});

/**
 * A song as it was before a change (spec 02 "Song version", SONG-R20–R23, D9): the whole song, its
 * fields, parts and arrangements, as JSON (`SongSnapshot`). Only the server writes these, when it runs
 * a change to the song; clients read them and restore one. `userId` is whose change it was made before.
 */
export const songVersions = sqliteTable('song_versions', {
  id: text('id').primaryKey(),
  songId: text('song_id')
    .notNull()
    .references(() => songs.id),
  userId: text('user_id').notNull(),
  createdAt: integer('created_at').notNull(),
  name: text('name').notNull(),
  data: text('data').notNull(),
});
