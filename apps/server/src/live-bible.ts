import {
  bibleLanguage,
  bibleSlideText,
  fitTranslations,
  resolveTheme,
  safeError,
  SONG_LANGUAGE_SETTING,
  songLanguages,
  toPublicSlide,
  TRANSLATION_LANGUAGES_SETTING,
  WATCH_BIBLES_SETTING,
  watchBibles,
  type BibleSlide,
  type LiveOwnState,
  type PublicSlide,
  type PublicTranslation,
  type WatchEvent,
} from '@gp/core';
import { BibleText, guestSlides, passageAt, passageIn, passageOf, placeOf, type Passage, type VerseRef } from '@gp/core/bible-match';
import { bibleItemContent } from '@gp/core/core';
import { featureOn, ShowingFeatures, withoutOriginals, type AskFeatures } from './live-features.ts';
import { sessionRow, slideEvent, slideOf, type LiveStore, type SessionRow } from './live-tables.ts';
import type { OutputViewers } from './live-viewers.ts';
import type { Log } from './server-log.ts';

// A Bible slide in the guests' languages (LIVE-R84): the same verses, read from the organisation's own Bibles, for those
// an Admin has chosen one for. The slide always goes first, as it came, and the verses after it, to public outputs only;
// a screen is never told of them. What is looked up is the item in the database, and only when the reported slide is
// that item's: a report chooses among the slides of its presentation and nothing else. None of it is logged.

/** Items whose verses are kept: the one shown, and those gone back to. In a Durable Object, until it sleeps. */
const KEPT = 8;

interface StoredBible {
  id: string;
  hash: string;
  abbreviation: string;
  /** By the code the app has for it (LANGUAGES); null where the file did not say, or said one the app has not. */
  lang: string | null;
}

/** All that an item's verses in other Bibles are made of: the same again is the same answer. */
interface Asked {
  item: { title: string; sourceId: string; content: string };
  /** The Bible to read in, by language, in the order the languages are offered. */
  chosen: { lang: string; bible: StoredBible }[];
  bibles: StoredBible[];
}

/** An item looked up: each of its slides as it is reported, with what goes with it. */
interface Found {
  asked: string;
  slides: { reported: string; with: Pick<PublicSlide, 'translations' | 'lang' | 'places'> }[];
}

/** A session's look-up under way: of which item, as it was (two may be alike), and its work, a piece each turn. */
interface LookUp {
  itemId: string;
  asked: string;
  work: Iterator<void>;
  timer: unknown;
}

/** Nothing is found: said, so that the guest's page does not wait for it (`awaitsVerses`, watchReading.ts). */
const NONE: Pick<PublicSlide, 'translations'> = { translations: [] };

/** What tells one slide from another as it is reported: its text and its verses. */
const reportedAs = (slide: Pick<PublicSlide, 'text' | 'verses'>) => JSON.stringify([slide.text, slide.verses?.map(({ n, t }) => [n, t])]);
/** A slide of an item as its presenting window reports it, cut where it is too long. */
const wouldReport = (runs: BibleSlide) => reportedAs(toPublicSlide({ kind: 'bible', text: bibleSlideText(runs), verses: runs, image: null, credits: null }, resolveTheme('', null)));

export class LiveBible {
  /** By item, the newest last. */
  private found = new Map<string, Found>();
  /** By session; one that another has taken the place of goes no further. */
  private waiting = new Map<string, LookUp>();
  /** By a text's hash, so never out of date: whether it is a Bible that goes its own way, asked once. */
  private ownWays = new Map<string, boolean>();

  /** The new features of each showing (live-features.ts). */
  private features: ShowingFeatures;

  constructor(
    private store: LiveStore,
    private viewers: () => OutputViewers,
    /** Runs `fn` after `ms`, in the organisation's queue (LiveHub's `later`). */
    private later: (fn: () => void, ms: number) => unknown,
    private log: Log,
    private orgId: string | null,
    ask?: AskFeatures,
  ) {
    this.features = new ShowingFeatures(store, ask, later, (e) => this.failed(e, 'live-features-failed'));
  }

  /** What a public output is sent of a session now: its slide, with the verses that go with it if they are looked up. */
  event(row: SessionRow | undefined): WatchEvent {
    const sent = slideEvent(row);
    if (sent.type !== 'slide') return sent;
    const event = featureOn(row, 'slideshowTranslations') ? sent : { ...sent, slide: withoutOriginals(sent.slide) };
    if (event.slide.kind !== 'bible') return event;
    const more = this.quietly(() => this.goesWith(row!, event.slide));
    return more ? { ...event, slide: { ...event.slide, ...more } } : event;
  }

  /** The showing's new features are kept, and its guests are sent the slide again where they change it. */
  private settled(sessionId: string, save: () => void): void {
    const now = () => this.event(sessionRow(this.store, sessionId));
    const before = JSON.stringify(now());
    save();
    const event = now();
    if (JSON.stringify(event) !== before) for (const w of this.guests(sessionId)) w.viewer.send(event);
  }

  /** After the session's slide has gone out: asks for its new features, and looks its verses up, if it is a Bible's and a guest is there to read them. */
  follow(sessionId: string): void {
    this.features.settle(sessionId, (save) => this.settled(sessionId, save));
    this.quietly(() => {
      const due = this.due(sessionId);
      const now = this.waiting.get(sessionId);
      if (!due || (now?.itemId === due.itemId && now.asked === due.asked)) return;
      const lookUp: LookUp = { itemId: due.itemId, asked: due.asked, work: this.lookUp(sessionId), timer: null };
      this.waiting.set(sessionId, lookUp);
      this.nextTurn(sessionId, lookUp);
    });
  }

  /** In a turn of its own: what is sent leaves only when the work at hand is done, and a slide shown meanwhile goes before the rest of it. */
  private nextTurn(sessionId: string, lookUp: LookUp): void {
    lookUp.timer = this.later(() => {
      if (this.waiting.get(sessionId) !== lookUp) return;
      const more = this.quietly(() => !lookUp.work.next().done);
      if (more) this.nextTurn(sessionId, lookUp);
      else this.waiting.delete(sessionId);
    }, 0);
  }

  /** Stops the timers: the database is about to close. */
  dispose(): void {
    for (const { timer } of this.waiting.values()) clearTimeout(timer as ReturnType<typeof setTimeout>);
    this.waiting.clear();
  }

  private quietly<T>(fn: () => T): T | undefined {
    try {
      return fn();
    } catch (e) {
      this.failed(e);
      return undefined; // the slide goes on as it is
    }
  }

  /** In the log by its kind and its place in the code alone (safe-error.ts): an error's own text may quote a verse. */
  private failed(e: unknown, event = 'live-bible-failed'): void {
    try {
      this.log({ event, orgId: this.orgId, ...safeError(e) });
    } catch {
      // No line then.
    }
  }

  /** The public outputs a session sends to that someone follows. */
  private guests(sessionId: string) {
    const bound = this.store.query('SELECT display_id FROM live_bindings WHERE session_id = ?', [sessionId]) as { display_id: string }[];
    return bound.flatMap((b) => this.viewers().of(b.display_id)).filter((w) => !w.screen);
  }

  /** The item the session shows a slide of, when it is not looked up as it is now. */
  private due(sessionId: string): { itemId: string; what: Asked; asked: string } | null {
    const row = sessionRow(this.store, sessionId);
    if (!row || slideOf(row)?.kind !== 'bible' || !this.guests(sessionId).length) return null;
    const { itemId } = pointerOf(row);
    const what = this.ask(row);
    const asked = JSON.stringify(what);
    return itemId !== null && what && what !== 'nothing' && this.found.get(itemId)?.asked !== asked ? { itemId, what, asked } : null;
  }

  private *lookUp(sessionId: string): Generator<void, void> {
    const due = this.due(sessionId); // it may show another slide by now
    if (!due) return;
    const slides = yield* this.slidesOf(due.what);
    this.found.delete(due.itemId);
    this.found.set(due.itemId, { asked: due.asked, slides });
    for (const oldest of [...this.found.keys()].slice(0, -KEPT)) this.found.delete(oldest);
    const event = this.event(sessionRow(this.store, sessionId));
    if (event.type !== 'slide' || (!event.slide.translations && !event.slide.lang && !event.slide.places)) return;
    for (const w of this.guests(sessionId)) w.viewer.send(event);
  }

  /** What a slide is sent with; undefined while it is still to be looked up, and where no Bible is chosen. */
  private goesWith(row: SessionRow, slide: PublicSlide): Found['slides'][number]['with'] | undefined {
    const { itemId, partIndex } = pointerOf(row);
    const asked = this.ask(row);
    if (!asked) return undefined;
    if (asked === 'nothing' || itemId === null) return NONE;
    const found = this.found.get(itemId);
    if (found?.asked !== JSON.stringify(asked)) return undefined;
    const part = found.slides[partIndex];
    return part?.reported === reportedAs(slide) ? part.with : NONE;
  }

  /** What there is to look up for the item a session shows: null where no Bible is chosen, 'nothing' where it is no Bible item of its presentation's (yet). */
  private ask(row: SessionRow): Asked | 'nothing' | null {
    const settings = this.store.query('SELECT id, value FROM org_settings WHERE id IN (?, ?, ?)', [WATCH_BIBLES_SETTING, SONG_LANGUAGE_SETTING, TRANSLATION_LANGUAGES_SETTING]) as {
      id: string;
      value: string;
    }[];
    const wanted = watchBibles(settings.find((s) => s.id === WATCH_BIBLES_SETTING)?.value);
    if (!wanted.size) return null;
    const { original, translated } = songLanguages(settings.map((s) => [s.id, s.value]));
    if (!translated.length) return null; // a guest has no languages to choose between (LIVE-R80)
    const [item] = this.store.query(`SELECT title, source_id AS sourceId, content FROM presentation_items WHERE id = ? AND presentation_id = ? AND type = 'bible'`, [
      pointerOf(row).itemId,
      row.presentation_id,
    ]) as { title: string; sourceId: string; content: string | null }[];
    if (!item?.content) return 'nothing';
    const stored = this.store.query('SELECT id, content_hash AS hash, abbreviation, language FROM bibles ORDER BY id') as { id: string; hash: string; abbreviation: string; language: string | null }[];
    const bibles = stored.map(({ id, hash, abbreviation, language }) => ({ id, hash, abbreviation, lang: bibleLanguage(language) ?? [...wanted].find(([, b]) => b === id)?.[0] ?? null }));
    const chosen = [original, ...translated].flatMap((lang) => {
      const bible = bibles.find((b) => b.id === wanted.get(lang));
      return bible ? [{ lang, bible }] : [];
    });
    return chosen.length ? { item: { ...item, content: item.content }, chosen, bibles } : null;
  }

  /** Every slide of the item with its verses in the chosen Bibles; a Bible that does not read is left out, and the rest go on. */
  private *slidesOf({ item, chosen, bibles }: Asked): Generator<void, Found['slides']> {
    const content = bibleItemContent(item.content);
    const passage = content && passageOf(content);
    if (!passage) return [];
    const texts = new Map(bibles.map((b) => [b.id, this.textOf(b.hash)]));
    // 2.0's items name the Bible they are from, and one removed or changed since has no answer. 1.x's do not: each is tried.
    const may = content.translation === '' ? bibles : bibles.filter((b) => b.id === item.sourceId);
    const from = (find: (text: BibleText) => VerseRef[] | null) => (bible: StoredBible) => {
      const refs = this.quietly(() => find(texts.get(bible.id)!));
      return refs ? [{ bible, refs }] : [];
    };
    const sources = may.flatMap(from((text) => passageAt(passage, item.title, text)));
    // Its place, in both languages it may be named in; a title of someone's own stays as it is on the screen.
    const places = allAlike(sources.map(({ refs }) => ({ sv: placeOf(refs, 'sv', content.translation), en: placeOf(refs, 'en', content.translation) })));
    if (!sources.length) {
      // No Bible has it where the title says: each is searched from end to end, one a turn.
      for (const bible of may) {
        yield;
        sources.push(...from((text) => passageIn(passage, text))(bible));
      }
      yield;
    }
    const lang = allAlike(sources.map((s) => s.bible.lang));
    const inTheirs = chosen.flatMap(({ lang: to, bible }) => {
      if (sources.some((s) => s.bible.hash === bible.hash || s.bible.lang === to)) return []; // what the guest reads already
      const guest = { text: texts.get(bible.id)!, lang: to, abbreviation: bible.abbreviation };
      const answers = this.quietly(() => {
        for (const b of [bible, ...sources.map((s) => s.bible)]) this.ownWays.set(b.hash, texts.get(b.id)!.goesItsOwnWay());
        return sources.map((s) => guestSlides(passage, texts.get(s.bible.id)!, s.refs, guest));
      });
      return answers?.length ? [agreed(passage, answers)] : [];
    });
    return content.slides.map((runs, i) => {
      const translations = fitTranslations(inTheirs.flatMap((slides) => slides[i] ?? []));
      // Without its language either, that there are none is said, or the page would wait for them.
      return { reported: wouldReport(runs), with: { ...(translations.length || !lang ? { translations } : {}), ...(lang ? { lang } : {}), ...(places ? { places } : {}) } };
    });
  }

  private textOf(hash: string): BibleText {
    return storedText(this.store, hash, this.ownWays.get(hash));
  }
}

function storedText(store: LiveStore, hash: string, ownWay?: boolean): BibleText {
  const rows = <T>(sql: string, ...more: string[]) => store.query(sql, [hash, ...more]) as T[];
  return new BibleText(
    rows<{ book: string }>('SELECT book FROM bible_texts WHERE hash = ? ORDER BY sort').map((r) => r.book),
    (book) => rows<{ chunk: string }>('SELECT chunk FROM bible_texts WHERE hash = ? AND book = ?', book)[0]?.chunk ?? null,
    (json) => rows<{ book: string }>('SELECT book FROM bible_texts WHERE hash = ? AND instr(chunk, ?) > 0 ORDER BY sort', json).map((r) => r.book),
    ownWay,
  );
}

/** The texts of the organisation's Bibles, by hash, that no guest is shown as they go their own way: for who chooses among them. */
export function ownWayTexts(store: LiveStore): string[] {
  const hashes = (store.query('SELECT DISTINCT content_hash AS hash FROM bibles ORDER BY hash') as { hash: string }[]).map((b) => b.hash);
  return hashes.filter((hash) => storedText(store, hash).goesItsOwnWay());
}

const pointerOf = (row: SessionRow) => JSON.parse(row.pointer) as LiveOwnState['pointer'];

/** What all of them are; null where they are not the same, or there are none. */
function allAlike<T>(list: readonly T[]): T | null {
  const [first] = list;
  return first !== undefined && list.every((x) => JSON.stringify(x) === JSON.stringify(first)) ? first : null;
}

/** An item that may be from several Bibles: for each slide, what they all lead to. */
const agreed = (passage: Passage, answers: (PublicTranslation | null)[][]) => passage.slides.map((_, i) => allAlike(answers.map((a) => a[i] ?? null)));
