import { EVENT_LIMITS } from '@gp/core';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { t } from '../../i18n.ts';
import { AppButton } from '../../ui/AppButton.tsx';
import { AutoSaveField } from '../../ui/AutoSave.tsx';
import { ROUND_BACK, ROUND_CLOSE } from '../../ui/glass.ts';
import { Group } from '../../ui/Group.tsx';
import { CalendarIcon, ChevronDownIcon, ChevronLeftIcon, MapPinIcon, PrinterIcon } from '../../ui/icons.tsx';
import { useJustCreated } from '../../ui/justCreated.ts';
import { usePageName } from '../../ui/pageTitle.ts';
import { Sheet } from '../../ui/Sheet.tsx';
import { CalendarPill } from './CalendarPill.tsx';
import { whenLine, type EventPage } from './data.ts';
import { PlaceField } from './EventForm.tsx';
import { RoomClashes, RoomTicks } from './EventRooms.tsx';
import { EventWhenRows, useEventSave } from './EventWhen.tsx';
import { EVENT_CHIP } from './eventChip.ts';
import { RentalPill } from './Rentals.tsx';
import { VisibilityPill } from './VisibilityPill.tsx';

// An event's page's header (docs/planning.md; Lars, 2026-12-02, from a mockup): the title as the heading, typed in
// where it stands, and under it a chip for each thing told of the event as a whole — when, where, a rental's renter,
// who may see it — each opening what changes it. What is said once is changed in one place: no rows of the form for
// the time and the place. As iOS 27's large title (Lars, 2026-12-07, variant D of a mockup): ‹ alone on its row, the
// title and the chips under it from the column's edge, in line with the cards below; on a phone too, the chips wrapping.
// Skriv ut… a round button at the right of ‹'s row (Lars, 2026-12-12: in sight, not a row at the page's foot).


export function EventHeader({ page, backHref, onPrint }: { page: EventPage; backHref: string; onPrint?: () => void }) {
  usePageName(page.title);
  const save = useEventSave(page.id);
  const [open, setOpen] = useState<'when' | 'where' | null>(null);
  const close = () => setOpen(null);
  // Just made: the focus on its heading, where the page is read from and Tab goes on to the title (PLAT-R26). Not in the
  // title's field, which would open a phone's keyboard; an event with no title is still named there at once.
  const isNew = useJustCreated(page.id);
  const [toHeading] = useState(isNew && !!page.title);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (toHeading) heading.current?.focus({ preventScroll: true });
  }, [toHeading]);
  return (
    <header className="flex flex-col gap-2">
      <div className="mb-1 flex items-center justify-between">
        <AppButton variant="plain" href={backHref} data-back aria-label={t('common.back')} title={t('common.back')} className={`shrink-0 cursor-pointer ${ROUND_BACK}`}>
          <ChevronLeftIcon className="size-5" />
        </AppButton>
        {onPrint && (
          <AppButton variant="plain" aria-label={t('print.action')} title={t('print.action')} onClick={onPrint} className={ROUND_CLOSE}>
            <PrinterIcon className="size-5" />
          </AppButton>
        )}
      </div>
      {/* The page's heading, for screen readers; the field shows it, and has its ring while the heading has the focus. */}
      <h1 ref={heading} tabIndex={-1} className="peer sr-only">
        {page.title || t('calendar.untitled')}
      </h1>
      {/* Pulled out by its padding, so its text stands in line with the chips and the cards under it. */}
      <div className="min-w-0 -mx-2 rounded-lg peer-focus-visible:ring-2 peer-focus-visible:ring-sky-500">
        <AutoSaveField
          bare
          label={t('event.title')}
          placeholder={t('event.addTitle')}
          value={page.title}
          maxChars={EVENT_LIMITS.title}
          onSave={(v) => save({ title: v })}
          autoSelect={!page.title}
          inputClassName="h-10! px-2! rounded-lg text-2xl! font-bold hover:bg-stone-200/50 dark:hover:bg-white/[0.06] focus:bg-surface placeholder:text-stone-400 dark:placeholder:text-stone-500"
        />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {/* The calendar first, while the church has two or more (docs/calendars.md). */}
        <CalendarPill eventId={page.id} calendarId={page.calendarId} />
        <Chip label={t('event.whenOf', { when: whenLine(page) })} icon={<CalendarIcon className="size-4 shrink-0 text-stone-500 dark:text-stone-400" />} onClick={() => setOpen('when')}>
          {whenLine(page)}
        </Chip>
        <span data-testid="event-place" className="contents">
          <Chip label={t('event.whereOf', { where: page.where ?? t('event.addPlace') })} icon={<MapPinIcon className="size-4 shrink-0 text-stone-500 dark:text-stone-400" />} onClick={() => setOpen('where')}>
            <span className={page.where ? '' : 'text-stone-500 dark:text-stone-400'}>{page.where ?? t('event.addPlace')}</span>
          </Chip>
        </span>
        <RentalPill renter={page.renter} />
        <VisibilityPill eventId={page.id} visibility={page.visibility} />
      </div>
      <div className="empty:hidden">
        <RoomClashes page={page} className="px-1" />
      </div>
      {open === 'when' && (
        <Sheet title={t('event.time')} onClose={close}>
          <Group>
            <EventWhenRows page={page} />
          </Group>
        </Sheet>
      )}
      {open === 'where' && (
        <Sheet title={t('event.place')} onClose={close}>
          <RoomTicks page={page} />
          <Group>
            <PlaceField page={page} />
          </Group>
          <RoomClashes page={page} className="px-2" />
        </Sheet>
      )}
    </header>
  );
}

function Chip({ label, icon, onClick, children }: { label: string; icon: ReactNode; onClick: () => void; children: ReactNode }) {
  return (
    <AppButton variant="plain" aria-haspopup="dialog" aria-label={label} onClick={onClick} className={EVENT_CHIP}>
      {icon}
      <span className="truncate">{children}</span>
      <ChevronDownIcon className="size-3.5 shrink-0 opacity-60" />
    </AppButton>
  );
}
