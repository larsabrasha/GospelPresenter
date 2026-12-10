import { useDataReading, useDb } from '../../db/react.tsx';
import { t } from '../../i18n.ts';
import { newId } from '../../ids.ts';
import { useTrySave } from '../../ui/AutoSave.tsx';
import { ListLinkRow } from '../../ui/List.tsx';
import { href, navigate } from '../../ui/router.ts';
import { TemplateListPage } from '../TemplateListPage.tsx';
import { scheduleLine } from '../templates.ts';
import { calendarOf, calendarsShown, TitleWithCalendar, useCalendars } from './CalendarPill.tsx';
import { CALENDAR_READS, DEFAULT_FIELDS, eventTemplates } from './data.ts';
import { NEW_HOUR } from './NewEventDialog.tsx';

// The event templates (docs/planning.md, "Templates"), for an Admin: each opens as an event's page does, without a
// date. A new one starts with the usual fields, to change. Laid out as Presentationsmallar is (TemplateListPage).

export function EventTemplates() {
  const db = useDb();
  const trySave = useTrySave();
  const templates = useDataReading(eventTemplates, [], CALENDAR_READS);
  const list = useCalendars();
  const create = async () => {
    const id = newId();
    if (!(await trySave(db.mutate('createEvent', { id, title: t('eventTemplates.defaultName'), date: null, isTemplate: true, ...NEW_HOUR, at: Date.now() })))) return;
    for (const name of DEFAULT_FIELDS) await trySave(db.mutate('addEventField', { id: newId(), eventId: id, name }));
    navigate({ page: 'event', id });
  };
  return (
    <TemplateListPage title={t('eventTemplates.title')} intro={t('eventTemplates.text')} colour="bg-pink-500" onAdd={() => void create()} emptyTitle={t('eventTemplates.empty')} count={templates?.length}>
      {templates?.map((tp) => (
        <ListLinkRow key={tp.id} href={href({ page: 'event', id: tp.id })} title={<TitleWithCalendar title={tp.title || t('calendar.untitled')} calendar={calendarsShown(list) ? calendarOf(list, tp.calendarId) : undefined} />} subtitle={[scheduleLine(tp), tp.where, tp.fields.join(', ')].filter(Boolean).join(' · ') || undefined} />
      ))}
    </TemplateListPage>
  );
}
