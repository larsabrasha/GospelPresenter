import { MutationError } from './mutation.ts';

// An organisation's database as SQL: its version, the hand-written DDL of the tables in `schema.ts`, and the
// migrations that bring an older database up to date.

/** Bumped whenever a synced table changes shape; part of the pull cookie's scope. */
export const SCHEMA_VERSION = 41;

/**
 * The first version `orgDdl` makes. The migrations from milestone 1 on were
 * dropped before the first release (2026-10-29): a database made before then
 * is not brought up to date. The numbering goes on from there rather than
 * starting again at 1, so such a database is never taken for a current one.
 */
export const SCHEMA_BASELINE = 11;

/**
 * The indexes of the reads that run most: a presentation's items, a song's
 * parts and arrangements (the editor, live, and the foreign key checks when a
 * song or presentation is deleted), and the items that show a song (D17).
 */
export const orgIndexes: string[] = [
  'CREATE INDEX IF NOT EXISTS presentation_items_by_presentation ON presentation_items (presentation_id, sort)',
  'CREATE INDEX IF NOT EXISTS presentation_items_by_source ON presentation_items (source_id)',
  'CREATE INDEX IF NOT EXISTS song_parts_by_song ON song_parts (song_id, sort)',
  'CREATE INDEX IF NOT EXISTS song_arrangements_by_song ON song_arrangements (song_id, sort)',
];

const songVersionsDdl = [
  `CREATE TABLE IF NOT EXISTS song_versions (id TEXT PRIMARY KEY NOT NULL, song_id TEXT NOT NULL REFERENCES songs(id),
     user_id TEXT NOT NULL, created_at INTEGER NOT NULL, name TEXT NOT NULL, data TEXT NOT NULL)`,
  'CREATE INDEX IF NOT EXISTS song_versions_by_song ON song_versions (song_id, created_at)',
];

/** The parts' texts in other languages (spec 02 "Translation", schema 39). */
const songPartTranslationsDdl = [
  `CREATE TABLE IF NOT EXISTS song_part_translations (id TEXT PRIMARY KEY NOT NULL, song_id TEXT NOT NULL REFERENCES songs(id),
     part_id TEXT NOT NULL REFERENCES song_parts(id), lang TEXT NOT NULL, content TEXT NOT NULL, source_text TEXT NOT NULL)`,
  'CREATE INDEX IF NOT EXISTS song_part_translations_by_song ON song_part_translations (song_id)',
  'CREATE INDEX IF NOT EXISTS song_part_translations_by_part ON song_part_translations (part_id)',
];

/** The texts of slideshows and overlays in other languages (docs/custom-slides.md "Translations", schema 41). */
const textTranslationsDdl = [
  `CREATE TABLE IF NOT EXISTS text_translations (id TEXT PRIMARY KEY NOT NULL, owner_kind TEXT NOT NULL, owner_id TEXT NOT NULL,
     element_id TEXT NOT NULL, lang TEXT NOT NULL, content TEXT NOT NULL, source_text TEXT NOT NULL)`,
  'CREATE INDEX IF NOT EXISTS text_translations_by_owner ON text_translations (owner_id)',
];

/** A slideshow's seconds for each page and when they were set (docs/custom-slides.md, schema 41); `customSlidesDdl` stays as schema 18 made it. */
const pageSecondsDdl = ['page_seconds', 'page_seconds_at'].map((c) => `ALTER TABLE custom_slides ADD COLUMN ${c} INTEGER`);

const songMaterialsDdl = [
  `CREATE TABLE IF NOT EXISTS song_materials (id TEXT PRIMARY KEY NOT NULL, song_id TEXT NOT NULL REFERENCES songs(id),
     kind TEXT NOT NULL, title TEXT NOT NULL, url TEXT, hash TEXT, content_type TEXT, size INTEGER, sort INTEGER NOT NULL,
     created_at INTEGER NOT NULL)`,
  'CREATE INDEX IF NOT EXISTS song_materials_by_song ON song_materials (song_id, sort)',
];

const ccliEntriesDdl = `CREATE TABLE IF NOT EXISTS ccli_entries (id TEXT PRIMARY KEY NOT NULL, song_id TEXT NOT NULL, song_name TEXT NOT NULL,
     ccli TEXT NOT NULL, presentation_id TEXT NOT NULL, presentation_name TEXT NOT NULL, date TEXT NOT NULL, reported_at INTEGER)`;

const customSlidesDdl = `CREATE TABLE IF NOT EXISTS custom_slides (id TEXT PRIMARY KEY NOT NULL, name TEXT NOT NULL, pages TEXT NOT NULL,
     created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, deleted_at INTEGER)`;

const slideDecksDdl = `CREATE TABLE IF NOT EXISTS slide_decks (id TEXT PRIMARY KEY NOT NULL, name TEXT NOT NULL, pages TEXT NOT NULL,
     created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, deleted_at INTEGER)`;

const videosDdl = `CREATE TABLE IF NOT EXISTS videos (id TEXT PRIMARY KEY NOT NULL, file_name TEXT NOT NULL, content_type TEXT NOT NULL,
     codec TEXT NOT NULL, hash TEXT NOT NULL, size INTEGER NOT NULL, duration INTEGER NOT NULL, width INTEGER NOT NULL, height INTEGER NOT NULL,
     still_hash TEXT NOT NULL, thumb_hash TEXT NOT NULL, created_at INTEGER NOT NULL, deleted_at INTEGER)`;

const themesDdl = `CREATE TABLE IF NOT EXISTS themes (id TEXT PRIMARY KEY NOT NULL, name TEXT NOT NULL, definition TEXT NOT NULL,
     sort INTEGER NOT NULL, updated_at INTEGER NOT NULL)`;

/** The calendar (docs/planning.md, schema 29): its events and templates, and their fields. */
const eventsDdl = [
  `CREATE TABLE IF NOT EXISTS events (id TEXT PRIMARY KEY NOT NULL, title TEXT NOT NULL, date TEXT, time TEXT, end_date TEXT,
     end_time TEXT, place TEXT, description TEXT, visibility TEXT NOT NULL, busy_word TEXT, presentation_id TEXT,
     is_template INTEGER NOT NULL DEFAULT 0, deleted_at INTEGER, updated_at INTEGER)`,
  `CREATE TABLE IF NOT EXISTS event_fields (id TEXT PRIMARY KEY NOT NULL, event_id TEXT NOT NULL REFERENCES events(id),
     name TEXT NOT NULL, sort INTEGER NOT NULL, entries TEXT NOT NULL)`,
  'CREATE INDEX IF NOT EXISTS events_by_date ON events (is_template, date)',
  'CREATE INDEX IF NOT EXISTS event_fields_by_event ON event_fields (event_id, sort)',
];

/** An event's note, for those in the church only (docs/planning.md, schema 32); `eventsDdl` stays as schema 29 made it. */
const eventNoteDdl = 'ALTER TABLE events ADD COLUMN note TEXT';

/** Who rents the room an event takes, and how to reach them (docs/planning.md, "Rentals", schema 33). */
const eventRenterDdl = ['ALTER TABLE events ADD COLUMN renter TEXT', 'ALTER TABLE events ADD COLUMN renter_contact TEXT'];
const eventWeekdayDdl = 'ALTER TABLE events ADD COLUMN weekday INTEGER';

/** The church's rooms and the events that take them (docs/planning.md, "Rooms", schema 31). */
const roomsDdl = [
  'CREATE TABLE IF NOT EXISTS rooms (id TEXT PRIMARY KEY NOT NULL, name TEXT NOT NULL, updated_at INTEGER)',
  `CREATE TABLE IF NOT EXISTS event_rooms (id TEXT PRIMARY KEY NOT NULL, event_id TEXT NOT NULL REFERENCES events(id),
     room_id TEXT NOT NULL REFERENCES rooms(id))`,
  'CREATE INDEX IF NOT EXISTS event_rooms_by_event ON event_rooms (event_id)',
  'CREATE INDEX IF NOT EXISTS event_rooms_by_room ON event_rooms (room_id)',
];

/** The calendar every church starts with, the same id on every device so the rows agree before they sync. */
const FIRST_CALENDAR_ID = 'calendar';

/**
 * The church's calendars and the one each event is in (docs/calendars.md, schema 35): one, Kalender, to
 * start with, every event and template in it. A new organisation is made with it too.
 */
const calendarsDdl = [
  `CREATE TABLE IF NOT EXISTS calendars (id TEXT PRIMARY KEY NOT NULL, name TEXT NOT NULL, color INTEGER NOT NULL, sort INTEGER NOT NULL,
     moved_to TEXT, updated_at INTEGER)`,
  'ALTER TABLE events ADD COLUMN calendar_id TEXT',
  `INSERT OR IGNORE INTO calendars (id, name, color, sort, moved_to, updated_at) VALUES ('${FIRST_CALENDAR_ID}', 'Kalender', 0, 0, NULL, NULL)`,
  `UPDATE events SET calendar_id = '${FIRST_CALENDAR_ID}' WHERE calendar_id IS NULL`,
];

/**
 * The calendars the church subscribes to and their events as the server last read them (docs/calendars.md,
 * "Subscriptions", schema 37).
 */
const subscriptionsDdl = [
  `CREATE TABLE IF NOT EXISTS calendar_subscriptions (id TEXT PRIMARY KEY NOT NULL, name TEXT NOT NULL, url TEXT NOT NULL,
     color INTEGER NOT NULL, fetched_at INTEGER, error TEXT, updated_at INTEGER)`,
  `CREATE TABLE IF NOT EXISTS subscribed_events (id TEXT PRIMARY KEY NOT NULL, subscription_id TEXT NOT NULL, title TEXT NOT NULL,
     date TEXT NOT NULL, time TEXT, end_date TEXT, end_time TEXT, place TEXT, description TEXT)`,
  'CREATE INDEX IF NOT EXISTS subscribed_events_by_date ON subscribed_events (date)',
];

/** An event's history (docs/planning.md, "History", schema 36): as it was before each change, as `song_versions` a song's. */
const eventVersionsDdl = [
  `CREATE TABLE IF NOT EXISTS event_versions (id TEXT PRIMARY KEY NOT NULL, event_id TEXT NOT NULL REFERENCES events(id),
     user_id TEXT NOT NULL, created_at INTEGER NOT NULL, data TEXT NOT NULL)`,
  'CREATE INDEX IF NOT EXISTS event_versions_by_event ON event_versions (event_id, created_at)',
];

/** A presentation's history (docs/planning.md, "History", schema 36), as an event's. */
const presentationVersionsDdl = [
  `CREATE TABLE IF NOT EXISTS presentation_versions (id TEXT PRIMARY KEY NOT NULL, presentation_id TEXT NOT NULL
     REFERENCES presentations(id), user_id TEXT NOT NULL, created_at INTEGER NOT NULL, data TEXT NOT NULL)`,
  'CREATE INDEX IF NOT EXISTS presentation_versions_by_presentation ON presentation_versions (presentation_id, created_at)',
];

const videoFilesDdl = `CREATE TABLE IF NOT EXISTS video_files (hash TEXT PRIMARY KEY NOT NULL, size INTEGER NOT NULL, received INTEGER NOT NULL,
     used_at INTEGER NOT NULL)`;

// Hand-written DDL of the current version: the columns must match the Drizzle
// tables in schema.ts, which a test checks. A database made by an older version is
// brought up to date by `orgMigrations` instead (see `orgSchemaPlan`).
export const orgDdl: string[] = [
  `CREATE TABLE IF NOT EXISTS labels (id TEXT PRIMARY KEY NOT NULL, text TEXT NOT NULL, color TEXT NOT NULL,
     sort INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS songs (id TEXT PRIMARY KEY NOT NULL, name TEXT NOT NULL, author TEXT,
     publisher TEXT, year INTEGER, ccli TEXT, deleted_at INTEGER, draft INTEGER)`,
  `CREATE TABLE IF NOT EXISTS song_parts (id TEXT PRIMARY KEY NOT NULL,
     song_id TEXT NOT NULL REFERENCES songs(id), sort INTEGER NOT NULL,
     label_id TEXT REFERENCES labels(id), content TEXT NOT NULL)`,
  ...songPartTranslationsDdl,
  `CREATE TABLE IF NOT EXISTS song_arrangements (id TEXT PRIMARY KEY NOT NULL,
     song_id TEXT NOT NULL REFERENCES songs(id), name TEXT, part_ids TEXT NOT NULL, sort INTEGER NOT NULL)`,
  ...songVersionsDdl,
  ...songMaterialsDdl,
  ccliEntriesDdl,
  `CREATE TABLE IF NOT EXISTS presentations (id TEXT PRIMARY KEY NOT NULL, name TEXT NOT NULL, event_date TEXT,
     deleted_at INTEGER, theme_id TEXT, is_template INTEGER NOT NULL DEFAULT 0, weekday INTEGER, time TEXT,
     location TEXT, last_used_at INTEGER, description TEXT, updated_at INTEGER)`,
  `CREATE TABLE IF NOT EXISTS presentation_items (id TEXT PRIMARY KEY NOT NULL,
     presentation_id TEXT NOT NULL REFERENCES presentations(id), type TEXT NOT NULL, title TEXT NOT NULL,
     source_id TEXT NOT NULL, sort INTEGER NOT NULL, arrangement_id TEXT, content TEXT, overlay_id TEXT, note TEXT)`,
  `CREATE TABLE IF NOT EXISTS bibles (id TEXT PRIMARY KEY NOT NULL, name TEXT NOT NULL, abbreviation TEXT NOT NULL,
     language TEXT, verse_count INTEGER NOT NULL, content_hash TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS org_settings (id TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS images (id TEXT PRIMARY KEY NOT NULL, file_name TEXT NOT NULL, content_type TEXT NOT NULL,
     full_hash TEXT NOT NULL, thumb_hash TEXT NOT NULL, width INTEGER NOT NULL, height INTEGER NOT NULL,
     created_at INTEGER NOT NULL, deleted_at INTEGER, original_full_hash TEXT, original_thumb_hash TEXT,
     original_width INTEGER, original_height INTEGER, edit TEXT)`,
  `CREATE TABLE IF NOT EXISTS displays (id TEXT PRIMARY KEY NOT NULL, name TEXT NOT NULL, code TEXT NOT NULL, kind TEXT NOT NULL, created_at INTEGER)`,
  `CREATE TABLE IF NOT EXISTS audios (id TEXT PRIMARY KEY NOT NULL, file_name TEXT NOT NULL, content_type TEXT NOT NULL,
     hash TEXT NOT NULL, size INTEGER NOT NULL, created_at INTEGER NOT NULL, deleted_at INTEGER)`,
  `CREATE TABLE IF NOT EXISTS overlays (id TEXT PRIMARY KEY NOT NULL, title TEXT NOT NULL, content TEXT, image_id TEXT,
     sort INTEGER NOT NULL, updated_at INTEGER)`,
  videosDdl,
  // Not synced: what this database keeps for itself (see the tables in schema.ts).
  `CREATE TABLE IF NOT EXISTS bible_texts (hash TEXT NOT NULL, book TEXT NOT NULL, sort INTEGER NOT NULL, chunk TEXT NOT NULL,
     PRIMARY KEY (hash, book))`,
  `CREATE TABLE IF NOT EXISTS bible_blobs (hash TEXT PRIMARY KEY NOT NULL, verse_count INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS media_blobs (hash TEXT PRIMARY KEY NOT NULL, content_type TEXT NOT NULL, size INTEGER NOT NULL,
     bytes BLOB, received_at INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS pinned_presentations (id TEXT PRIMARY KEY NOT NULL, pinned_at INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS kept_bibles (id TEXT PRIMARY KEY NOT NULL, kept_at INTEGER NOT NULL)`,
  videoFilesDdl,
  customSlidesDdl,
  ...textTranslationsDdl,
  themesDdl,
  ...eventsDdl,
  eventNoteDdl,
  ...eventRenterDdl,
  eventWeekdayDdl,
  ...roomsDdl,
  ...calendarsDdl,
  ...eventVersionsDdl,
  ...presentationVersionsDdl,
  ...subscriptionsDdl,
  ...orgIndexes,
];

/** A picture of Bilder named by `id` (an SQL expression) as a page's own: its blobs as JSON, null where it is gone. */
const pictureOf = (id: string) => `json((SELECT json_object('full', i.full_hash, 'thumb', i.thumb_hash) FROM images i WHERE i.id = ${id}))`;

/**
 * `page`, an SQL expression of one page's JSON, with its pictures of Bilder its own blobs (schema 22): its
 * background's (`backgroundImageId` to `backgroundPicture`) and its pictures' (`imageId` to `picture`); a picture
 * whose image is gone is left out, and a page saved before PDFs were slideshows gets no PDF page.
 */
const ownPicturesSql = (page: string) => `json_set(json_remove(${page}, '$.backgroundImageId'),
      '$.backgroundPicture', ${pictureOf(`json_extract(${page}, '$.backgroundImageId')`)},
      '$.backgroundPage', json(json_extract(${page}, '$.backgroundPage')),
      '$.elements', json((SELECT json_group_array(json(CASE WHEN json_extract(e.value, '$.kind') = 'image' AND json_extract(e.value, '$.imageId') IS NOT NULL
          THEN json_set(json_remove(e.value, '$.imageId'), '$.picture', ${pictureOf(`json_extract(e.value, '$.imageId')`)})
          ELSE e.value END))
        FROM json_each(${page}, '$.elements') e
        WHERE json_extract(e.value, '$.kind') <> 'image' OR json_extract(e.value, '$.imageId') IS NULL
          OR EXISTS (SELECT 1 FROM images i WHERE i.id = json_extract(e.value, '$.imageId')))))`;

/**
 * A song part 1.x left with only what its ProPresenter import kept of an empty slide's RTF header: `;;` and `\*;;`
 * of the colour tables, nothing but semicolons, backslashes, asterisks and white space, a semicolon among them.
 */
const rtfLeftoverSql = (content: string) => `(instr(${content}, ';') > 0 AND trim(${content}, ' ;\\*' || char(9, 10, 13)) = '')`;

/** The tables whose fields keep a time each (schema 27), and those fields: the newest change of each wins (SYNC-R23). */
export const FIELD_TIMES = [
  ['custom_slides', ['name', 'pages']],
  ['overlays', ['title', 'content']],
  ['themes', ['name', 'definition']],
] as const satisfies readonly (readonly [string, readonly [string, string]])[];

const fieldTimeColumns = (table: string, fields: readonly string[]) => fields.map((f) => `ALTER TABLE ${table} ADD COLUMN ${f}_at INTEGER`);

/**
 * Each presentation with a date, out of the trash and without an event, given its event, of its id, with its name,
 * date, time and place, seen only inside the church (docs/planning.md, "One date"): the upgrade to schema 30, and the
 * server after an import writes presentations without the mutators.
 */
export const PRESENTATION_EVENTS_SQL = `INSERT OR IGNORE INTO events (id, title, date, time, end_date, end_time, place, description, visibility, busy_word,
       presentation_id, is_template, deleted_at, updated_at)
     SELECT p.id, substr(p.name, 1, 200), p.event_date, p.time, NULL, NULL, p.location, NULL, 'hidden', NULL, p.id, 0, NULL, p.updated_at
     FROM presentations p
     WHERE p.is_template = 0 AND p.deleted_at IS NULL AND p.event_date IS NOT NULL
       AND NOT EXISTS (SELECT 1 FROM events e WHERE e.presentation_id = p.id AND e.deleted_at IS NULL)`;

/**
 * The statements that take a database from version `n - 1` to `n`, for every `n` above SCHEMA_BASELINE.
 */
export const orgMigrations: Record<number, string[]> = {
  // A presentation's description (spec 03) and when it was last changed; when an output was made; the indexes (`orgIndexes`).
  12: ['ALTER TABLE presentations ADD COLUMN description TEXT', 'ALTER TABLE presentations ADD COLUMN updated_at INTEGER', 'ALTER TABLE displays ADD COLUMN created_at INTEGER', ...orgIndexes],
  // The video library (TODO.md "Video").
  13: [videosDdl],
  // The videos a device keeps whole, for its presentations kept offline (not synced).
  14: [videoFilesDdl],
  // Song history (SONG-R20–R23, D9).
  15: songVersionsDdl,
  // The CCLI report (SONG-R48–R52).
  16: [ccliEntriesDdl],
  // Sheet music and links on a song (spec 02 "Song material").
  17: songMaterialsDdl,
  // Custom slides (docs/custom-slides.md).
  18: [customSlidesDdl],
  // Overlays as a custom slide's page (docs/custom-slides.md): the overlays of before are dropped, and the items
  // that carried one carry none (Lars, 2026-11-04).
  19: ['DELETE FROM overlays', 'UPDATE presentation_items SET overlay_id = NULL WHERE overlay_id IS NOT NULL', 'ALTER TABLE overlays ADD COLUMN updated_at INTEGER'],
  // Slide decks in a library (docs/media-and-files.md "Slide decks"): each deck item's pages become a deck of the
  // item's id, named as the item, which the item then names. The same on every device and the server, so the
  // rows agree before they sync.
  20: [
    slideDecksDdl,
    `INSERT OR IGNORE INTO slide_decks (id, name, pages, created_at, updated_at, deleted_at)
       SELECT id, title, json_extract(content, '$.pages'), 0, 0, NULL FROM presentation_items
       WHERE type = 'slides' AND (CASE WHEN json_valid(content) THEN json_array_length(content, '$.pages') ELSE 0 END) > 0`,
    `UPDATE presentation_items SET source_id = id, content = NULL WHERE type = 'slides'`,
  ],
  // One kind of slideshow (Bildspel, docs/custom-slides.md): each deck becomes a slideshow of its id whose pages
  // have the PDF's pages as their pictures, its items name it as a slideshow, and the decks' table goes.
  21: [
    `INSERT OR IGNORE INTO custom_slides (id, name, pages, created_at, updated_at, deleted_at)
       SELECT d.id, d.name,
         (SELECT json_group_array(json_object('background', '#000000', 'backgroundImageId', NULL,
            'backgroundPage', json_object('full', json_extract(j.value, '$.full'), 'thumb', json_extract(j.value, '$.thumb')),
            'elements', json('[]'))) FROM json_each(d.pages) j),
         d.created_at, d.updated_at, d.deleted_at
       FROM slide_decks d`,
    `UPDATE presentation_items SET type = 'custom' WHERE type = 'slides'`,
    'DROP TABLE slide_decks',
  ],
  // A page's pictures are its own blobs, not pictures of Bilder by id (docs/custom-slides.md, Lars 2026-11-04): the
  // same on every device and the server, so the rows agree before they sync.
  22: [
    `UPDATE custom_slides SET pages = (SELECT json_group_array(json(${ownPicturesSql('pg.value')})) FROM json_each(custom_slides.pages) pg) WHERE json_valid(pages)`,
    `UPDATE overlays SET content = ${ownPicturesSql('content')} WHERE json_valid(content)`,
  ],
  // Themes of the organisation's own (docs/themes.md).
  23: [themesDdl],
  // A comment on an item of the running order (spec 03 2f).
  24: ['ALTER TABLE presentation_items ADD COLUMN note TEXT'],
  // A picture edited, its original kept (MEDIA-R19).
  25: ['original_full_hash TEXT', 'original_thumb_hash TEXT', 'original_width INTEGER', 'original_height INTEGER', 'edit TEXT'].map((c) => `ALTER TABLE images ADD COLUMN ${c}`),
  // The song parts 1.x kept of an empty ProPresenter slide go, and the arrangements name them no more (Lars,
  // 2026-11-07): the same on every device and the server, so the rows agree before they sync.
  26: [
    `UPDATE song_arrangements SET part_ids = (SELECT json_group_array(j.value) FROM json_each(song_arrangements.part_ids) j
       WHERE j.value NOT IN (SELECT p.id FROM song_parts p WHERE ${rtfLeftoverSql('p.content')}))
     WHERE json_valid(part_ids) AND EXISTS (SELECT 1 FROM json_each(song_arrangements.part_ids) j
       JOIN song_parts p ON p.id = j.value WHERE ${rtfLeftoverSql('p.content')})`,
    `DELETE FROM song_parts WHERE ${rtfLeftoverSql('content')}`,
  ],
  // A time per field of the rows written whole (SYNC-R23): the newest change of each field wins, from the row's last
  // change.
  27: FIELD_TIMES.flatMap(([table, fields]) => [...fieldTimeColumns(table, fields), `UPDATE ${table} SET ${fields.map((f) => `${f}_at = updated_at`).join(', ')}`]),
  // A song made in the add dialog is a draft until Skapa (Lars, 2026-11-25): in no list until then.
  28: ['ALTER TABLE songs ADD COLUMN draft INTEGER'],
  // The calendar, its events and their fields (docs/planning.md).
  29: eventsDdl,
  // A presentation is what shows at an event, its date the event's (docs/planning.md, "One date"): each presentation
  // with a date, out of the trash, gets its event, of its id, with its name, date, time and place, seen only inside the
  // church. The same on every device and the server, so the rows agree before they sync.
  30: [PRESENTATION_EVENTS_SQL],
  // The church's rooms, an event's place among them (docs/planning.md, "Rooms"; Lars, 2026-11-29).
  31: roomsDdl,
  // An event's note, for those in the church only; who may see an event outside the church is a switch, Visa publikt,
  // so one shown as busy is hidden and its word goes (Lars, 2026-11-30). The same on every device and the server.
  32: [eventNoteDdl, "UPDATE events SET visibility = 'hidden', busy_word = NULL WHERE visibility NOT IN ('hidden', 'shown') OR busy_word IS NOT NULL"],
  // Uthyrning, an experiment: who rents the room and how to reach them (Lars, 2026-11-30).
  33: eventRenterDdl,
  // A template's weekday, as presentation templates have one: Ny händelse's date starts on its next one (Lars, 2026-12-07).
  34: [eventWeekdayDdl],
  // Calendars: an event is in one of the church's, which a calendar link may choose among (Lars, 2026-12-07).
  35: calendarsDdl,
  // An event's and a presentation's history, as a song's: what each was before a change (Lars, 2026-12-10).
  36: [...eventVersionsDdl, ...presentationVersionsDdl],
  // Subscribed calendars, such as the public holidays, fetched by the server once a day (Lars, 2026-12-13).
  37: subscriptionsDdl,
  // Nothing: a branch not merged yet has the number for something else, and a database it marked 38 goes on with 39.
  38: [],
  // Songs' translations (Lars, 2026-12-31).
  39: songPartTranslationsDdl,
  // Nothing: the number was set aside for that same branch, which takes the next free one instead. A database at 41
  // never runs a step put here later.
  40: [],
  // The slideshows' and overlays' translations, and a slideshow's seconds for each page (Lars, 2027-01-02). Not named
  // `advance`, which a database that branch marked 38 has already: a column cannot be added twice.
  41: [...pageSecondsDdl, ...textTranslationsDdl],
};

/** Where a database records its schema version. One made before versions were recorded has no row. */
export const schemaMetaDdl = `CREATE TABLE IF NOT EXISTS _schema (one INTEGER PRIMARY KEY CHECK (one = 1), version INTEGER NOT NULL)`;

/**
 * What to run, in one transaction, to bring an organisation database to SCHEMA_VERSION. `version` is the row in
 * `_schema` (null when there is none) and `hasTables` whether the synced tables exist yet. A database from before the
 * baseline is refused as `schema-too-old`, one newer than this app as `schema-too-new`.
 */
export function orgSchemaPlan(version: number | null, hasTables: boolean): string[] {
  const versionRow = `INSERT OR REPLACE INTO _schema (one, version) VALUES (1, ${SCHEMA_VERSION})`;
  // The field times, and what came after them, are added after the tables, as a migrated database has them, column for column.
  if (version === null && !hasTables) return [...orgDdl, ...FIELD_TIMES.flatMap(([t, f]) => fieldTimeColumns(t, f)), ...pageSecondsDdl, versionRow];
  if (version === null || version < SCHEMA_BASELINE) throw new MutationError('schema-too-old');
  if (version > SCHEMA_VERSION) throw new MutationError('schema-too-new');
  if (version === SCHEMA_VERSION) return [];
  const steps: string[] = [];
  for (let v = version + 1; v <= SCHEMA_VERSION; v++) steps.push(...orgMigrations[v]!);
  steps.push(versionRow);
  return steps;
}

/** The two reads `orgSchemaPlan` needs, as SQL: run after `schemaMetaDdl`. */
export const schemaStateSql = {
  version: 'SELECT version FROM _schema WHERE one = 1',
  hasTables: "SELECT count(*) AS n FROM sqlite_master WHERE type = 'table' AND name = 'songs'",
};

type Rows = Record<string, unknown>[];

function planFor(versionRows: Rows, tableRows: Rows): string[] {
  const version = versionRows[0] ? Number(versionRows[0].version) : null;
  return orgSchemaPlan(version, Number(tableRows[0]?.n ?? 0) > 0);
}

/**
 * Brings an organisation database to SCHEMA_VERSION, for the synchronous server drivers. `run` executes one statement
 * and returns its rows; `atomically` runs its callback as one transaction.
 */
export function migrateOrgSchemaSync(run: (sql: string) => Rows, atomically: (fn: () => void) => void): void {
  run(schemaMetaDdl);
  const plan = planFor(run(schemaStateSql.version), run(schemaStateSql.hasTables));
  if (plan.length) atomically(() => plan.forEach((s) => run(s)));
}

/** The same for an asynchronous connection (the clients). */
export async function migrateOrgSchema(run: (sql: string) => Promise<Rows>, atomically: (fn: () => Promise<void>) => Promise<void>): Promise<void> {
  await run(schemaMetaDdl);
  const plan = planFor(await run(schemaStateSql.version), await run(schemaStateSql.hasTables));
  if (plan.length) {
    await atomically(async () => {
      for (const s of plan) await run(s);
    });
  }
}
