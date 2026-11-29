import { useDataReading, useDb } from '../../db/react.tsx';
import { t } from '../../i18n.ts';
import { AppButton } from '../../ui/AppButton.tsx';
import { useTrySave } from '../../ui/AutoSave.tsx';
import { useConfirm } from '../../ui/Dialog.tsx';
import { DANGER_ROW, Group } from '../../ui/Group.tsx';
import { DesktopIcon } from '../../ui/icons.tsx';
import { RowChevron, ROW_HOVER } from '../../ui/List.tsx';
import { DetailHeader, PageContainer } from '../../ui/PageContainer.tsx';
import { loadingText } from '../../ui/playful.ts';
import { href, navigate } from '../../ui/router.ts';
import { CALENDAR_READS, eventPage, type EventPage as Page } from './data.ts';
import { EventForm } from './EventForm.tsx';
import { useNewPresentationFor } from './NewPresentationFor.tsx';
import { TemplatePresentation } from './TemplatePresentation.tsx';

// An event's page, or a template's (docs/planning.md): when and where, the description, who does what, who may see
// it outside the church, and the presentation on the screen. Every field saves as it is changed.

/** A form's column on a computer: narrower than a list's, so a row's name and its value stay near (Lars, 2026-11-28). */
const NARROW = 'sm:w-140';

export function EventPage({ id }: { id: string }) {
  const db = useDb();
  const trySave = useTrySave();
  const page = useDataReading((d) => eventPage(d, id), [id], CALENDAR_READS);
  const { dialog, ask } = useConfirm();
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
      <DetailHeader backHref={back} title={page.title || t('calendar.untitled')} />
      <EventForm page={page}>{page.isTemplate ? <TemplatePresentation page={page} /> : <OnScreen page={page} />}</EventForm>
      <Group>
        <AppButton variant="plain" className={DANGER_ROW} onClick={remove}>
          {page.isTemplate ? t('event.deleteTemplate') : t('event.delete')}
        </AppButton>
      </Group>
    </PageContainer>
  );
}

/** På skärmen: the presentation linked, as a row that opens it, or Skapa presentation. */
function OnScreen({ page }: { page: Page }) {
  const { start, picker } = useNewPresentationFor(page);
  const p = page.presentation;
  return (
    <Group title={t('event.screen')} footer={p ? t('event.presentationAlsoThere') : undefined}>
      {p ? (
        <a href={href({ page: 'presentation', id: p.id })} className={`flex items-center gap-3 px-4 py-3 no-underline text-inherit ${ROW_HOVER}`}>
          <span className="size-9 shrink-0 rounded-lg grid place-items-center bg-sky-100 text-sky-700 dark:bg-sky-500/20 dark:text-sky-200">
            <DesktopIcon className="size-5" />
          </span>
          <span className="flex-1 min-w-0">
            <span className="block truncate font-medium">{p.name}</span>
            <span className="block text-xs text-stone-400 dark:text-stone-500">{p.items ? t('event.presentationItems', { n: p.items }) : t('event.presentationNoItems')}</span>
          </span>
          <RowChevron />
        </a>
      ) : (
        <div className="px-4 py-3 space-y-3">
          <p className="text-sm text-stone-500 dark:text-stone-400">{t('event.noPresentation')}</p>
          <AppButton onClick={start}>
            <DesktopIcon className="size-4" />
            {t('event.createPresentation')}
          </AppButton>
          {picker}
        </div>
      )}
    </Group>
  );
}
