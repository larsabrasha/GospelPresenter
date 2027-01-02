import type { NewFeatureName, PublicSlide, PublicTranslation } from '@gp/core';
import { sessionRow, type LiveStore, type SessionRow } from './live-tables.ts';

// The new features in a showing (docs/new-features.md, "In the middle of a showing"): a session that shows one
// presentation keeps the answer it began with, on its row, so a feature turned on or off, or whose start time comes,
// changes nothing for those who follow it, nor does a server that starts again or an object that has slept. The next
// presentation, or session, asks anew.

/** Which new features are on in the organisation now: `Accounts.newFeaturesFor`, asked for each showing. */
export type AskFeatures = () => Promise<ReadonlySet<NewFeatureName>>;

/** Whether a new feature is on in the showing; off until its answer has come. */
export const featureOn = (row: SessionRow | undefined, name: NewFeatureName): boolean => !!row?.features && (JSON.parse(row.features) as string[]).includes(name);

export class ShowingFeatures {
  /** The showings asked for whose answer has not come. */
  private asking = new Set<string>();

  constructor(
    private store: LiveStore,
    /** Absent: every one is off. */
    private ask: AskFeatures | undefined,
    /** Runs `fn` after `ms`, in the organisation's queue (LiveHub's `later`). */
    private later: (fn: () => void, ms: number) => unknown,
    private failed: (e: unknown) => void,
  ) {}

  /** Asks for a showing that has no answer, and hands what came to `keep`, in the queue. Nothing waits for it, and one that fails is asked again at the next slide or guest. */
  settle(sessionId: string, keep: (save: () => void) => void): void {
    const row = sessionRow(this.store, sessionId);
    if (!this.ask || !row?.presentation_id || row.features !== null) return;
    const showing = JSON.stringify([sessionId, row.opened_at]);
    if (this.asking.has(showing)) return;
    this.asking.add(showing);
    this.ask().then(
      (on) =>
        this.later(() => {
          this.asking.delete(showing);
          // `opened_at`: not the showing after it, which has asked for itself.
          keep(() => this.store.query('UPDATE live_sessions SET features = ? WHERE id = ? AND opened_at = ? AND features IS NULL', [JSON.stringify([...on]), sessionId, row.opened_at]));
        }, 0),
      (e: unknown) => {
        this.asking.delete(showing);
        this.failed(e);
      },
    );
  }
}

/** Where every line is as it was written: nothing is translated, and it is there to say so. */
const allOriginal = ({ text, originalLines }: PublicTranslation) => text.split('\n').every((_, i) => originalLines?.includes(i));

/**
 * A slide as it was sent before `slideshowTranslations`: nothing is said of what is not translated. Translations
 * someone has made stay, as a feature that is off hides the way in and never what has been made.
 */
export function withoutOriginals(slide: PublicSlide): PublicSlide {
  const out = { ...slide };
  for (const key of ['translations', 'overlayTranslations'] as const) {
    const made = out[key]?.filter((t) => !allOriginal(t));
    if (made?.length) out[key] = made;
    else delete out[key];
  }
  return out;
}
