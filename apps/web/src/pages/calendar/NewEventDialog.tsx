import { useState } from 'react';
import { useData, useDb } from '../../db/react.tsx';
import { t } from '../../i18n.ts';
import { newId } from '../../ids.ts';
import { AppButton } from '../../ui/AppButton.tsx';
import { useTrySave } from '../../ui/AutoSave.tsx';
import { Dialog, DialogButtons } from '../../ui/Dialog.tsx';
import { GROUP_ROW } from '../../ui/Group.tsx';
import { CARD, ROW_HOVER, RowChevron } from '../../ui/List.tsx';
import { navigate } from '../../ui/router.ts';
import { PickerInput } from '../../ui/PickerInput.tsx';
import { DEFAULT_FIELDS, eventTemplates, rooms as roomsView } from './data.ts';
import { useRentals } from './Rentals.tsx';
import type { SlotAt } from './WeekView.tsx';

// Ny händelse (docs/planning.md, "Templates"): its date, and which template it starts from, or none; a template naming
// a presentation template gives the event its presentation too. While the organisation has no template, Gudstjänst
// with the usual fields is offered in its place. The + of the start page opens it (Lars, 2026-11-29), so its last row
// is Bara en presentation, the rare one without tasks.

/** A new event's times without a template: an hour, as iOS gives one, at the church's usual 11 (Lars, 2026-11-28). */
export const NEW_HOUR = { time: '11:00', endTime: '12:00' };

/** When a change is made, as the mutators take it. */
const stamp = () => Date.now();

/** An hour after `time`, `HH:MM`, at most a minute before midnight. */
function hourAfter(time: string): string {
  const m = Math.min(Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5)) + 60, 23 * 60 + 59);
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

/**
 * `at`: a free hour tapped in Vecka (docs/planning.md, "Vecka"): its day and time over the template's, an hour long, and
 * the rooms to take, offered as chips.
 */
export function NewEventDialog({ today, at, onClose, onPresentation }: { today: string; at?: SlotAt; onClose: () => void; onPresentation: () => void }) {
  const db = useDb();
  const trySave = useTrySave();
  // A rental's template is an Admin's while the church has rentals on (Rentals.tsx): the others are not offered it.
  const rentals = useRentals();
  const templates = useData(eventTemplates, [])?.filter((tp) => !(rentals.on && !rentals.manage && tp.renter !== null));
  const allRooms = useData(roomsView, []);
  const [date, setDate] = useState(at?.date ?? today);
  const [time, setTime] = useState(at?.time ?? '');
  const [roomIds, setRoomIds] = useState<string[]>(at?.roomIds ?? []);
  const [busy, setBusy] = useState(false);

  /**
   * Makes the event and opens it: from `template`, its presentation with it when `presentation`, else with `fields`
   * (the built-in Gudstjänst's) or none.
   */
  const make = async (title: string, template: string | null, fields: string[] = [], presentation = false) => {
    if (busy || !date) return;
    setBusy(true);
    const id = newId();
    const from = template ? { template, ...(presentation ? { presentationId: newId() } : {}) } : NEW_HOUR;
    const when = at && time ? { time, endTime: hourAfter(time) } : {};
    const ok = await trySave(db.mutate('createEvent', { id, title, date, ...from, ...when, at: stamp() }));
    for (const name of ok ? fields : []) await trySave(db.mutate('addEventField', { id: newId(), eventId: id, name }));
    if (ok && at && roomIds.length) await trySave(db.mutate('setEventRooms', { eventId: id, roomIds, at: stamp() }));
    setBusy(false);
    if (ok) navigate({ page: 'event', id });
  };

  const choices = templates?.length
    ? templates.map((tp) => ({
        key: tp.id,
        title: tp.title || t('calendar.untitled'),
        detail: [tp.fields.join(', '), tp.presentation && t('calendar.withPresentation', { name: tp.presentation.name })].filter(Boolean).join(' · '),
        run: () => make(tp.title, tp.id, [], !!tp.presentation),
      }))
    : [{ key: 'default', title: t('calendar.defaultTemplate'), detail: DEFAULT_FIELDS.join(', '), run: () => make(t('calendar.defaultTemplate'), null, DEFAULT_FIELDS) }];

  return (
    <Dialog title={t('calendar.new')} onClose={onClose}>
      <label className={`${GROUP_ROW} px-0`}>
        <span>{t('event.date')}</span>
        <PickerInput type="date" required aria-label={t('event.date')} value={date} onValue={setDate} />
      </label>
      {at && (
        <label className={`${GROUP_ROW} px-0`}>
          <span>{t('event.time')}</span>
          <PickerInput type="time" aria-label={t('event.time')} value={time} onValue={setTime} />
        </label>
      )}
      {at && !!allRooms?.length && (
        <div role="group" aria-label={t('event.rooms')} className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1">{t('event.rooms')}</span>
          {allRooms.map((r) => {
            const on = roomIds.includes(r.id);
            return (
              <AppButton key={r.id} variant="plain" aria-pressed={on} className={`h-8 px-3 rounded-full text-sm cursor-pointer ${on ? 'bg-sky-500 text-white' : 'bg-stone-200/80 dark:bg-raised text-stone-700 dark:text-stone-200'}`} onClick={() => setRoomIds(on ? roomIds.filter((x) => x !== r.id) : [...roomIds, r.id])}>
                {r.name}
              </AppButton>
            );
          })}
        </div>
      )}
      <p className="text-sm text-stone-500 dark:text-stone-400">{t('calendar.pickTemplate')}</p>
      <ul className={CARD} aria-label={t('calendar.pickTemplate')}>
        {[
          ...choices,
          { key: 'none', title: t('calendar.noTemplate'), detail: t('calendar.noTemplateDetail'), run: () => make('', null) },
          { key: 'presentation', title: t('calendar.onlyPresentation'), detail: t('calendar.onlyPresentationDetail'), run: async () => onPresentation() },
        ].map((c) => (
          <li key={c.key} className={`border-b border-separator last:border-b-0 ${ROW_HOVER}`}>
            <AppButton variant="plain" disabled={busy || !date} className="w-full flex items-center gap-3 px-4 py-2.5 text-left cursor-pointer" onClick={() => void c.run()}>
              <span className="flex-1 min-w-0">
                <span className="block truncate">{c.title}</span>
                <span className="block text-xs text-stone-400 truncate">{c.detail}</span>
              </span>
              <RowChevron />
            </AppButton>
          </li>
        ))}
      </ul>
      <DialogButtons>
        <AppButton variant="cancel" onClick={onClose}>
          {t('common.cancel')}
        </AppButton>
      </DialogButtons>
    </Dialog>
  );
}
