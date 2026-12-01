import { EVENT_LIMITS, FIELD_RULES, type FieldEntry } from '@gp/core';
import { useState, type ReactNode } from 'react';
import { useDataReading, useDb } from '../../db/react.tsx';
import { t } from '../../i18n.ts';
import { newId } from '../../ids.ts';
import { AppButton } from '../../ui/AppButton.tsx';
import { AutoSaveField, useTrySave } from '../../ui/AutoSave.tsx';
import { CAPTION, FIELD_LABEL, Group, GROUP_ROW, SwitchRow, TEXT_ACTION } from '../../ui/Group.tsx';
import { PlusIcon } from '../../ui/icons.tsx';
import { withMaxChars } from '../../ui/maxChars.ts';
import { MoreMenu } from '../../ui/MoreMenu.tsx';
import { NameDialog } from '../../ui/NameDialog.tsx';
import { eventSuggestions, usePeople, type EventField, type EventPage as Page } from './data.ts';
import { EventRooms } from './EventRooms.tsx';
import { FieldEntries } from './FieldEntries.tsx';
import { PickerInput } from '../../ui/PickerInput.tsx';
import { RentalGroup } from './Rentals.tsx';
import { VisibilityPill } from './VisibilityPill.tsx';

// An event's fields (docs/planning.md), on its page and in its presentation's info sheet (Lars, 2026-11-29: what is
// edited there is the event): its title, when and where, the description, the note for those in the church only, and
// who does what; `children` after that (the event page's presentation). Who may see it outside the church is the
// pill by the page's title (VisibilityPill); `pill` puts it over the form where the page has no title of the event's
// (the presentation's info sheet). Uthyrning, an experiment, has a group of its own after the note (Rentals.tsx). Every
// field saves as it is changed.

/** A card whose rows may open a list over it (FieldEntries): CARD without its overflow-hidden. */
const OPEN_CARD = 'bg-surface rounded-xl border-[0.5px] border-separator flex flex-col [&>*+*]:border-t-[0.5px] [&>*+*]:border-separator';

export function EventForm({ page, pill = false, children }: { page: Page; pill?: boolean; children?: ReactNode }) {
  const db = useDb();
  const trySave = useTrySave();
  const save = (args: Record<string, unknown>) => trySave(db.mutate('updateEvent', { id: page.id, ...args, at: Date.now() }));
  const allDay = !page.time;
  return (
    <>
      {pill && (
        <div className="flex justify-end">
          <VisibilityPill eventId={page.id} visibility={page.visibility} />
        </div>
      )}
      <Group title={page.isTemplate ? t('event.template') : undefined}>
        <AutoSaveField bare label={t('event.title')} showLabel value={page.title} maxChars={EVENT_LIMITS.title} onSave={(v) => save({ title: v })} />
        {/* Hela dagen, as iOS's Calendar: an event has times or is all day; no time is all day (Lars, 2026-11-28). Turned
            off, it takes 11–12 to change, as iOS gives a new event an hour. */}
        <SwitchRow quiet title={t('event.allDay')} checked={allDay} onChange={(on) => void save(on ? { time: null, endTime: null } : { time: '11:00', endTime: '12:00' })} />
        {/* Börjar and Slutar, each its date and time side by side, as Apple's Calendar (Lars, 2026-11-28). A template
            all day has neither: no date and no time. */}
        {!(page.isTemplate && allDay) && (
          <>
            <div className={GROUP_ROW}>
              <span className={FIELD_LABEL}>{t('event.starts')}</span>
              <span className="flex items-center gap-2">
                {!page.isTemplate && (
                  <PickerInput type="date" required aria-label={t('event.date')} value={page.date ?? ''} onValue={(v) => void save({ date: v })} />
                )}
                {!allDay && <PickerInput type="time" aria-label={t('event.time')} value={page.time ?? ''} onValue={(v) => void save({ time: v || null })} />}
              </span>
            </div>
            <div className={GROUP_ROW}>
              <span className={FIELD_LABEL}>{t('event.ends')}</span>
              <span className="flex items-center gap-2">
                {!page.isTemplate && (
                  <PickerInput type="date" aria-label={t('event.endDate')} value={page.endDate ?? ''} onValue={(v) => void save({ endDate: v || null })} />
                )}
                {!allDay && <PickerInput type="time" aria-label={t('event.endTime')} value={page.endTime ?? ''} onValue={(v) => void save({ endTime: v || null })} />}
              </span>
            </div>
          </>
        )}
        {/* The church's rooms, then the place as written: somewhere else, or a word to add (Lars, 2026-11-29). */}
        <EventRooms page={page} />
        <AutoSaveField bare label={page.rooms.length ? t('event.otherPlace') : t('event.place')} showLabel value={page.place ?? ''} maxChars={FIELD_RULES.location.max} onSave={(v) => save({ place: v })} />
      </Group>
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
  const [adding, setAdding] = useState('');
  const add = (name: string) => {
    const n = name.trim().slice(0, EVENT_LIMITS.fieldName);
    setAdding('');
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
        {!full && (
          <form className="flex items-center gap-2 px-4 min-h-11" onSubmit={(e) => (e.preventDefault(), add(adding))}>
            <PlusIcon className="size-4 text-sky-600 dark:text-sky-400" />
            <input
              aria-label={t('event.addField')}
              placeholder={t('event.addField')}
              list={`names-${page.id}`}
              value={adding}
              onChange={withMaxChars(EVENT_LIMITS.fieldName, (e) => setAdding(e.target.value))}
              className="flex-1 bg-transparent outline-none text-row py-2 placeholder:text-sky-600 dark:placeholder:text-sky-400"
            />
            <datalist id={`names-${page.id}`}>{(suggestions?.fieldNames ?? []).filter((n) => !page.fields.some((f) => f.name === n)).map((n) => <option key={n} value={n} />)}</datalist>
            {adding.trim() && (
              <AppButton type="submit" variant="plain" className={TEXT_ACTION}>
                {t('presentation.add')}
              </AppButton>
            )}
          </form>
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
