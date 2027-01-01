import { t } from '../i18n.ts';
import { AppButton } from '../ui/AppButton.tsx';
import { Dropdown, MENU_ITEM } from '../ui/Dropdown.tsx';
import { ArrowDownTrayIcon, CalendarIcon, DocumentDuplicateIcon, EllipsisIcon, ListBulletIcon, PlusIcon, PrinterIcon, SearchIcon, TableCellsIcon } from '../ui/icons.tsx';
import { href } from '../ui/router.ts';
import { BAR_ICON, IconSegmented } from '../ui/ViewPicker.tsx';
import type { StartView } from './startUrl.ts';

// The start page's heading row (docs/planning.md, "One list"; Lars, 2026-11-28): Lista, Tabell and Vecka as icons
// (Kalender is a filter), ⋯ for what is done seldom, and + for Ny händelse. Since variant D of a mockup (Lars,
// 2026-12-06; a computer as a phone, 2026-12-07) the views, then a capsule of the search and ⋯, then +, all as tall
// as the capsule; on a phone the search opens with the filters under it, on a computer they are always there and the
// capsule is ⋯ alone (Lars, 2026-12-08). A phone has the church's name in the bar in place of a
// heading, and Inställningar in the picture's menu.


/** The views as icons, Tabell last (Lars, 2026-12-13); without `table` (a phone, a phone lying down) no room for Tabell, so Lista and Vecka there. */
export function StartViews({ value, onChange, table: withTable }: { value: StartView; onChange: (v: StartView) => void; table: boolean }) {
  const list = { key: 'list' as const, label: t('presentations.viewList'), icon: <ListBulletIcon className={BAR_ICON} /> };
  const table = { key: 'table' as const, label: t('presentations.viewTable'), icon: <TableCellsIcon className={BAR_ICON} /> };
  const week = { key: 'week' as const, label: t('presentations.viewWeek'), icon: <CalendarIcon className={BAR_ICON} /> };
  return (
    <IconSegmented
      label={t('presentations.viewAs')}
      options={withTable ? [list, week, table] : [list, week]}
      value={value}
      onChange={onChange}
    />
  );
}

interface MoreProps {
  onImport: () => void;
  onImportCalendar: () => void;
  onPrint: () => void;
  manageTemplates: boolean;
}

/**
 * ⋯: Importera från Excel, Importera från kalender, Skriv ut… (the list as it shows), and for an Admin, under a line,
 * the templates of presentations and of events.
 */
function StartMore({ onImport, onImportCalendar, onPrint, manageTemplates, buttonClassName }: MoreProps & { buttonClassName: string }) {
  return (
    <Dropdown
      menuClassName="min-w-60"
      button={{ className: buttonClassName, 'aria-label': t('start.more'), title: t('start.more') }}
      trigger={<EllipsisIcon className={BAR_ICON} />}
    >
      <AppButton variant="plain" role="menuitem" className={MENU_ITEM} onClick={onImport}>
        <ArrowDownTrayIcon className="size-4" />
        {t('calendar.importMenu')}
      </AppButton>
      <AppButton variant="plain" role="menuitem" className={MENU_ITEM} onClick={onImportCalendar}>
        <CalendarIcon className="size-4" />
        {t('icsImport.title')}
      </AppButton>
      <AppButton variant="plain" role="menuitem" className={MENU_ITEM} onClick={onPrint}>
        <PrinterIcon className="size-4" />
        {t('print.action')}
      </AppButton>
      {manageTemplates && (
        <>
          {/* What is done with the list, then where the templates are: two groups (Lars, 2026-12-07). */}
          <div role="separator" className="h-px my-1 bg-separator" />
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

// The capsule's halves, as tall as the views beside it; each lights its own half. ⋯ alone, a computer's, has 44 px to a
// press, drawn as before (issue 84).
const HALF = 'relative before:absolute before:-inset-y-1 touch:before:inset-0 h-9 w-10 touch:h-11 touch:w-12 grid place-items-center cursor-pointer hover:bg-stone-300/70 dark:hover:bg-raised-2';

/**
 * On a phone, the search and ⋯ in one capsule, as iOS 27's bars group their buttons (Lars, 2026-12-06: calmer than two
 * round buttons). The search only where there is a list to search (`onSearch`), else ⋯ alone, round; it opens and
 * closes the search's row, lit while it is open. Grey as the bar's buttons, not blue (Lars, 2026-12-07): only + is the
 * page's accent.
 */
export function StartCapsule({ onSearch, searching, ...more }: MoreProps & { onSearch?: () => void; searching?: boolean }) {
  return (
    <span className="flex shrink-0 items-center rounded-full bg-stone-200/80 dark:bg-raised text-stone-700 dark:text-stone-200">
      {onSearch && (
        <>
          <AppButton variant="plain" aria-label={t('start.search')} title={t('start.search')} aria-pressed={searching} className={`${HALF} rounded-l-full ${searching ? 'bg-stone-300/70 dark:bg-raised-2' : ''}`} onClick={onSearch}>
            <SearchIcon className={BAR_ICON} />
          </AppButton>
          <span aria-hidden="true" className="w-px h-4 bg-stone-400/40 dark:bg-white/15" />
        </>
      )}
      <StartMore {...more} buttonClassName={`${HALF} ${onSearch ? 'rounded-r-full' : 'rounded-full before:-inset-x-0.5'}`} />
    </span>
  );
}

/**
 * +: Ny händelse, its templates the choice (Lars, 2026-11-29: no menu of presentation or event before it; a template
 * gives the event its presentation, and Bara en presentation is the dialog's last row).
 */
export function StartNew({ onClick }: { onClick: () => void }) {
  // At the right of the capsule, as tall as it, as far from it as the views are (Lars, 2026-12-08: too tight at 8 px);
  // on a phone not floating, the foot left to the search of everything
  // (Lars, 2026-12-07).
  const className = 'ml-2 size-9 touch:size-11 shrink-0 rounded-full grid place-items-center cursor-pointer bg-sky-500 hover:bg-sky-600 text-white';
  return (
    <AppButton variant="plain" className={className} aria-label={t('start.new')} title={t('calendar.new')} data-new="" onClick={onClick}>
      <PlusIcon className="size-5 touch:size-6" strokeWidth={2.25} />
    </AppButton>
  );
}
