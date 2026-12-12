import type { Presentation } from '@gp/core';
import { t } from '../i18n.ts';
import { AppButton } from '../ui/AppButton.tsx';
import { CAPTION } from '../ui/Group.tsx';
import { DocumentIcon, DocumentTextIcon } from '../ui/icons.tsx';
import { RowChevron } from '../ui/List.tsx';
import { href, type Route } from '../ui/router.ts';
import { ICON_GROUP, Sheet, SHEET_ROW } from '../ui/Sheet.tsx';

/** A row: what it starts from, and ›, as Ny händelse's. */
const ROW = `w-full flex items-center gap-3.5 px-4 ${SHEET_ROW} py-2 text-left cursor-pointer hover:bg-stone-200/60 dark:hover:bg-white/[0.06]`;

/**
 * A sheet's caption over its templates, and Hantera mallar beside it for who may change them (`manage`, the templates'
 * page): Skapa presentation's and Ny händelse's (Lars, 2026-12-12). A button, not a link (Lars, 2026-11-25), small
 * beside the caption; `onLeave` closes the sheet as it goes.
 */
export function TemplatesCaption({ label, manage, onLeave }: { label: string; manage: Route | null; onLeave: () => void }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <p className={CAPTION}>{label}</p>
      {manage && (
        <AppButton variant="secondary" href={href(manage)} onClick={onLeave} className="h-8! touch:h-11! px-3! text-[13px]">
          {t('templates.manage')}
        </AppButton>
      )}
    </div>
  );
}

/**
 * The first step of Skapa when there are templates (Dashboard.razor): a blank presentation, then the templates, the last
 * used first, as rows of groups (Lars, 2026-11-25: the cards were dull, a suggested one at the top was not better). A
 * sheet, as Ny händelse is: grey under white groups (Lars, 2026-12-07). Each opens the details, where Skapa makes it.
 * Who may change the templates has Hantera mallar beside the caption (Lars, 2026-11-02). `onBack`: opened from Ny
 * händelse's Bara en presentation, ‹ goes back there rather than ✕ closing.
 */
export function TemplatePicker({ templates, manage, onPick, onClose, onBack }: { templates: Presentation[]; manage: boolean; onPick: (template: Presentation | null) => void; onClose: () => void; onBack?: () => void }) {
  return (
    <Sheet title={t('presentations.createTitle')} back={!!onBack} onClose={onBack ?? onClose}>
      <ul className={ICON_GROUP}>
        <li>
          <AppButton variant="plain" className={ROW} onClick={() => onPick(null)}>
            <DocumentIcon className="size-5 shrink-0 text-sky-600 dark:text-sky-400" />
            <span className="flex-1 min-w-0 truncate">{t('templates.blank')}</span>
            <RowChevron />
          </AppButton>
        </li>
      </ul>
      <div className="space-y-1.5">
        <TemplatesCaption label={t('templates.pickerTitle')} manage={manage ? { page: 'templates' } : null} onLeave={onClose} />
        <ul className={ICON_GROUP} aria-label={t('templates.pickerTitle')}>
          {templates.map((tp) => (
            <li key={tp.id}>
              <AppButton variant="plain" className={ROW} onClick={() => onPick(tp)}>
                <DocumentTextIcon className="size-5 shrink-0 text-sky-600 dark:text-sky-400" />
                <span className="flex-1 min-w-0 truncate">{tp.name}</span>
                <RowChevron />
              </AppButton>
            </li>
          ))}
        </ul>
      </div>
    </Sheet>
  );
}
