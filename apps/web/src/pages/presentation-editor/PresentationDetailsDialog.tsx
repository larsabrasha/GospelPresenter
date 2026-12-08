import { FIELD_RULES } from '@gp/core';
import { useState } from 'react';
import { t } from '../../i18n.ts';
import { AppButton } from '../../ui/AppButton.tsx';
import { CAPTION } from '../../ui/Group.tsx';
import { GROUP, Sheet } from '../../ui/Sheet.tsx';
import { withMaxChars } from '../../ui/maxChars.ts';
import { FloatingInput } from '../../ui/Floating.tsx';

/** What the dialog edits; empty strings are cleared fields. */
export interface PresentationDetails {
  name: string;
  description: string;
}

/** The fields as the mutators take them: an empty one is null. */
export function detailsArgs(d: PresentationDetails) {
  return {
    name: d.name.trim(),
    description: d.description.trim() || null,
  };
}

/** A field in a card's row, without a box of its own: the card is its box, as Calendar's fields. */
const BARE = 'w-full min-w-0 bg-transparent outline-none placeholder:text-stone-400 dark:placeholder:text-stone-500';
/**
 * Skapa presentation's details (Components/Presentations/PresentationDetailsDialog.razor), as Calendar's "Ny
 * händelse" (Lars, 2026-11-05: the boxes and pills before were a mix): ✕ (or ‹) and Skapa at the top, the name, and the
 * description. No date, time or place (Lars, 2026-12-07): those are an event's, and this is Bara en presentation, the
 * one without an event; a date given later in its info sheet makes the event. Enter in
 * the name saves; `onSave` resolves when the dialog may close, with Skapar on the button until then. A presentation
 * there is changed in its info sheet (InfoEdit; Lars, 2026-11-29), its theme too.
 */
export function PresentationDetailsDialog({
  initial,
  onSave,
  onClose,
  onBack,
}: {
  initial: PresentationDetails;
  onSave: (d: PresentationDetails) => Promise<void> | void;
  onClose: () => void;
  /** The step before (the templates, Ny händelse): ‹ goes back to it rather than ✕ closing. */
  onBack?: () => void;
}) {
  const title = t('presentations.createTitle');
  const saveText = t('common.create');
  const savingText = t('common.creating');
  const [d, setD] = useState(initial);
  const [saving, setSaving] = useState(false);
    const set = (field: keyof PresentationDetails) => (e: { target: { value: string } }) => setD((was) => ({ ...was, [field]: e.target.value }));
  const save = async () => {
    if (saving || !d.name.trim()) return;
    setSaving(true);
    try {
      await onSave(d);
    } finally {
      setSaving(false);
    }
  };
  return (
    // A sheet, as Ny händelse's second step: ‹ back to what it was opened from, or ✕, and Skapa at the right (Lars,
    // 2026-12-07: grey under white groups, as the other sheets).
    <Sheet
      title={title}
      back={!!onBack}
      onClose={onBack ?? onClose}
      trailing={
        <AppButton disabled={saving || !d.name.trim()} className="h-9 touch:h-10 px-4" onClick={() => void save()}>
          {saving ? savingText : saveText}
        </AppButton>
      }
    >
      {/* Each field's name in it, moving up as it is filled, as the song's card has (Lars, 2026-11-25: filled in,
          nothing said what "Kyrksalen" was). */}
      <div className={GROUP}>
        <FloatingInput
          bare
          label={t('presentation.name')}
          // The name first, ready to type over, and Enter saves.
          // eslint-disable-next-line jsx-a11y/no-autofocus -- the sheet is for this
          autoFocus
          value={d.name}
          maxChars={FIELD_RULES.name.max}
          onFocus={(e) => e.currentTarget.select()}
          onChange={set('name')}
          onKeyDown={(e) => {
            if (e.key !== 'Enter') return;
            e.preventDefault();
            void save();
          }}
        />
      </div>
      <div className="space-y-1.5">
        <p className={CAPTION}>{t('presentation.description')}</p>
        <div className={GROUP}>
          <textarea
            aria-label={t('presentation.description')}
            placeholder={t('presentation.description')}
            rows={4}
            // As tall as its text, from four lines to sixteen (or half the window), then it scrolls (Lars, 2026-11-25:
            // a service's whole order is written here). Where the browser does not size it itself, four lines.
            className={`${BARE} block px-4 py-3 text-sm resize-none [field-sizing:content] min-h-[calc(4lh+1.5rem)] max-h-[min(50vh,calc(16lh+1.5rem))] overflow-y-auto`}
            value={d.description}
            onChange={withMaxChars(FIELD_RULES.description.max, set('description'))}
          />
        </div>
      </div>
    </Sheet>
  );
}
