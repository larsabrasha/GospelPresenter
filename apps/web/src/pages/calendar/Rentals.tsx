import { EVENT_LIMITS } from '@gp/core';
import { createContext, useContext } from 'react';
import { useDataReading, useDb } from '../../db/react.tsx';
import { t } from '../../i18n.ts';
import { AutoSaveField, useTrySave } from '../../ui/AutoSave.tsx';
import { FIELD_LABEL, Group, GROUP_ROW, SwitchRow } from '../../ui/Group.tsx';
import { KeyIcon } from '../../ui/icons.tsx';
import { fullDate } from '../dashboard.ts';
import { rentalsOn, whenText, type EventPage } from './data.ts';

// Uthyrning (docs/planning.md, "Rentals"; Lars, 2026-11-30, from a mockup): an experiment a Superadmin turns on for one
// church. While it is on, an event may be a rental, its renter and how to reach them in a group of its own, a pill by
// its title; only an Admin makes or changes one (the core refuses the others), whom others see it as text. Off,
// nothing of it shows, and what was written stays.

/** Whether the person may make and change rentals (`ManageRentals`), given once by the app. */
export const RentalRight = createContext(false);

/** Whether the church has rentals on, and whether the person may manage them. */
export function useRentals(): { on: boolean; manage: boolean } {
  const on = useDataReading(rentalsOn, [], ['org_settings']) ?? false;
  return { on, manage: useContext(RentalRight) };
}

/** Whether `page` is a rental the person may only read: rentals on, a renter, and no right to change it. */
export function useLockedRental(page: Pick<EventPage, 'renter'>): boolean {
  const { on, manage } = useRentals();
  return on && page.renter !== null && !manage;
}

/** Uthyrning on an event's page: a switch, and the renter and how to reach them while it is on. An Admin's only. */
export function RentalGroup({ page }: { page: EventPage }) {
  const db = useDb();
  const trySave = useTrySave();
  const { on, manage } = useRentals();
  if (!on || !manage) return null;
  const rented = page.renter !== null;
  const save = (args: { renter: string | null; contact?: string | null }) => trySave(db.mutate('setEventRental', { id: page.id, ...args, at: Date.now() }));
  return (
    <Group title={t('rental.title')} footer={t('rental.hint')}>
      <SwitchRow title={t('rental.switch')} checked={rented} onChange={(v) => void save({ renter: v ? '' : null })} />
      {rented && (
        <>
          <AutoSaveField bare label={t('rental.renter')} showLabel value={page.renter ?? ''} maxChars={EVENT_LIMITS.renter} onSave={(v) => save({ renter: v })} />
          <AutoSaveField bare multiline rows={3} label={t('rental.contact')} showLabel value={page.renterContact ?? ''} maxChars={EVENT_LIMITS.renterContact} onSave={(v) => save({ renter: page.renter ?? '', contact: v })} />
        </>
      )}
    </Group>
  );
}

/** A rental's pill by the title: a key, and the renter's name from a tablet's width. Nothing for an event that is no rental. */
export function RentalPill({ renter }: { renter: string | null }) {
  const { on } = useRentals();
  if (!on || renter === null) return null;
  return (
    <span title={t('rental.title')} className="h-8 touch:h-9 px-2.5 sm:px-3 rounded-full text-sm inline-flex items-center gap-1.5 bg-violet-500/12 text-violet-800 dark:bg-violet-400/18 dark:text-violet-200">
      <KeyIcon className="size-4" />
      <span className="max-sm:sr-only truncate max-w-48">{renter || t('rental.title')}</span>
    </span>
  );
}

/** A rental as those who may not change it see it: when and where, the note, the renter, and who changes it. */
export function LockedRental({ page }: { page: EventPage }) {
  const row = (label: string, value: string | null) =>
    value ? (
      <div className={GROUP_ROW}>
        <span className={FIELD_LABEL}>{label}</span>
        <span className="text-right whitespace-pre-line select-text">{value}</span>
      </div>
    ) : null;
  return (
    <>
      <Group>
        {row(t('event.date'), [page.date ? fullDate(page.date, false) : '', whenText(page)].filter(Boolean).join(' · '))}
        {row(t('event.place'), page.where)}
      </Group>
      {page.description && <Group title={t('event.description')}>{row(t('event.description'), page.description)}</Group>}
      {page.note && <Group title={t('event.note')}>{row(t('event.note'), page.note)}</Group>}
      <Group title={t('rental.title')} footer={t('rental.locked')}>
        {row(t('rental.renter'), page.renter || null)}
        {row(t('rental.contact'), page.renterContact)}
      </Group>
    </>
  );
}
