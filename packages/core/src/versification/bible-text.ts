// A stored Bible as its verses are looked up (bible-match.ts): a book read once, when it is first asked for, with what
// its numbering is known by. One that does not read throws, for whoever asks to go on without that Bible.
import type { BibleBookText } from '../bible.ts';
import { GOES_ITS_OWN_WAY } from './corrections.ts';
import type { VerseRef } from './schemes.ts';

type StoredVerse = BibleBookText['verses'][number];

interface Book {
  verses: readonly StoredVerse[];
  /** The last verse of each chapter, from chapter 1; 0 for a chapter that is not there. */
  last: number[];
  /** The same of the verses that are not empty. */
  lastWithText: number[];
  /** Where each chapter begins in `verses`. */
  start: Map<number, number>;
  /** Chapters whose verses do not come in order, each once: what a number means there is not known. */
  disordered: Set<number>;
}

function readBook(chunk: string | null): Book | null {
  if (chunk === null) return null;
  const verses = JSON.parse(chunk) as StoredVerse[];
  const book: Book = { verses, last: [], lastWithText: [], start: new Map(), disordered: new Set() };
  let [chapter, before] = [0, -1];
  for (const [i, [c, v, text]] of verses.entries()) {
    if (c !== chapter) {
      if (c < chapter || book.start.has(c)) book.disordered.add(c).add(chapter);
      else book.start.set(c, i);
      [chapter, before] = [c, -1];
    }
    if (v <= before) book.disordered.add(c);
    before = v;
    for (const last of text.trim() === '' ? [book.last] : [book.last, book.lastWithText]) {
      while (last.length < c) last.push(0);
      if (c > 0) last[c - 1] = Math.max(last[c - 1]!, v);
    }
  }
  return book;
}

export class BibleText {
  private read = new Map<string, Book | null>();

  constructor(
    /** The codes of its books, in the order they are stored. */
    readonly books: readonly string[],
    /** A book's verses as stored (`bookChunk`), null where it is not there. */
    private readonly chunk: (book: string) => string | null,
    /** The books whose stored verses have `json` in them, a text as JSON writes it without its quotes. */
    private readonly having: (json: string) => readonly string[],
    /** What `goesItsOwnWay` has said of this very text before, for whoever keeps it: it takes five books out of the database. */
    private ownWay?: boolean,
  ) {}

  /** The books that have `text` in a verse, told without reading them. */
  holding(text: string): readonly string[] {
    return this.having(JSON.stringify(text).slice(1, -1));
  }

  /** Whether it is one that divides or orders verses in its own way (`GOES_ITS_OWN_WAY`), told by its words alone. */
  goesItsOwnWay(): boolean {
    return (this.ownWay ??= GOES_ITS_OWN_WAY.some(({ b, c, v, says }) => says.test(this.glimpse(b, c, v).normalize('NFC'))));
  }

  /** A verse's text as its book's JSON has it, cut out without reading the book; '' where it is not there. */
  private glimpse(b: string, c: number, v: number): string {
    const chunk = (this.books.includes(b) && this.chunk(b)) || '';
    const start = `[${c},${v},"`; // never within a text, where a quote has a backslash before it
    const at = chunk.indexOf(start);
    return at < 0 ? '' : chunk.slice(at + start.length, chunk.indexOf('"]', at));
  }

  private book(code: string): Book | null {
    let book = this.read.get(code);
    if (book === undefined) this.read.set(code, (book = readBook(this.books.includes(code) ? this.chunk(code) : null)));
    return book;
  }

  /** A book's verses, in the order they are stored. */
  verses(code: string): readonly StoredVerse[] {
    return this.book(code)?.verses ?? [];
  }

  /**
   * The last verse of each chapter of a book, from chapter 1, in the two ways a file may mean it: of those with a text,
   * and of all. Some files keep an empty verse for a number they do not use, others for a text they leave out.
   */
  last(code: string): readonly (readonly number[])[] {
    const book = this.book(code);
    return book ? [book.lastWithText, book.last] : [];
  }

  /** Where a verse is in its book (`verses`); -1 where it is not there, or its chapter's numbers are out of order. */
  indexOf({ b, c, v }: VerseRef): number {
    const book = this.book(b);
    const start = book?.start.get(c);
    if (!book || start === undefined || book.disordered.has(c)) return -1;
    for (let i = start; i < book.verses.length && book.verses[i]![0] === c; i++) if (book.verses[i]![1] === v) return i;
    return -1;
  }

  /**
   * Whether the number of the verse at `index` stands for that verse alone: the next number in the chapter follows, or
   * the chapter ends. Where one is skipped, the verse may hold the next one too, as an import keeps "5-6" as 5.
   */
  alone(code: string, index: number): boolean {
    const verses = this.verses(code);
    const [c, v] = verses[index]!;
    const next = verses[index + 1];
    return !next || next[0] !== c || next[1] === v + 1;
  }
}
