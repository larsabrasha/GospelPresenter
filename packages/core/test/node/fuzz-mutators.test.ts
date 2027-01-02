// The mutators, fuzzed (docs/robustness-testing.md, step 2): any mutator with any arguments, as a client or an MCP key
// may send them, on a church with a row of each kind, is run or refused with its code (a MutationError), never with
// a TypeError or a database's error, and leaves no row pointing at one that is gone.
import { DatabaseSync } from 'node:sqlite';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { MutatorCtx, Role } from '@gp/core';
import { Core, runMutation, type Rows } from '../../src/core.ts';
import { MUTATOR_VERSIONS } from '../../src/mutator-args.ts';
import { MutationError } from '../../src/mutation.ts';
import { blankPage } from '../../src/custom-slides.ts';
import { getMutator } from '../../src/mutators/registry.ts';
import { fromZod } from './zod-arbitrary.ts';
import { REPLAY, RUNS } from './fuzz.ts';

const NAMES = Object.keys(MUTATOR_VERSIONS).filter((n) => n !== 'probeWriteThenThrow');

/** Ids of the seeded rows (one of each kind), and some that name none. */
const IDS = ['S', 'SP', 'A', 'P', 'I', 'E', 'F', 'T', 'R', 'C', 'CS', 'O', 'ST', 'PT', 'ET', 'X', ''];
const odd = fc.oneof(fc.constantFrom(...IDS), fc.string({ maxLength: 8 }), fc.constantFrom(-1, 0.5, 1e308, Number.MAX_SAFE_INTEGER, true, null), fc.constant([]), fc.constant({}));

/**
 * The mutators by area, each with the ids of its rows, the trashed ones (`…T`) among them: a run keeps to one, so a
 * purge of something in the trash comes in a few hundred runs (a purge that left a song's parts was not found in 2000
 * runs of any mutator with any id, nor with areas until the seed had a song in the trash).
 */
const AREAS: { mutators: RegExp; ids: string[] }[] = [
  { mutators: /Song|Arrangement|Label|Ccli|Part|pasteTranslation|TranslationLanguage/, ids: ['S', 'SP', 'A', 'ST', 'X'] },
  { mutators: /Presentation|Item|Template|Slide|Overlay|Header|TextTranslation/, ids: ['P', 'I', 'T', 'CS', 'TX', 'O', 'PT', 'S', 'X'] },
  { mutators: /Event|Room|Calendar|Rental/, ids: ['E', 'F', 'R', 'C', 'ET', 'P', 'T', 'X'] },
  { mutators: /./, ids: IDS },
];
const areaOf = (name: string) => AREAS.find((a) => a.mutators.test(name))!;

/**
 * A mutator's arguments: mostly what its schema takes, so it reaches the rows; now and then one of its values made
 * odd, or anything at all, for the check itself.
 */
function argsOf(name: string): fc.Arbitrary<unknown> {
  const valid = fromZod(getMutator(name)!.args, areaOf(name).ids);
  const oneOdd = fc.tuple(valid, fc.nat(), odd).map(([v, at, x]) => {
    if (!v || typeof v !== 'object') return v;
    const keys = Object.keys(v);
    return keys.length ? { ...v, [keys[at % keys.length]!]: x } : v;
  });
  return fc.oneof({ weight: 8, arbitrary: valid }, oneOdd, fc.jsonValue({ maxDepth: 2 }));
}
const callOf = (name: string) => fc.record({ name: fc.constant(name), args: argsOf(name) });
/** Up to 8 calls in one area, or now and then in any. */
const calls = fc.oneof(
  ...AREAS.map((area) => fc.array(fc.oneof(...NAMES.filter((n) => areaOf(n) === area).map(callOf)), { minLength: 1, maxLength: 8 })),
  fc.array(fc.oneof(...NAMES.map(callOf)), { minLength: 1, maxLength: 8 }),
);

/** A page with one text, `TX`. */
const withText = { ...blankPage(), elements: [{ id: 'TX', kind: 'text', x: 0, y: 0, w: 800, h: 160, text: 'Välkommen', size: 96, bold: false, italic: false, align: 'center', color: null }] };
/** The translations whose slideshow or overlay is gone: they have no foreign key, as it is one of two tables. */
const LEFT_BEHIND = `SELECT id FROM text_translations t WHERE NOT EXISTS (SELECT 1 FROM custom_slides c WHERE c.id = t.owner_id AND t.owner_kind = 'slide')
  AND NOT EXISTS (SELECT 1 FROM overlays o WHERE o.id = t.owner_id AND t.owner_kind = 'overlay')`;

/** The slideshows with seconds for each page that no change may give them. */
const NO_SECONDS = "SELECT id FROM custom_slides WHERE page_seconds IS NOT NULL AND (typeof(page_seconds) <> 'integer' OR page_seconds NOT BETWEEN 3 AND 600 OR page_seconds_at IS NULL)";

/** A church in memory, migrated by the core, with foreign keys on as on a device and on the server: a row of each kind, and a song, a presentation and an event in the trash with what hangs on them. */
async function church(role: Role) {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON');
  const rows = (sql: string, params: unknown[]) => {
    const st = db.prepare(sql);
    st.setReturnArrays(true);
    return st.all(...(params as never[])) as unknown as Rows;
  };
  const core = new Core();
  core.runSync('migrateOrgSchema', rows);
  const run = (name: string, a: unknown, as: Role = role) => runMutation({ core, rows }, name, a, { userId: 'u', role: as, now: 1_800_000_000_000 } satisfies MutatorCtx);
  const at = 1_800_000_000_000;
  for (const [name, a] of [
    ['createSong', { id: 'S', name: 'Psalm' }],
    ['addSongPart', { id: 'SP', songId: 'S', labelText: 'Vers', content: 'Härlig är jorden' }],
    ['setPartTranslation', { partId: 'SP', lang: 'uk', content: 'Переклад', sourceText: 'Härlig är jorden' }],
    ['createArrangement', { id: 'A', songId: 'S', partIds: ['SP'] }],
    ['createPresentation', { id: 'P', name: 'Söndag' }],
    ['addSongToPresentation', { itemId: 'I', presentationId: 'P', songId: 'S' }],
    ['createEvent', { id: 'E', title: 'Gudstjänst', date: '2026-12-20', at }],
    ['addEventField', { id: 'F', eventId: 'E', name: 'Predikant' }],
    ['createTemplate', { id: 'T', name: 'Söndag' }],
    ['createRoom', { id: 'R', name: 'Kyrksalen', at }],
    ['createCalendar', { id: 'C', name: 'Barn', color: 2, at }],
    ['createCustomSlide', { id: 'CS', name: 'Välkommen', pages: [withText], at }],
    ['updateCustomSlide', { id: 'CS', pageSeconds: 8, at }],
    ['createOverlay', { id: 'O', title: 'Namnskylt', page: withText, at }],
    ['setTextTranslation', { kind: 'slide', ownerId: 'CS', elementId: 'TX', lang: 'uk', content: 'Переклад', sourceText: 'Välkommen' }],
    ['setTextTranslation', { kind: 'overlay', ownerId: 'O', elementId: 'TX', lang: 'uk', content: 'Переклад', sourceText: 'Välkommen' }],
    ['createSong', { id: 'ST', name: 'Gammal' }],
    ['addSongPart', { id: 'STP', songId: 'ST', labelText: null, content: 'Borttagen' }],
    ['setPartTranslation', { partId: 'STP', lang: 'uk', content: 'Переклад', sourceText: 'Borttagen' }],
    ['trashSong', { id: 'ST', at }],
    ['createPresentation', { id: 'PT', name: 'Förra året' }],
    ['addSongToPresentation', { itemId: 'IT', presentationId: 'PT', songId: 'S' }],
    ['trashPresentation', { id: 'PT', at }],
    ['createEvent', { id: 'ET', title: 'Inställd', date: '2026-12-27', at }],
    ['addEventField', { id: 'FT', eventId: 'ET', name: 'Ljud' }],
    ['trashEvent', { id: 'ET', at }],
  ] as const)
    await run(name, a, 'admin');
  return { db, run };
}

describe('mutators, fuzzed', () => {
  it('run or refuse any arguments with their code, and leave every reference whole', async () => {
    await fc.assert(
      fc.asyncProperty(fc.constantFrom<Role>('user', 'admin', 'superAdmin'), calls, async (role, list) => {
        const { db, run } = await church(role);
        for (const c of list) {
          await run(c.name, c.args).catch((e: unknown) => {
            if (!(e instanceof MutationError)) throw e;
          });
        }
        expect([db.prepare('PRAGMA foreign_key_check').all(), db.prepare(LEFT_BEHIND).all(), db.prepare(NO_SECONDS).all()]).toEqual([[], [], []]);
      }),
      { numRuns: RUNS, ...REPLAY },
    );
  }, Math.max(120_000, RUNS * 30)); // about 10 ms a run; GP_FUZZ_RUNS raises it
});
