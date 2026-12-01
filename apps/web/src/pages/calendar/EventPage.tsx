import { useDataReading, useDb } from '../../db/react.tsx';
import { t } from '../../i18n.ts';
import { AppButton } from '../../ui/AppButton.tsx';
import { useTrySave } from '../../ui/AutoSave.tsx';
import { useConfirm } from '../../ui/Dialog.tsx';
import { DANGER_ROW, Group } from '../../ui/Group.tsx';
import { DetailHeader, PageContainer } from '../../ui/PageContainer.tsx';
import { loadingText } from '../../ui/playful.ts';
import { href, navigate } from '../../ui/router.ts';
import { CALENDAR_READS, eventPage } from './data.ts';
import { EventForm } from './EventForm.tsx';
import { EventProgram } from './EventProgram.tsx';
import { LockedRental, RentalPill, useLockedRental } from './Rentals.tsx';
import { TemplatePresentation } from './TemplatePresentation.tsx';
import { VisibilityPill } from './VisibilityPill.tsx';

// An event's page, or a template's (docs/planning.md): when and where, the description, who does what, who may see
// it outside the church, and the presentation on the screen. Every field saves as it is changed.

/** A form's column on a computer: narrower than a list's, so a row's name and its value stay near (Lars, 2026-11-28). */
const NARROW = 'sm:w-140';

export function EventPage({ id }: { id: string }) {
  const db = useDb();
  const trySave = useTrySave();
  const page = useDataReading((d) => eventPage(d, id), [id], CALENDAR_READS);
  const { dialog, ask } = useConfirm();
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

  return (
    <PageContainer maxWidthClass={NARROW}>
      {dialog}
      {/* Who may see it outside the church, by its title, at the header's right (VisibilityPill), and a rental's renter
          before it (Rentals.tsx). A rental the person may not change is text, without the pill's menu or Ta bort. */}
      <DetailHeader
        backHref={back}
        title={page.title || t('calendar.untitled')}
        saved={
          <span className="absolute right-0 flex items-center gap-1.5">
            <RentalPill renter={page.renter} />
            {!locked && <VisibilityPill eventId={page.id} visibility={page.visibility} />}
          </span>
        }
      />
      {locked ? (
        <LockedRental page={page} />
      ) : (
        <>
          <EventForm page={page}>{page.isTemplate ? <TemplatePresentation page={page} /> : <EventProgram page={page} />}</EventForm>
          <Group>
            <AppButton variant="plain" className={DANGER_ROW} onClick={remove}>
              {page.isTemplate ? t('event.deleteTemplate') : t('event.delete')}
            </AppButton>
          </Group>
        </>
      )}
    </PageContainer>
  );
}
