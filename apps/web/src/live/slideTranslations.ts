import {
  customPageTexts,
  fitShownTranslations,
  SONG_LANGUAGE_SETTING,
  songLanguages,
  TRANSLATION_LANGUAGES_SETTING,
  type CustomPage,
  type PublicTranslation,
  type ShownTranslations,
  type Slide,
} from '@gp/core';
import type { ReadDb } from '../db/share.ts';
import { pageTranslations, slideTranslations } from '../db/views.ts';

/** The longest a report waits for the translations of what it shows: about what nobody sees, and far more than they take to read. */
const TRANSLATIONS_WAIT_MS = 150;

/** What is shown: the slide, of the item, and the overlay over it. */
export interface ShownTexts {
  itemId: string | null;
  slide: Slide | null;
  overlayId: string | null;
  overlay: CustomPage | null;
}

/** A list of translations being read: `list` has it once `done`. */
interface Read {
  done: Promise<void>;
  list: () => PublicTranslation[] | undefined;
}
const NOTHING: Read = { done: Promise.resolve(), list: () => undefined };

/** The translations read last, and of what: where the same text is told again and they are slow, they are still its own. */
class LastRead {
  private last: { of: string; list: PublicTranslation[] | undefined } | null = null;

  /** Reads the translations of `text` with `read`; where they cannot be read nothing is known of them. */
  start<T>(text: T, read: (text: T) => Promise<PublicTranslation[]>): Read {
    const of = JSON.stringify(text);
    let own: { list: PublicTranslation[] | undefined } | null = null;
    const done = read(text)
      .catch(() => undefined)
      .then((list) => {
        own = { list };
        this.last = { of, list };
      });
    return { done, list: () => (own ?? (this.last?.of === of ? this.last : null))?.list };
  }
}

/**
 * The texts shown in the organisation's other languages, a song's (LIVE-R81), a slideshow's page's and the overlay's
 * (LIVE-R85), for the owner's reports: read beside the slide and sent with it, but never holding it back, whether they
 * are slow, never come or cannot be read.
 */
export class SlideTranslations {
  /** Whether the organisation has chosen any language: yes until that is known. Without one nothing is read for a slide. */
  private translates = true;
  /** When what waits now goes out at the latest, shared by the reports that come meanwhile: slides changed quickly never put it off. */
  private due: Promise<null> | null = null;
  private readonly slides = new LastRead();
  private readonly overlays = new LastRead();
  private readonly db: ReadDb;

  constructor(db: ReadDb) {
    this.db = db;
  }

  /** Reads whether there are languages; `chosen` when there are now and were not before. */
  async readLanguages(chosen: () => void): Promise<void> {
    try {
      const rows = await this.db.query<{ id: string; value: string }>('SELECT id, value FROM org_settings WHERE id IN (?, ?)', [SONG_LANGUAGE_SETTING, TRANSLATION_LANGUAGES_SETTING]);
      const before = this.translates;
      this.translates = songLanguages(rows.map((r) => [r.id, r.value])).translated.length > 0;
      if (this.translates && !before) chosen();
    } catch {
      // Not known: as before, and the translations themselves say.
    }
  }

  /**
   * Has `send` report what is `shown` with its translations; null, nothing for the public outputs, has none. Where they
   * take longer than TRANSLATIONS_WAIT_MS it is reported without, and again once they are there. Nothing is sent once
   * `latest` says that another report has taken this one's place, so translations never come to another slide than theirs.
   */
  async report(shown: ShownTexts | null, latest: () => boolean, send: (translations: ShownTranslations) => void): Promise<void> {
    const slide = (shown && this.translates && this.readSlide(shown)) || NOTHING;
    const overlay = (shown && this.translates && this.readOverlay(shown)) || NOTHING;
    if (slide === NOTHING && overlay === NOTHING) return send({});
    const now = () => fitShownTranslations({ translations: slide.list(), overlayTranslations: overlay.list() });
    const soon = await Promise.race([Promise.all([slide.done, overlay.done]), this.untilDue()]);
    if (!latest()) return;
    this.due = null;
    let sent = now();
    send(sent);
    if (soon) return;
    // Each as it comes: one that never does holds back neither the slide nor the other.
    const late = () => {
      const more = now();
      if (latest() && JSON.stringify(more) !== JSON.stringify(sent)) send((sent = more));
    };
    await Promise.all([slide.done.then(late), overlay.done.then(late)]);
  }

  /** A song's part, or a slideshow's page; a PDF's page is a picture there, without its texts. */
  private readSlide({ slide, itemId }: ShownTexts): Read | null {
    if (slide?.kind !== 'song') return null;
    if (!slide.custom) return this.slides.start({ key: slide.key, text: slide.text }, (of) => slideTranslations(this.db, of));
    return this.slides.start({ itemId, texts: customPageTexts(slide.custom) }, (of) => pageTranslations(this.db, of));
  }

  private readOverlay({ overlay, overlayId }: ShownTexts): Read | null {
    const texts = overlay ? customPageTexts(overlay) : [];
    return texts.length ? this.overlays.start({ overlayId, texts }, (of) => pageTranslations(this.db, of)) : null;
  }

  private untilDue(): Promise<null> {
    if (this.due) return this.due;
    const due = new Promise<null>((resolve) => setTimeout(() => resolve(null), TRANSLATIONS_WAIT_MS));
    void due.then(() => {
      if (this.due === due) this.due = null;
    });
    return (this.due = due);
  }
}
