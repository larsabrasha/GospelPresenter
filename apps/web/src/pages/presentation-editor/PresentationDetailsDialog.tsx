import { FIELD_RULES } from '@gp/core';
import { useState } from 'react';
import { t } from '../../i18n.ts';
import { AppButton } from '../../ui/AppButton.tsx';
import { Dialog } from '../../ui/Dialog.tsx';
import { Group, GROUP_ROW } from '../../ui/Group.tsx';
import { CheckIcon, CloseIcon } from '../../ui/icons.tsx';
import { withMaxChars } from '../../ui/maxChars.ts';
import { FloatingInput } from '../../ui/Floating.tsx';

/** What the dialog edits; empty strings are cleared fields. */
export interface PresentationDetails {
  name: string;
  date: string;
  time: string;
  location: string;
  description: string;
}

/** The fields as the mutators take them: an empty one is null. */
export function detailsArgs(d: PresentationDetails) {
  return {
    name: d.name.trim(),
    eventDate: d.date || null,
    time: d.time || null,
    location: d.location.trim() || null,
    description: d.description.trim() || null,
  };
}

/** The sheet's round ✕ and ✓. */
const ROUND = 'size-11 rounded-full flex items-center justify-center cursor-pointer';
/** A field in a card's row, without a box of its own: the card is its box, as Calendar's fields. */
const BARE = 'w-full min-w-0 bg-transparent outline-none placeholder:text-stone-400 dark:placeholder:text-stone-500';
/** A date's or a time's value at the right of its row, in a grey pill, as Calendar shows one. */
const PILL = 'h-9 px-3 rounded-lg bg-raised dark:bg-raised-2 tabular-nums outline-none focus:ring-2 focus:ring-sky-500 dark:scheme-dark';

/**
 * Skapa presentation's details (Components/Presentations/PresentationDetailsDialog.razor), as Calendar's "Ny
 * händelse" (Lars, 2026-11-05: the boxes and pills before were a mix): Avbryt and Skapa at the top, the name and the
 * place in one card, the date and the time in one with their values at the right, and the description last. Enter in
 * the name saves; `onSave` resolves when the dialog may close, with Skapar on the button until then. A presentation
 * there is changed in its info sheet (InfoEdit; Lars, 2026-11-29), its theme too.
 */
export function PresentationDetailsDialog({
  initial,
  onSave,
  onClose,
}: {
  initial: PresentationDetails;
  onSave: (d: PresentationDetails) => Promise<void> | void;
  onClose: () => void;
}) {
  const title = t('presentations.createTitle');
  const saveText = t('common.create');
  const savingText = t('common.creating');
  const cancelText = t('common.cancel');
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
    <Dialog title={title} onClose={onClose} maxWidthClass="max-w-lg" hideTitle>
      <div className="-m-3 flex flex-col">
        <div className="grid grid-cols-[1fr_auto_1fr] items-center h-16 px-4">
          {/* ✕ and ✓, round, as iOS 27's sheets have them (Lars, 2026-11-05: no words); the words are their names. */}
          <AppButton variant="plain" aria-label={cancelText} title={cancelText} className={`justify-self-start ${ROUND} bg-raised dark:bg-raised-2 hover:bg-stone-200 dark:hover:bg-white/15`} onClick={onClose}>
            <CloseIcon className="size-5" />
          </AppButton>
          <p aria-hidden="true" className="font-semibold text-[17px] truncate">
            {title}
          </p>
          <AppButton
            variant="plain"
            aria-label={saving && savingText ? savingText : saveText}
            title={saveText}
            disabled={saving || !d.name.trim()}
            className={`justify-self-end ${ROUND} bg-sky-500 hover:bg-sky-600 text-white disabled:bg-raised dark:disabled:bg-raised-2 disabled:text-stone-400 dark:disabled:text-stone-500 disabled:cursor-default`}
            onClick={() => void save()}
          >
            <CheckIcon className="size-5" />
          </AppButton>
        </div>
        <div className="bg-ground px-4 pt-2 pb-5 space-y-5 rounded-b-2xl">
          {/* Each field's name in it, moving up as it is filled, as the song's card has (Lars, 2026-11-25: filled in,
              nothing said what "Kyrksalen" was). */}
          <Group>
            <FloatingInput
              bare
              label={t('presentation.name')}
              // The name first, ready to type over, and Enter saves.
              // eslint-disable-next-line jsx-a11y/no-autofocus -- the dialog is for this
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
            <FloatingInput bare label={t('presentation.location')} value={d.location} maxChars={FIELD_RULES.location.max} onChange={set('location')} />
          </Group>
          <Group>
            <label className={GROUP_ROW}>
              <span>{t('presentation.date')}</span>
              <input type="date" aria-label={t('presentation.date')} className={PILL} value={d.date} onChange={set('date')} />
            </label>
            <label className={GROUP_ROW}>
              <span>{t('presentation.time')}</span>
              <input type="time" aria-label={t('presentation.time')} className={PILL} value={d.time} onChange={set('time')} />
            </label>
          </Group>
          <Group title={t('presentation.description')}>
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
          </Group>
        </div>
      </div>
    </Dialog>
  );
}
