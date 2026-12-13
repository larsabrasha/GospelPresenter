import { t } from '../../i18n.ts';
import { AppButton } from '../../ui/AppButton.tsx';
import { Dropdown } from '../../ui/Dropdown.tsx';
import { ListBulletIcon, PlusIcon } from '../../ui/icons.tsx';
import { CARD } from '../../ui/List.tsx';
import { AddChoices } from '../live/AddChoices.tsx';
import type { AddChoice } from '../presentation-editor/AddItemDialog.tsx';

// An event's Program with nothing in it (Lars, 2026-11-30, variant A of a mockup): as iOS shows an empty list, an icon,
// what belongs here in a sentence, Lägg till filled as the one thing to do, and Börja från en mall… quieter beside it
// (only before there is a presentation, which the template makes, and while there is a presentation template to pick).
// The heading and buttons the size of the page's other rows and buttons, not larger (Lars, 2026-12-13).

export function ProgramEmpty({ onAdd, onTemplate }: { onAdd: (choice: AddChoice) => void; onTemplate: (() => void) | null }) {
  return (
    <div className={CARD}>
      <div className="px-8 pt-7 pb-6 flex flex-col items-center gap-2 text-center">
        <span aria-hidden className="size-11 rounded-full grid place-items-center bg-raised text-stone-400 dark:text-stone-500">
          <ListBulletIcon className="size-5" />
        </span>
        <h3 className="mt-1 text-[15px] font-semibold">{t('event.programEmpty')}</h3>
        <p className="max-w-85 text-sm text-stone-500 dark:text-stone-400">{t('event.programEmptyText')}</p>
        <div className="mt-2 flex flex-col items-center gap-0.5">
          <Dropdown
            menuClassName="min-w-56 p-1.5 rounded-xl!"
            button={{ 'data-add-menu': true, className: 'h-8 touch:h-10 px-4 rounded-full inline-flex items-center gap-1.5 text-sm font-medium cursor-pointer bg-sky-500 hover:bg-sky-600 text-white' }}
            trigger={
              <>
                <PlusIcon className="size-3.5" />
                {t('presentation.add')}
              </>
            }
          >
            <AddChoices onChoose={onAdd} numbered />
          </Dropdown>
          {onTemplate && (
            <AppButton variant="plain" className="h-8 touch:h-10 px-4 text-sm cursor-pointer text-sky-600 dark:text-sky-400 hover:text-sky-700 dark:hover:text-sky-300" onClick={onTemplate}>
              {t('event.fromTemplate')}
            </AppButton>
          )}
        </div>
      </div>
    </div>
  );
}
