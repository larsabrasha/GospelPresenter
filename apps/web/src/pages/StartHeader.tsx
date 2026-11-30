import { t } from '../i18n.ts';
import { ROUND_ADD } from '../ui/AddButton.tsx';
import { AppButton } from '../ui/AppButton.tsx';
import { Dropdown, MENU_ITEM } from '../ui/Dropdown.tsx';
import { ArrowDownTrayIcon, CalendarIcon, DocumentDuplicateIcon, EllipsisIcon, ListBulletIcon, PlusIcon, PrinterIcon, TableCellsIcon } from '../ui/icons.tsx';
import { href } from '../ui/router.ts';
import { IconSegmented } from '../ui/ViewPicker.tsx';

// The start page's heading row (docs/planning.md, "One list"; Lars, 2026-11-28): Lista, Tabell and Vecka as icons
// (Kalender is a filter), ⋯ for what is done seldom, and + for Ny händelse.

export type StartView = 'list' | 'table' | 'week';
export const START_VIEWS: StartView[] = ['list', 'table', 'week'];

/** The views as icons; a phone has no room for Tabell's columns, so Lista and Vecka there. */
export function StartViews({ value, onChange, phone }: { value: StartView; onChange: (v: StartView) => void; phone: boolean }) {
  const list = { key: 'list' as const, label: t('presentations.viewList'), icon: <ListBulletIcon className="size-4" /> };
  const table = { key: 'table' as const, label: t('presentations.viewTable'), icon: <TableCellsIcon className="size-4" /> };
  const week = { key: 'week' as const, label: t('presentations.viewWeek'), icon: <CalendarIcon className="size-4" /> };
  return (
    <IconSegmented
      label={t('presentations.viewAs')}
      options={phone ? [list, week] : [list, table, week]}
      value={value}
      onChange={onChange}
    />
  );
}

const ROUND_MORE = 'size-8 touch:size-10 rounded-full grid place-items-center bg-stone-200/80 hover:bg-stone-300/70 dark:bg-raised dark:hover:bg-raised-2 text-sky-600 dark:text-sky-400 cursor-pointer';

/** ⋯: Importera från Excel, Skriv ut… (the list as it shows), and for an Admin the templates of presentations and of events. */
export function StartMore({ onImport, onPrint, manageTemplates }: { onImport: () => void; onPrint: () => void; manageTemplates: boolean }) {
  return (
    <Dropdown menuClassName="min-w-56" button={{ className: ROUND_MORE, 'aria-label': t('start.more'), title: t('start.more') }} trigger={<EllipsisIcon className="size-4" />}>
      <AppButton variant="plain" role="menuitem" className={MENU_ITEM} onClick={onImport}>
        <ArrowDownTrayIcon className="size-4" />
        {t('calendar.import')}
      </AppButton>
      <AppButton variant="plain" role="menuitem" className={MENU_ITEM} onClick={onPrint}>
        <PrinterIcon className="size-4" />
        {t('print.action')}
      </AppButton>
      {manageTemplates && (
        <>
          <AppButton variant="plain" role="menuitem" className={MENU_ITEM} href={href({ page: 'templates' })}>
            <DocumentDuplicateIcon className="size-4" />
            {t('start.presentationTemplates')}
          </AppButton>
          <AppButton variant="plain" role="menuitem" className={MENU_ITEM} href={href({ page: 'eventTemplates' })}>
            <DocumentDuplicateIcon className="size-4" />
            {t('eventTemplates.title')}
          </AppButton>
        </>
      )}
    </Dropdown>
  );
}

/**
 * +: Ny händelse, its templates the choice (Lars, 2026-11-29: no menu of presentation or event before it; a template
 * gives the event its presentation, and Bara en presentation is the dialog's last row).
 */
export function StartNew({ onClick }: { onClick: () => void }) {
  return (
    <AppButton variant="plain" className={ROUND_ADD} aria-label={t('start.new')} title={t('calendar.new')} data-new="" onClick={onClick}>
      <PlusIcon className="size-5" strokeWidth={2.25} />
    </AppButton>
  );
}
