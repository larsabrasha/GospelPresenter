import { t } from '../../i18n.ts';
import { AppButton } from '../../ui/AppButton.tsx';
import { ChevronUpIcon } from '../../ui/icons.tsx';
import type { Earlier } from './usePast.ts';

// What stands round the earlier weeks in Lista and Tabell (docs/planning.md, "Visa tidigare"; issue 156): over them the
// button that shows four more, under them today's line with the way back.

// Grey as the capsule's buttons over the list (StartHeader.tsx): only + is the page's accent.
const GREY = 'inline-flex shrink-0 items-center rounded-full text-sm cursor-pointer bg-stone-200 hover:bg-stone-300 dark:bg-raised dark:hover:bg-raised-2 text-stone-700 dark:text-stone-200';

/** Visa tidigare: over the list with a ⌃, and, `plain`, beside Ny händelse where nothing is planned ahead. */
export function ShowEarlier({ onClick, plain }: { onClick: () => void; plain?: boolean }) {
  return (
    <AppButton variant="plain" data-earlier-top="" onClick={onClick} className={`${GREY} gap-1.5 h-9 touch:h-11 px-4`}>
      {!plain && <ChevronUpIcon className="size-4" />}
      {t('start.showEarlier')}
    </AppButton>
  );
}

/** Over the earliest week: the button while there is an older one, else that there is none; as tall, so nothing moves. */
export function EarlierTop({ earlier }: { earlier: Earlier }) {
  if (!earlier.open || earlier.more) return <ShowEarlier onClick={earlier.show} />;
  return (
    <p data-earlier-top="" tabIndex={-1} className="inline-flex items-center h-9 touch:h-11 px-3 text-sm text-stone-600 dark:text-stone-400 focus:outline-none">
      {t('start.noEarlier')}
    </p>
  );
}

/**
 * Between what has been and what is to come: Idag och framåt, a heading to jump to, a line, and Dölj tidigare at its
 * end. Its two ends stay in view where it is wider than what scrolls (Tabell, sideways), the line passing under them.
 */
export function TodayLine({ onHide, inTable }: { onHide: () => void; inTable?: boolean }) {
  return (
    <div data-today-line="" className="flex items-center gap-2.5 h-9 touch:h-11">
      {/* In line with the weeks' headings, Lista's or Tabell's. */}
      <h2 className={`sticky left-0 z-10 bg-ground ${inTable ? 'pl-2' : 'pl-5'} pr-1 text-sm font-semibold text-sky-700 dark:text-sky-400`}>{t('start.fromToday')}</h2>
      <span aria-hidden="true" className="flex-1 h-px bg-sky-700/40 dark:bg-sky-400/40" />
      <span className="sticky right-0 z-10 bg-ground px-2">
        <AppButton variant="plain" onClick={onHide} className={`${GREY} h-8 touch:h-11 px-3.5`}>
          {t('start.hideEarlier')}
        </AppButton>
      </span>
    </div>
  );
}

/** Over what a search finds: Idag och framåt, and under it Tidigare over what has been; in line as TodayLine's. */
export function FoundHeading({ past, inTable }: { past?: boolean; inTable?: boolean }) {
  return (
    <h2 className={`${inTable ? 'sticky left-0 w-fit px-2' : 'px-5 mb-2.5'} ${past && !inTable ? 'mt-7' : ''} text-[17px]/6 font-bold text-stone-900 dark:text-stone-100`}>
      {t(past ? 'start.earlier' : 'start.fromToday')}
    </h2>
  );
}

/** How many are shown, told to a screen reader as they come; empty before, as it must be there to be heard. */
export function EarlierCount({ earlier: { open, count } }: { earlier: Earlier }) {
  return (
    <p role="status" className="sr-only">
      {open && count > 0 && (count === 1 ? t('start.earlierShownOne') : t('start.earlierShown', { n: count }))}
    </p>
  );
}
