import { fitTranslations, SONG_LANGUAGE_SETTING, songLanguages, TRANSLATION_LANGUAGES_SETTING, type PublicTranslation, type Slide } from '@gp/core';
import type { ReadDb } from '../db/share.ts';
import { slideTranslations } from '../db/views.ts';

/** The longest a report waits for the translations of its slide: about what nobody sees, and far more than they take to read. */
const TRANSLATIONS_WAIT_MS = 150;

/**
 * A shown song's text in the organisation's other languages (LIVE-R81), for the owner's reports: read beside the slide
 * and sent with it, but never holding it back, whether they are slow, never come or cannot be read.
 */
export class SlideTranslations {
  /** Whether the organisation has chosen any language: yes until that is known. Without one nothing is read for a slide. */
  private translates = true;
  /** When what waits now goes out at the latest, shared by the reports that come meanwhile: slides changed quickly never put it off. */
  private due: Promise<null> | null = null;
  /** The translations read last, and of what: where the same slide is told again and they are slow, they are still its own. */
  private last: { key: string; text: string; list: PublicTranslation[] } | null = null;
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
   * Has `send` report `slide` with its translations; null, or what is no song, has none. Where they take longer than
   * TRANSLATIONS_WAIT_MS it is reported without, and again once they are there. Nothing is sent once `latest` says that
   * another report has taken this one's place, so translations never come to another slide than theirs.
   */
  async report(slide: Slide | null, latest: () => boolean, send: (translations: PublicTranslation[]) => void): Promise<void> {
    if (!this.translates || slide?.kind !== 'song' || slide.custom) return send([]);
    const { key, text } = slide;
    const read = slideTranslations(this.db, slide).then(
      (list) => fitTranslations(list),
      () => [],
    );
    void read.then((list) => (this.last = { key, text, list }));
    const soon = await Promise.race([read, this.untilDue()]);
    if (!latest()) return;
    this.due = null;
    const sent = soon ?? (this.last?.key === key && this.last.text === text ? this.last.list : []);
    send(sent);
    if (soon) return;
    const late = await read;
    if (latest() && JSON.stringify(late) !== JSON.stringify(sent)) send(late);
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
