// The traditions of tables.ts, with what corrections.ts adds, read: each one's chapters, and its verses' numbers in `org`, which the others are told
// apart by. Read the first time they are needed, so a server no one has chosen a Bible on never does.
import { ADDED } from './corrections.ts';
import { VERSIFICATIONS } from './tables.ts';

/** A verse by its place: book code (USX), chapter and verse. */
export interface VerseRef {
  b: string;
  c: number;
  v: number;
}

/** `n` verses in a row, from `v` of chapter `c`. */
interface Run extends VerseRef {
  n: number;
}

/** Verses in a tradition and the same in `org`; null: `org` has them in none of the 66 books. */
interface Link {
  own: Run;
  org: Run | null;
}

export interface Scheme {
  name: string;
  /** The last verse of each chapter of a book, from chapter 1. */
  last: Map<string, readonly number[]>;
  /** What tables.ts says of a book, by the tradition's own book, and by `org`'s. */
  own: Map<string, Link[]>;
  org: Map<string, Link[]>;
}

function run(b: string, text: string): Run {
  const [, c, from, to] = /^(\d+):(\d+)(?:-(\d+))?$/.exec(text)!;
  return { b, c: Number(c), v: Number(from), n: to === undefined ? 1 : Number(to) - Number(from) + 1 };
}

const add = (map: Map<string, Link[]>, book: string, link: Link) => void (map.get(book)?.push(link) ?? map.set(book, [link]));

/** A tradition from its text; `base`, `org`'s chapters, which a text of the others says only how it differs from. */
function read(name: string, text: string, base: Scheme['last']): Scheme {
  const scheme: Scheme = { name, last: new Map(base), own: new Map(), org: new Map() };
  for (const line of text.split('\n')) {
    const [head, ...rest] = line.split(' ') as [string, ...string[]];
    if (head.startsWith('=')) {
      const [from, to = from] = head.slice(1).split('>') as [string, string?];
      for (const pair of rest) {
        const [a, b] = pair.split('=') as [string, string];
        const link: Link = { own: run(from, a), org: b ? run(to, b) : null };
        add(scheme.own, from, link);
        if (link.org) add(scheme.org, to, link);
      }
      continue;
    }
    const chapters = [...(base.get(head) ?? [])];
    for (const [i, entry] of rest.entries()) {
      if (entry.startsWith('-')) chapters.length = Number(entry.slice(1));
      else if (entry.includes(':')) chapters[Number(entry.split(':')[0]) - 1] = Number(entry.split(':')[1]);
      else chapters[i] = Number(entry);
    }
    scheme.last.set(head, chapters);
  }
  return scheme;
}

let schemes: readonly Scheme[] | null = null;

/** The six traditions, `org` first. */
export function allSchemes(): readonly Scheme[] {
  if (schemes) return schemes;
  const { org, ...others } = VERSIFICATIONS;
  const base = read('org', org, new Map());
  const whole = (name: keyof typeof others) => [others[name], ADDED[name] ?? []].flat().join('\n');
  return (schemes = [base, ...(Object.keys(others) as (keyof typeof others)[]).map((name) => read(name, whole(name), base.last))]);
}

const covers = (r: Run | null, ref: VerseRef) => r !== null && r.b === ref.b && r.c === ref.c && ref.v >= r.v && ref.v < r.v + r.n;

/** The verses of `to` that are `ref`, one of `from`'s; none where the two are of different lengths and neither is one verse. */
function across(from: Run, to: Run | null, ref: VerseRef): VerseRef[] {
  if (!to) return [];
  const at = (i: number): VerseRef => ({ b: to.b, c: to.c, v: to.v + i });
  if (to.n === 1) return [at(0)];
  if (from.n === 1) return Array.from({ length: to.n }, (_, i) => at(i));
  return from.n === to.n ? [at(ref.v - from.v)] : [];
}

/**
 * The verses that hold what `ref` does, from one side of a tradition's links to the other. One no link names has its own
 * number there, unless a link gives that number to another verse or the chapter ends before it: then there is none.
 */
function counterpart(scheme: Scheme, ref: VerseRef, side: 'own' | 'org'): VerseRef[] {
  const other = side === 'own' ? 'org' : 'own';
  const links = (scheme[side].get(ref.b) ?? []).filter((l) => covers(l[side], ref));
  if (links.length) return links.flatMap((l) => across(l[side]!, l[other], ref));
  const taken = (scheme[other].get(ref.b) ?? []).some((l) => covers(l[other], ref));
  const last = (side === 'own' ? allSchemes()[0]! : scheme).last.get(ref.b)?.[ref.c - 1] ?? 0;
  return taken || ref.v > last ? [] : [{ b: ref.b, c: ref.c, v: ref.v }];
}

/** A verse of `scheme` as `org` numbers it: none where that is not known. */
export const toOrg = (scheme: Scheme, ref: VerseRef) => counterpart(scheme, ref, 'own');
/** A verse of `org` as `scheme` numbers it: none where that is not known; verse 0, a psalm's heading without a number. */
export const fromOrg = (scheme: Scheme, ref: VerseRef) => counterpart(scheme, ref, 'org');
