import { useDataReading, useDb } from '../../db/react.tsx';
import { t } from '../../i18n.ts';
import { AppButton } from '../../ui/AppButton.tsx';
import { useTrySave } from '../../ui/AutoSave.tsx';
import { deleteAsk, useConfirm } from '../../ui/Dialog.tsx';
import { DANGER_ROW, Group } from '../../ui/Group.tsx';
import { DetailHeader, PageContainer } from '../../ui/PageContainer.tsx';
import { loadingText, trashedText } from '../../ui/playful.ts';
import { href, navigate } from '../../ui/router.ts';
import { useToast } from '../../ui/Toast.tsx';
import { CALENDAR_READS, eventPage } from './data.ts';
import { EventBody } from './EventForm.tsx';
import { EventHeader } from './EventHeader.tsx';
import { EventProgram } from './EventProgram.tsx';
import { LockedRental, RentalPill, useLockedRental } from './Rentals.tsx';
import { TemplatePresentation } from './TemplatePresentation.tsx';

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
  const toast = useToast();
  const locked = useLockedRental({ renter: page?.renter ?? null });
  if (page === undefined) return <PageContainer><p className="loading-line px-4 py-3 text-stone-400">{loadingText()}</p></PageContainer>;
  if (page === null || page.deletedAt !== null)
    return (
      <PageContainer>
        <DetailHeader backHref={href({ page: 'presentations' })} title={t('event.notFound')} />
      </PageContainer>
    );
  const back = page.isTemplate ? href({ page: 'eventTemplates' }) : href({ page: 'presentations' });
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
  // Ta bort presentationen (Lars, 2026-12-10): the event's presentation to the trash, where it can be restored, the event
  // kept with an empty Program; not unlinked, as a presentation with a date always has its event (docs/planning.md).
  const removePresentation = (p: { id: string; name: string }) =>
    void ask(
      deleteAsk(t('event.deletePresentationText', { name: p.name }), p.name, async () => {
        if (await trySave(db.mutate('trashPresentation', { id: p.id, at: Date.now() }))) toast(trashedText(t('presentation.trashed', { name: p.name }), p.name));
      }),
    );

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
      <EventHeader page={page} backHref={back} />
      {page.isTemplate && <p className="px-4 -mt-2 text-sm text-stone-500 dark:text-stone-400">{t('event.template')}</p>}
      <EventBody page={page}>{page.isTemplate ? <TemplatePresentation page={page} /> : <EventProgram page={page} />}</EventBody>
      <Group>
        {!page.isTemplate && page.presentation && (
          <AppButton variant="plain" className={DANGER_ROW} onClick={() => removePresentation(page.presentation!)}>
            {t('event.deletePresentation')}
          </AppButton>
        )}
        <AppButton variant="plain" className={DANGER_ROW} onClick={remove}>
          {page.isTemplate ? t('event.deleteTemplate') : t('event.delete')}
        </AppButton>
      </Group>
    </PageContainer>
  );
}
