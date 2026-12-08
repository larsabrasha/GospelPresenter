import { EVENT_LIMITS, FIELD_RULES, type FieldEntry } from '@gp/core';
import { useRef, useState, type ReactNode } from 'react';
import { useDataReading, useDb } from '../../db/react.tsx';
import { t } from '../../i18n.ts';
import { newId } from '../../ids.ts';
import { AppButton } from '../../ui/AppButton.tsx';
import { AutoSaveField, useTrySave } from '../../ui/AutoSave.tsx';
import { CAPTION, Group } from '../../ui/Group.tsx';
import { PlusIcon } from '../../ui/icons.tsx';
import { withMaxChars } from '../../ui/maxChars.ts';
import { MoreMenu } from '../../ui/MoreMenu.tsx';
import { NameDialog } from '../../ui/NameDialog.tsx';
import { CalendarPill } from './CalendarPill.tsx';
import { eventSuggestions, usePeople, type EventField, type EventPage as Page } from './data.ts';
import { EventRooms } from './EventRooms.tsx';
import { EventWhenRows, useEventSave } from './EventWhen.tsx';
import { FieldEntries } from './FieldEntries.tsx';
import { RentalGroup } from './Rentals.tsx';
import { VisibilityPill } from './VisibilityPill.tsx';

// An event's fields (docs/planning.md), in its presentation's info sheet (Lars, 2026-11-29: what is edited there is
// the event): its title, when and where, the description, the note for those in the church only, and who does what.
// The event's page has its title, when and where in its header instead (EventHeader), and the rest here (EventBody).
// Who may see it outside the church is a pill (VisibilityPill), and so is its calendar (CalendarPill); `pill` puts them
// over the form, where there is no header of the event's. Uthyrning, an experiment, has a group of its own after the note (Rentals.tsx). Every field
// saves as it is changed.

/** A card whose rows may open a list over it (FieldEntries): CARD without its overflow-hidden. */
const OPEN_CARD = 'bg-surface rounded-xl border-[0.5px] border-separator flex flex-col [&>*+*]:border-t-[0.5px] [&>*+*]:border-separator';

export function EventForm({ page, pill = false, children }: { page: Page; pill?: boolean; children?: ReactNode }) {
  const save = useEventSave(page.id);
  return (
    <>
      {pill && (
        <div className="flex flex-wrap justify-end gap-2">
          <CalendarPill eventId={page.id} calendarId={page.calendarId} />
          <VisibilityPill eventId={page.id} visibility={page.visibility} />
        </div>
      )}
      <Group title={page.isTemplate ? t('event.template') : undefined}>
        <AutoSaveField bare label={t('event.title')} showLabel value={page.title} maxChars={EVENT_LIMITS.title} onSave={(v) => save({ title: v })} />
        <EventWhenRows page={page} />
        {/* The church's rooms, then the place as written: somewhere else, or a word to add (Lars, 2026-11-29). */}
        <EventRooms page={page} />
        <PlaceField page={page} />
      </Group>
      <EventBody page={page}>{children}</EventBody>
    </>
  );
}

/** The place as written: "Annan plats" beside the church's rooms, "Plats" where it has none taken. */
export function PlaceField({ page }: { page: Page }) {
  const save = useEventSave(page.id);
  return <AutoSaveField bare label={page.rooms.length ? t('event.otherPlace') : t('event.place')} showLabel value={page.place ?? ''} maxChars={FIELD_RULES.location.max} onSave={(v) => save({ place: v })} />;
}

/**
 * What is written about the event, under its title and when and where: the description and the note first, what a
 * rental has only (Lars, 2026-12-02), then a rental's renter, who does what, and `children` (the page's Program).
 */
export function EventBody({ page, children }: { page: Page; children?: ReactNode }) {
  const save = useEventSave(page.id);
  return (
    <>
      <Group title={t('event.description')}>
        <AutoSaveField bare multiline rows={3} label={t('event.description')} value={page.description ?? ''} maxChars={5000} onSave={(v) => save({ description: v })} />
      </Group>
      <Group title={t('event.note')} footer={t('event.noteHint')}>
        <AutoSaveField bare multiline rows={2} label={t('event.note')} value={page.note ?? ''} maxChars={EVENT_LIMITS.note} onSave={(v) => save({ note: v })} />
      </Group>
      <RentalGroup page={page} />
      <Fields page={page} />
      {children}
    </>
  );
}

/** Vem gör vad: a row per field, its name and what is in it, and Lägg till uppgift; in a presentation's info sheet too. */
function Fields({ page }: { page: Page }) {
  const db = useDb();
  const trySave = useTrySave();
  const people = usePeople();
  const suggestions = useDataReading(eventSuggestions, [], ['events', 'event_fields']);
  const [renaming, setRenaming] = useState<EventField | null>(null);
  // The new row's name while it is typed (null: no new row); Escape closes it unsaved, the blur that follows skipped.
  const [adding, setAdding] = useState<string | null>(null);
  const escaped = useRef(false);
  const add = (name: string) => {
    const n = name.trim().slice(0, EVENT_LIMITS.fieldName);
    setAdding(null);
    if (n) void trySave(db.mutate('addEventField', { id: newId(), eventId: page.id, name: n }));
  };
  const setEntries = (f: EventField, entries: FieldEntry[]) => void trySave(db.mutate('updateEventField', { id: f.id, entries }));
  const full = page.fields.length >= EVENT_LIMITS.fieldsPerEvent;
  return (
    <section aria-label={t('event.who')} className="space-y-1.5">
      <h2 className={CAPTION}>{t('event.who')}</h2>
      <div className={OPEN_CARD}>
        {page.fields.map((f, i) => (
          <div key={f.id} className="flex items-center gap-3 pl-4 pr-1 min-h-11">
            <span className="w-28 sm:w-36 shrink-0 text-row text-stone-500 dark:text-stone-400 truncate" title={f.name}>
              {f.name}
            </span>
            <FieldEntries label={f.name} entries={f.entries} people={people} texts={suggestions?.texts[f.name] ?? []} onChange={(e) => setEntries(f, e)} />
            <MoreMenu
              name={f.name}
              choices={[
                { label: t('event.renameField'), onChoose: () => setRenaming(f) },
                { label: t('event.moveUp'), disabled: i === 0, onChoose: () => void trySave(db.mutate('moveEventField', { id: f.id, to: i - 1 })) },
                { label: t('event.moveDown'), disabled: i === page.fields.length - 1, onChoose: () => void trySave(db.mutate('moveEventField', { id: f.id, to: i + 1 })) },
                { label: t('event.removeField', { name: f.name }), danger: true, onChoose: () => void trySave(db.mutate('removeEventField', { id: f.id })) },
              ]}
            />
          </div>
        ))}
        {/* Lägg till medverkande, a link (Lars, 2026-12-07, variant 1 of a mockup): a new row above it, its name typed where
            the others' stand; Enter or leaving it adds it, empty or Escape takes it away, and the link stays under it. */}
        {adding !== null && (
          <div className="flex items-center gap-3 pl-4 pr-1 min-h-11 bg-sky-500/10">
            <input
              // eslint-disable-next-line jsx-a11y/no-autofocus -- the link was pressed for this
              autoFocus
              aria-label={t('event.fieldName')}
              list={`names-${page.id}`}
              value={adding}
              onChange={withMaxChars(EVENT_LIMITS.fieldName, (e) => setAdding(e.target.value))}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  add(adding);
                } else if (e.key === 'Escape') {
                  e.preventDefault();
                  e.stopPropagation(); // one step: this row, not the page or the sheet
                  escaped.current = true;
                  setAdding(null);
                }
              }}
              onBlur={() => (escaped.current ? (escaped.current = false) : add(adding))}
              className="w-28 sm:w-36 shrink-0 -ml-1 px-1 rounded bg-surface text-row text-stone-900 dark:text-stone-100 outline-none ring-1 ring-sky-500"
            />
            <datalist id={`names-${page.id}`}>{(suggestions?.fieldNames ?? []).filter((n) => !page.fields.some((f) => f.name === n)).map((n) => <option key={n} value={n} />)}</datalist>
            <span className="text-row text-stone-400 dark:text-stone-500 truncate">{t('event.addName')}</span>
          </div>
        )}
        {!full && (
          <AppButton variant="plain" className="w-full flex items-center gap-2 px-4 min-h-11 text-left text-row text-sky-600 dark:text-sky-400 hover:text-sky-700 dark:hover:text-sky-300 cursor-pointer" onClick={() => ((escaped.current = false), setAdding(''))}>
            <PlusIcon className="size-4 shrink-0" />
            {t('event.addField')}
          </AppButton>
        )}
      </div>
      {renaming && (
        <NameDialog
          title={t('event.renameField')}
          label={t('event.fieldName')}
          maxChars={EVENT_LIMITS.fieldName}
          initial={renaming.name}
          onClose={() => setRenaming(null)}
          submit={async (name) => {
            if (await trySave(db.mutate('updateEventField', { id: renaming.id, name }))) setRenaming(null);
          }}
        />
      )}
    </section>
  );
}
