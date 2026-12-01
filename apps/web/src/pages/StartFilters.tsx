import { useState, type ReactNode } from 'react';
import { t } from '../i18n.ts';
import { AppButton } from '../ui/AppButton.tsx';
import { CheckIcon, DesktopIcon, KeyIcon, SearchIcon, UserIcon } from '../ui/icons.tsx';
import { CHIP, CHIP_OFF, CHIP_ON } from '../ui/filterChip.ts';
import { SimpleInput } from '../ui/SimpleInput.tsx';

// The start page's filters (docs/planning.md, "One list"; Lars, 2026-11-28): a search, and quick filters that add up:
// Datum (a month in a dropdown, DateChip; Välj dag before), Med presentation and Mina (Saknar folk went, Lars 2026-11-29: what is missing is
// not to be pointed at). The quick filters are this device's, as the view is; the search is not kept.

export interface StartFlags {
  calendar: boolean;
  presentation: boolean;
  mine: boolean;
  /** Uthyrningar, while the church has rentals on (calendar/Rentals.tsx). */
  rentals: boolean;
}
const NONE: StartFlags = { calendar: false, presentation: false, mine: false, rentals: false };
const KEY = 'start-filters';

/** The quick filters, kept on this device; a browser that keeps nothing starts with none. */
export function useStartFlags(): [StartFlags, (f: StartFlags) => void] {
  const [flags, setFlags] = useState<StartFlags>(() => {
    try {
      return { ...NONE, ...(JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<StartFlags>) };
    } catch {
      return NONE;
    }
  });
  const set = (f: StartFlags) => {
    setFlags(f);
    try {
      localStorage.setItem(KEY, JSON.stringify(f));
    } catch {
      // storage refused: the filters hold until the page is left
    }
  };
  return [flags, set];
}

/**
 * A filter as Gmail's and Material's filter chips (Lars, 2026-11-30): off, white with a hairline, not grey as the app's
 * buttons; on, a light blue with a tick in place of its icon, a choice that is on rather than a button pressed.
 */
function Chip({ on, icon, onClick, children }: { on: boolean; icon: ReactNode; onClick: () => void; children: ReactNode }) {
  return (
    <AppButton variant="plain" aria-pressed={on} className={`${CHIP} px-3.5 ${on ? CHIP_ON : CHIP_OFF}`} onClick={onClick}>
      {on ? <CheckIcon className="size-4" /> : icon}
      {children}
    </AppButton>
  );
}

/**
 * `date`: Datum, its chip and its dropdown (DateChip). Not over Vecka, which has its days and rooms instead. `rentals`:
 * the church has rentals on, and Uthyrningar is offered.
 */
export function StartFilters({ flags, onFlags, query, onQuery, date, rentals }: { flags: StartFlags; onFlags: (f: StartFlags) => void; query: string; onQuery: (q: string) => void; date: ReactNode; rentals: boolean }) {
  const flip = (k: keyof StartFlags) => onFlags({ ...flags, [k]: !flags[k] });
  // Always shown (Lars, 2026-11-28): three are few enough, and Mina is worth seeing; a button to show them would cost a
  // tap and hide them from whoever has not found it.
  return (
    // Room under it, so the search and the filters stand apart from the list (Lars, 2026-11-28).
    <div className="flex flex-wrap items-center gap-2 px-2 pb-3">
      <SimpleInput
        type="search"
        icon={<SearchIcon className="size-4" />}
        aria-label={t('start.search')}
        placeholder={t('start.search')}
        value={query}
        onChange={(e) => onQuery(e.target.value)}
        className="w-full sm:w-56 bg-stone-200/80! dark:bg-raised!"
      />
      {/* On a phone one row that scrolls sideways, under the search, out to the screen's edges (the page's 12 px and this
          row's 8 px): the chips start in line with the search and run to the edge, with room after the last. */}
      <div className="flex gap-2 overflow-x-auto [scrollbar-width:none] max-sm:-mx-5 max-sm:w-[calc(100%+2.5rem)] max-sm:pl-5 max-sm:after:content-[''] max-sm:after:w-3 max-sm:after:shrink-0">
        {/* Each with its icon, so the row reads as one set of filters (Lars, 2026-11-28). */}
        {date}
        {rentals && (
          <Chip on={flags.rentals} icon={<KeyIcon className="size-4" />} onClick={() => flip('rentals')}>
            {t('start.rentals')}
          </Chip>
        )}
        <Chip on={flags.presentation} icon={<DesktopIcon className="size-4" />} onClick={() => flip('presentation')}>
          {t('start.withPresentation')}
        </Chip>
        <Chip on={flags.mine} icon={<UserIcon className="size-4" />} onClick={() => flip('mine')}>
          {t('start.mine')}
        </Chip>
        {/* Rensa while one is on, so it shows the list is narrowed, and the way back to all (Lars, 2026-11-30). */}
        {(flags.calendar || flags.presentation || flags.mine || (rentals && flags.rentals)) && (
          <AppButton variant="plain" className="shrink-0 h-8 touch:h-9 px-2 text-sm cursor-pointer text-sky-600 dark:text-sky-400 hover:text-sky-700 dark:hover:text-sky-300" onClick={() => onFlags(NONE)}>
            {t('start.clearFilters')}
          </AppButton>
        )}
      </div>
    </div>
  );
}
