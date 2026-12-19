// Svenska 1917 for the demo (docs/demo.md), from Språkbanken's corpus bibel1917 (CC BY 4.0, built on Projekt
// Runeberg's text): one word or mark to a `<w>` line, a verse's number in `<verse name>`, a chapter's in its title,
// `<text title="Jesaja, 3 Kapitlet">`. This puts the words of the demo's books back together as running text, without
// the cross-references (texttype `|info|`) and the footnotes (`|footnote|`), and writes each book as USFM.

/** The demo's books, by the corpus's name: three from each testament. */
export const BOOKS = new Map([
  ['Första Mosebok (Genesis)', 'GEN'],
  ['Psaltaren', 'PSA'],
  ['Jesaja', 'ISA'],
  ['Evangelium enligt Matteus', 'MAT'],
  ['Evangelium enligt Lukas', 'LUK'],
  ['Evangelium enligt Johannes', 'JHN'],
  ["Paulus' brev till romarna", 'ROM'],
]);

const TITLE = /^<text [^>]*title="([^"]*), (\d+) (?:Kapitlet|Psalmen)/;
const VERSE = /^<verse name="(\d+)">/;
const WORD = /^<w [^>]*texttype="([^"]*)">([^<]*)<\/w>/;
const ENTITIES = { quot: '"', apos: "'", lt: '<', gt: '>', amp: '&' };
const decode = (s) => s.replace(/&(quot|apos|lt|gt|amp);/g, (_, e) => ENTITIES[e]);
/** A title as the corpus splits it into words and marks. */
const words = (s) => s.match(/[\p{L}\d]+|[^\s\p{L}\d]/gu) ?? [];

/**
 * The demo's books from the corpus's lines: code → chapter → verse → words. A title names the book; the chapters are
 * counted, each starting where the verses start again from 1, since three have no title element (Jesaja 4 and 53,
 * Johannes 8). Their title is words in the text instead, then their heading, up to the next verse: both left out.
 */
export async function readBooks(lines) {
  const books = new Map();
  let name = null;
  let chapter = 0;
  let verse = 0;
  let heading = false;
  for await (const line of lines) {
    const title = TITLE.exec(line);
    if (title) {
      const next = BOOKS.has(decode(title[1])) ? decode(title[1]) : null;
      if (next !== name) chapter = verse === 1 ? 1 : 0; // a title comes after its chapter's first verse marker
      name = next;
      continue;
    }
    const number = VERSE.exec(line);
    if (number) {
      if (Number(number[1]) <= verse) chapter += 1;
      verse = Number(number[1]);
      heading = false;
      continue;
    }
    const word = WORD.exec(line);
    if (!word || !name || word[1] !== '' || heading) continue;
    const code = BOOKS.get(name);
    if (!books.has(code)) books.set(code, new Map());
    const chapters = books.get(code);
    if (!chapters.has(chapter)) chapters.set(chapter, new Map());
    const verses = chapters.get(chapter);
    if (!verses.has(verse)) verses.set(verse, []);
    const text = verses.get(verse);
    text.push(decode(word[2]));
    const lost = [...words(name), ',', '\\d+', 'Kapitlet'];
    if (text.length >= lost.length && text.slice(-lost.length).every((w, i) => new RegExp(`^${lost[i]}$`).test(w))) {
      text.splice(-lost.length);
      heading = true;
    }
  }
  for (const [code, c, v, start] of SPLITS) split(books.get(code).get(c), v, start);
  // Jesaja 3:26 ends in a note, "4:1.", that the verse after it (here 4:1) is 3:27 in some counts.
  const end = books.get('ISA').get(3).get(26);
  if (end.splice(-4).join(' ') !== '4 : 1 .') throw new Error('sv1917: Jesaja 3:26 has changed');
  return books;
}

/** The verses in the demo's books that have no number in the corpus: in the verse before, from these words. */
const SPLITS = [
  ['GEN', 26, 19, 'Men herdarna i Gerar'],
  ['LUK', 20, 21, 'Är det lovligt'],
  ['LUK', 20, 22, 'Men han märkte'],
];

/** Moves a verse's words from `start` on into the verse after it, which the corpus does not have. */
function split(verses, verse, start) {
  const text = verses.get(verse);
  const first = start.split(' ');
  const at = text.findIndex((_, i) => first.every((w, j) => text[i + j] === w));
  if (at < 1 || verses.has(verse + 1)) throw new Error(`sv1917: no verse ${verse + 1} at "${start}"`);
  verses.set(verse + 1, text.splice(at));
}

const BEFORE = new Set([',', '.', ';', ':', '?', '!', ')', ']', '...']);
const AFTER = new Set(['(', '[']);
const QUOTES = new Set(['»', "'"]);

/**
 * Whether the quotation mark at `i` opens a quotation (no space after it) or closes one (none before it): it opens at
 * a verse's start and after a colon, a bracket or a dash, and closes before punctuation, a bracket and a verse's end. Between
 * words `'` is a genitive's (Enos' hela ålder), and `»`, the same mark both ways, is the opposite of the one before.
 */
function opens(text, i, open) {
  const before = text[i - 1];
  const after = text[i + 1];
  if (after === undefined || BEFORE.has(after) || AFTER.has(after) || after === '--' || QUOTES.has(after)) return false;
  if (before === undefined || before === ':' || before === '--' || AFTER.has(before) || QUOTES.has(before)) return true;
  if (BEFORE.has(before)) return false;
  return text[i] === '»' && !open;
}

/** A verse's words as running text: no space before punctuation or after an opening mark; `--` a dash. */
export function joinWords(text) {
  let out = '';
  let space = false;
  let open = false;
  text.forEach((word, i) => {
    if (word === '----') return; // the end of each of the Psalter's five books
    let gap = space && !BEFORE.has(word);
    space = !AFTER.has(word);
    if (QUOTES.has(word)) {
      const opening = opens(text, i, open);
      if (word === '»') open = opening;
      if (opening) space = false;
      else gap = false;
    }
    out += (gap ? ' ' : '') + (word === '--' ? '–' : word);
  });
  return out;
}

/** A book as USFM: its code, then each chapter and its verses in order. */
export function usfm(code, chapters) {
  const lines = [`\\id ${code} Svenska 1917`];
  for (const [c, verses] of [...chapters].toSorted(([a], [b]) => a - b)) {
    lines.push(`\\c ${c}`, '\\p');
    for (const [v, text] of [...verses].toSorted(([a], [b]) => a - b)) lines.push(`\\v ${v} ${joinWords(text)}`);
  }
  return `${lines.join('\n')}\n`;
}
