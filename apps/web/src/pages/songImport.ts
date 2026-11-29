import { readZip, zipEntryBytes, type MutatorArgs } from '@gp/core';
import { songImportDuplicates, songNamesakes, type DuplicateChoice, type ImportedSong } from '@gp/core/core';
import { t } from '../i18n.ts';

// What the ProPresenter import on Sånger sends and says (spec 02 "Import card", SONG-R42 as changed on
// 2026-10-31): the songs read from the files with ids of their own, which of them share a name with a
// song in the library or earlier in the import, whether their text is the same, what the importer chose
// for each, and the result line once they are written. Which share a name, whether their text is the same and what
// may be chosen are the core's (`songNamesakesView`, `songImportDuplicatesView`, crates/gp-core/src/song_import.rs).

type ImportArgs = MutatorArgs<'importSongs'>;
type PlannedSong = Omit<ImportArgs['songs'][number], 'replaces'>;

/** At most this many songs go in one `importSongs` mutation (its argument limit). */
export const IMPORT_BATCH = 500;

/** A file larger than this is not read (spec 02: 25 MB per file). */
export const MAX_PRO_BYTES = 25 * 1024 * 1024;

/** Whether a file name is one the import considers (SONG-R35); the file itself is read by the core. */
const isProPresenterFile = (fileName: string) => fileName.toLowerCase().endsWith('.pro');

/** A ProPresenter bundle or playlist export: a zip of its .pro files and their media (Lars, 2026-11-29). */
const isProPresenterBundle = (fileName: string) => /\.(probundle|proplaylist)$/i.test(fileName);

/**
 * The .pro files chosen, those inside a bundle or a playlist taken out as files of their own (a Mac's `__MACOSX` copies
 * left out); a bundle that does not open as a zip is passed over, as a file that is neither.
 */
export async function proFilesOf(chosen: File[]): Promise<File[]> {
  const out: File[] = [];
  for (const f of chosen) {
    if (isProPresenterFile(f.name)) out.push(f);
    if (!isProPresenterBundle(f.name)) continue;
    try {
      const data = new Uint8Array(await f.arrayBuffer());
      for (const e of readZip(data)) {
        const name = e.name.split('/').pop() ?? '';
        if (isProPresenterFile(name) && !e.name.startsWith('__MACOSX/') && !name.startsWith('._')) out.push(new File([new Uint8Array(zipEntryBytes(data, e))], name));
      }
    } catch {
      // Not a zip: nothing in it to read.
    }
  }
  return out;
}

/** A library song whose name an imported song has, with its parts' text in order. */
export interface LibrarySong {
  id: string;
  name: string;
  text: string;
}


export interface Duplicate {
  /** Its index in `ImportPlan.songs`. */
  index: number;
  name: string;
  text: string;
  /** The song it shares its name with: in the library (an id), or earlier in this import (no id, so it can only be skipped or kept). */
  other: { id: string | null; text: string };
  /** Whether the text is the same: the same words in the same order, spaces and line breaks aside. */
  same: boolean;
  /** What may be chosen: replacing only a library song. */
  choices: DuplicateChoice[];
  /** What the dialog starts with: a same text skipped, another kept beside the other, so no text is lost. */
  choice: DuplicateChoice;
}

export interface ImportPlan {
  songs: PlannedSong[];
  /** The songs that share a name, in file order. */
  duplicates: Duplicate[];
}

/** A song's text as compared and shown: its parts, a blank line between. */
export const songText = (parts: { content: string }[]) => parts.map((p) => p.content).join('\n\n');

/** The library songs to compare with: those whose name one of the read songs has (case and composition aside). */
export function namesakes<S extends { name: string }>(read: ImportedSong[], library: S[]): S[] {
  const at = songNamesakes(read.map((s) => s.name), library.map((s) => s.name));
  return at.map((i) => library[i]!);
}

/**
 * The songs with ids for the song, its parts and its arrangements (an arrangement's part indexes become
 * part ids), and which of them share a name with a library song or an earlier song of the import (the core's). Of
 * several library songs with the name, the one with the same text is compared with, else the first.
 */
export function planImport(read: ImportedSong[], library: LibrarySong[], newId: () => string): ImportPlan {
  const texts = read.map((s) => songText(s.parts));
  const found = songImportDuplicates(read.map((s, i) => ({ name: s.name, text: texts[i]! })), library);
  const duplicates = found.map((d): Duplicate => ({ ...d, name: read[d.index]!.name, text: texts[d.index]! }));
  const songs = read.map((s) => {
    const partIds = s.parts.map(() => newId());
    return {
      id: newId(),
      name: s.name,
      author: s.author,
      publisher: s.publisher,
      ccli: s.ccli,
      parts: s.parts.map((p, i) => ({ id: partIds[i]!, labelText: p.labelText, content: p.content })),
      arrangements: s.arrangements.map((a) => ({ id: newId(), name: a.name, partIds: a.partIndexes.map((i) => partIds[i]!) })),
    };
  });
  return { songs, duplicates };
}

/** What the dialog starts with: a song with the same text is skipped, one with other text kept beside the other, so no text is lost. */
export const defaultChoice = (d: Duplicate): DuplicateChoice => d.choice;

/** The choices a duplicate offers: replacing only a library song. */
export const choicesFor = (d: Duplicate): DuplicateChoice[] => d.choices;

/** The songs to send, by the choice for each duplicate (aligned with `plan.duplicates`). */
export function songsToSend(plan: ImportPlan, choices: DuplicateChoice[]): ImportArgs['songs'] {
  const byIndex = new Map(plan.duplicates.map((d, i) => [d.index, { d, choice: choices[i] ?? defaultChoice(d) }]));
  return plan.songs.flatMap((s, index) => {
    const dup = byIndex.get(index);
    if (dup?.choice === 'skip') return [];
    return [{ ...s, replaces: dup?.choice === 'replace' ? dup.d.other.id : null }];
  });
}

export interface ImportResult {
  created: number;
  replaced: number;
  skipped: number;
  failed: number;
}

export function importResult(plan: ImportPlan, choices: DuplicateChoice[], failed: number): ImportResult {
  const count = (c: DuplicateChoice) => plan.duplicates.filter((d, i) => (choices[i] ?? defaultChoice(d)) === c).length;
  const skipped = count('skip');
  const replaced = count('replace');
  return { created: plan.songs.length - skipped - replaced, replaced, skipped, failed };
}

/** "3 nya, 1 ersatt, 2 överhoppade (fanns redan), 1 fil saknade sångtext." or that nothing came in. */
export function importResultText(r: ImportResult): string {
  const part = (n: number, one: Parameters<typeof t>[0], many: Parameters<typeof t>[0]) => (n ? [t(n === 1 ? one : many, { n })] : []);
  const parts = [
    ...part(r.created, 'songs.import.new.one', 'songs.import.new.many'),
    ...part(r.replaced, 'songs.import.replaced.one', 'songs.import.replaced.many'),
    ...part(r.skipped, 'songs.import.skipped.one', 'songs.import.skipped.many'),
    ...part(r.failed, 'songs.import.failed.one', 'songs.import.failed.many'),
  ];
  return parts.length ? `${parts.join(', ')}.` : t('songs.import.nothing');
}
