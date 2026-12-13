import { useState } from 'react';
import { useDataReading, useDb } from '../../db/react.tsx';
import { t } from '../../i18n.ts';
import { AppButton } from '../../ui/AppButton.tsx';
import { useTrySave } from '../../ui/AutoSave.tsx';
import { useConfirm } from '../../ui/Dialog.tsx';
import { DANGER_ROW, Group, OpeningRow } from '../../ui/Group.tsx';
import { ClockIcon } from '../../ui/icons.tsx';
import { DetailHeader, PageContainer } from '../../ui/PageContainer.tsx';
import { loadingText } from '../../ui/playful.ts';
import { cameFrom, href, navigate, parseRoute } from '../../ui/router.ts';
import { CALENDAR_READS, eventPage } from './data.ts';
import { EventBody } from './EventForm.tsx';
import { EventHeader } from './EventHeader.tsx';
import { EventProgram } from './EventProgram.tsx';
import { LockedRental, RentalPill, useLockedRental } from './Rentals.tsx';
import { TemplatePresentation } from './TemplatePresentation.tsx';
import { PrintDialog } from '../print/PrintDialog.tsx';
import { eventPrintSource, type PrintSource } from '../print/printData.ts';

// An event's page, or a template's (docs/planning.md): the title, when, where and who may see it in its header
// (EventHeader), then the description, the note, who does what, and the presentation on the screen, in the page's
// column of 720 px (Lars, 2026-12-02: the narrow form left most of a computer's screen empty). Every field saves as
// it is changed.

/** A locked rental's column of text: narrower, so a row's name and its value stay near (Lars, 2026-11-28). */
const NARROW = 'sm:w-140';

export function EventPage({ id }: { id: string }) {
  const db = useDb();
  const trySave = useTrySave();
  const page = useDataReading((d) => eventPage(d, id), [id], CALENDAR_READS);
  const { dialog, ask } = useConfirm();
  const locked = useLockedRental({ renter: page?.renter ?? null });
  // Skriv ut… in the header (docs/printing.md): the presentation's running order read first, then the dialog shows it.
  const [printing, setPrinting] = useState<PrintSource | null>(null);
  if (page === undefined) return <PageContainer><p className="loading-line px-4 py-3 text-stone-400">{loadingText()}</p></PageContainer>;
  if (page === null || page.deletedAt !== null)
    return (
      <PageContainer>
        <DetailHeader backHref={href({ page: 'presentations' })} title={t('event.notFound')} />
      </PageContainer>
    );
  // ‹ back to the presentation whose info sheet opened it (Lars, 2026-12-12), or to the start page as it was left, its
  // view, search and Vecka's day with it, so ‹ comes where the browser's back does (Lars, 2026-12-13); else the start page.
  const from = cameFrom();
  const fromPage = from ? parseRoute(new URL(from, location.href).pathname).page : null;
  const back = page.isTemplate ? href({ page: 'eventTemplates' }) : from && (fromPage === 'presentation' || fromPage === 'presentations') ? from : href({ page: 'presentations' });
  const remove = () =>
    ask({
      title: page.isTemplate ? t('event.deleteTemplate') : t('event.delete'),
      text: t('event.deleteText', { name: page.title || t('calendar.untitled') }),
      bold: page.title || undefined,
      confirm: t('common.delete'),
      busy: t('common.deleting'),
      run: async () => {
        if (await trySave(db.mutate('trashEvent', { id, at: Date.now() }))) navigate(page.isTemplate ? { page: 'eventTemplates' } : { page: 'presentations' });
      },
    });

  // A rental the person may not change is text, under its title and renter, without a chip's sheet or Ta bort.
  if (locked)
    return (
      <PageContainer maxWidthClass={NARROW}>
        <DetailHeader backHref={back} title={page.title || t('calendar.untitled')} saved={<span className="absolute right-0"><RentalPill renter={page.renter} /></span>} />
        <LockedRental page={page} />
      </PageContainer>
    );
  return (
    <PageContainer>
      {dialog}
      <EventHeader page={page} backHref={back} onPrint={page.isTemplate ? undefined : () => void eventPrintSource(db, page).then(setPrinting)} />
      {page.isTemplate && <p className="px-4 -mt-5 text-sm text-stone-500 dark:text-stone-400">{t('event.template')}</p>}
      <EventBody page={page}>{page.isTemplate ? <TemplatePresentation page={page} /> : <EventProgram page={page} />}</EventBody>
      {/* Its history (docs/planning.md, "History"), as a song's page opens its own; a template keeps none. */}
      {!page.isTemplate && (
        <Group>
          <OpeningRow icon={{ icon: ClockIcon, colour: 'bg-stone-500' }} label={t('history.title')} href={href({ page: 'eventHistory', id })} testId="event-history" />
        </Group>
      )}
      <Group>
        <AppButton variant="plain" className={DANGER_ROW} onClick={remove}>
          {page.isTemplate ? t('event.deleteTemplate') : t('event.delete')}
        </AppButton>
      </Group>
      {printing && <PrintDialog source={printing} onClose={() => setPrinting(null)} />}
    </PageContainer>
  );
}
