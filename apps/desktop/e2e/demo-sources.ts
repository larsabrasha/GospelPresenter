// Made-up sources for the demo's Bibles, in the two real ones' formats (docs/demo.md): the demo's build in a test fetches
// nothing, as Språkbanken's server refuses some of GitHub's machines (issue 105). The seven books, a few short chapters
// of each; no verse is a Bible's.
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { makeZip } from '@gp/core';

/** Each book's name in the corpus, its file in eBible's zip, and its chapters here: as many as the tests and sv1917.mjs read. */
const BOOKS: [string, string, number][] = [
  ['Första Mosebok (Genesis)', '02-GEN', 26],
  ['Psaltaren', '20-PSA', 1],
  ['Jesaja', '24-ISA', 3],
  ['Evangelium enligt Matteus', '70-MAT', 1],
  ['Evangelium enligt Lukas', '72-LUK', 20],
  ['Evangelium enligt Johannes', '73-JHN', 3],
  ["Paulus' brev till romarna", '75-ROM', 1],
];

/** Verses in the corpus with something for sv1917.mjs to mend (its SPLITS, and Jesaja 3:26) or for a test to read. */
const CORPUS: Record<string, string> = {
  '02-GEN 26:19': 'En påhittad vers . Men herdarna i Gerar är med .',
  '24-ISA 3:26': 'En påhittad vers . 4 : 1 .',
  '72-LUK 20:21': 'En påhittad vers . Är det lovligt ? Men han märkte det .',
  '73-JHN 1:2': 'Den här versen är påhittad , och den är kort .',
  '73-JHN 1:3': 'Är nästa vers också påhittad ? Ja , det är den .',
};

const VERSES = Array.from({ length: 26 }, (_, i) => i + 1);

/** The corpus's lines: one word or mark in each, a chapter's title after its first verse's number. */
function corpus(): string {
  const lines = ['<corpus id="bibel1917">'];
  for (const [name, file, chapters] of BOOKS) {
    for (let chapter = 1; chapter <= chapters; chapter++) {
      // As in the corpus, the verses that sv1917.mjs splits off have no number of their own.
      const last = CORPUS[`${file} ${chapter}:19`] ? 19 : CORPUS[`${file} ${chapter}:21`] ? 21 : 26;
      for (const verse of VERSES.slice(0, last)) {
        lines.push(`<verse name="${verse}">`);
        if (verse === 1) lines.push(`<text title="${name}, ${chapter} ${file === '20-PSA' ? 'Psalmen' : 'Kapitlet'}">`);
        const text = CORPUS[`${file} ${chapter}:${verse}`] ?? `Påhittad vers ${verse} .`;
        lines.push(...text.split(' ').map((word) => `<w pos="X" texttype="">${word}</w>`));
      }
    }
  }
  return `${lines.join('\n')}\n`;
}

/** A book as eBible's USFM file. */
function book(file: string, chapters: number): string {
  const lines = [`\\id ${file.slice(3)} made up`];
  for (let chapter = 1; chapter <= chapters; chapter++) lines.push(`\\c ${chapter}`, '\\p', ...VERSES.map((verse) => `\\v ${verse} Made-up verse ${verse}.`));
  return `${lines.join('\n')}\n`;
}

/** Writes the two sources where the demo's build looks for them in `dir` (GP_DEMO_DIR, apps/web/scripts/demo-bibles.mjs). */
export function writeDemoSources(dir: string): void {
  const sources = join(dir, 'sources');
  mkdirSync(sources, { recursive: true });
  writeFileSync(join(sources, 'bibel1917.xml.bz2'), execFileSync('bzip2', ['-c'], { input: corpus() }));
  const files = BOOKS.map(([, file, chapters]) => ({ name: `${file}eng-web.usfm`, data: new TextEncoder().encode(book(file, chapters)) }));
  const title = new TextEncoder().encode('<html><head><title>World English Bible Classic</title></head></html>');
  writeFileSync(join(sources, 'eng-web_usfm.zip'), makeZip([{ name: 'copr.htm', data: title }, ...files]));
}
