import { entryText, type Presentation } from '@gp/core';
import { useDataReading } from '../../db/react.tsx';
import { t } from '../../i18n.ts';
import { CalendarIcon } from '../../ui/icons.tsx';
import { fullDate } from '../dashboard.ts';
import { AddToCalendar } from './AddToCalendar.tsx';
import { CALENDAR_READS, eventPage, presentationEvent, whenText } from './data.ts';
import { EventForm } from './EventForm.tsx';

/**
 * The event a presentation belongs to, as text in its info sheet (Lars, 2026-11-29: shown there, not behind a link):
 * when and where, its description when it has one of its own, and who takes part, one with no one in it a grey dash
 * (Lars, 2026-11-29: "saknas" sounded negative).
 * It is changed by the sheet's pen. A presentation with a date and no event has Lägg
 * i kalendern (AddToCalendar) instead; one without a date, nothing. While the sheet edits (its pen), the event page's
 * own fields, all of them (Lars, 2026-11-29: what is edited there is the event).
 */
export function EventInfo({ presentation: p, manage, editing = false }: { presentation: Presentation; manage: boolean; editing?: boolean }) {
  const event = useDataReading((d) => presentationEvent(d, p.id), [p.id], CALENDAR_READS);
  const page = useDataReading((d) => (event ? eventPage(d, event.id) : Promise.resolve(null)), [event?.id ?? ''], CALENDAR_READS);
  if (event === undefined) return null;
  if (!event) return editing ? null : <AddToCalendar presentation={p} manage={manage} />;
  if (editing) return page ? <EventForm page={page} pill /> : null;
  const when = [event.date ? fullDate(event.date, false) : '', whenText(event)].filter(Boolean).join(' · ');
  const description = event.description && event.description !== p.description ? event.description : null;
  return (
    <section aria-label={t('presentation.inCalendar')} className="rounded-[1.375rem] bg-sheet-cell px-4 py-3.5 flex flex-col gap-3 text-[15px]" data-testid="event-info">
      <div className="flex items-start gap-3">
        <CalendarIcon className="size-5 shrink-0 mt-0.5 text-stone-500 dark:text-stone-400" />
        <div className="min-w-0">
          <div className="font-medium">{when}</div>
          {event.where && <div className="text-stone-500 dark:text-stone-400">{event.where}</div>}
        </div>
      </div>
      {description && <p className="whitespace-pre-line select-text">{description}</p>}
      {!!page?.fields.length && (
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5" aria-label={t('event.who')}>
          {page.fields.map((f) => (
            <div key={f.id} className="contents">
              <dt className="text-stone-500 dark:text-stone-400">{f.name}</dt>
              <dd className={`min-w-0 ${f.entries.length ? '' : 'text-stone-400 dark:text-stone-500'}`}>{f.entries.length ? f.entries.map(entryText).join(', ') : t('calendar.missingCell')}</dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  );
}
