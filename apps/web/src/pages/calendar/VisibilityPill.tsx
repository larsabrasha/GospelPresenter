import type { Visibility } from '@gp/core';
import type { ReactNode } from 'react';
import { useDb } from '../../db/react.tsx';
import { t } from '../../i18n.ts';
import { AppButton } from '../../ui/AppButton.tsx';
import { useTrySave } from '../../ui/AutoSave.tsx';
import { Dropdown, MENU_ITEM } from '../../ui/Dropdown.tsx';
import { CheckIcon, ChevronDownIcon, GlobeIcon, LockClosedIcon } from '../../ui/icons.tsx';
import { EVENT_CHIP } from './eventChip.ts';

// Who may see an event outside the church (docs/planning.md; Lars, 2026-11-30): a pill under the event's title, Intern
// with a lock or Publik with a globe, always in sight, as a document's sharing is; a tap opens the two, each told
// under its name. Seldom changed, so not a row of the form.

const CHOICES: { key: Visibility; label: () => string; hint: () => string; icon: (className: string) => ReactNode }[] = [
  { key: 'hidden', label: () => t('event.internal'), hint: () => t('event.internalHint'), icon: (c) => <LockClosedIcon className={c} /> },
  { key: 'shown', label: () => t('event.publicShort'), hint: () => t('event.publicHint'), icon: (c) => <GlobeIcon className={c} /> },
];

export function VisibilityPill({ eventId, visibility }: { eventId: string; visibility: Visibility }) {
  const db = useDb();
  const trySave = useTrySave();
  const chosen = CHOICES.find((c) => c.key === visibility) ?? CHOICES[0]!;
  // Publik tinted, as a state worth seeing; Intern, the usual, outlined as the chips beside it: grey and filled, it
  // looked switched off (Lars, 2026-12-15).
  const shown = visibility === 'shown';
  return (
    <Dropdown
      menuClassName="w-72 p-1.5 rounded-xl!"
      button={{
        'aria-label': t('event.visibilityOf', { state: chosen.label() }),
        title: chosen.hint(),
        className: shown
          ? 'h-8 touch:h-9 px-2.5 sm:px-3 rounded-full text-sm inline-flex items-center gap-1.5 cursor-pointer bg-sky-500/12 text-sky-700 dark:bg-sky-400/15 dark:text-sky-300'
          : EVENT_CHIP,
      }}
      trigger={
        <>
          {chosen.icon(shown ? 'size-4' : 'size-4 shrink-0 text-stone-500 dark:text-stone-400')}
          {/* The word on a phone too: the chips under the title wrap, so none needs the room (Lars, 2026-12-02). */}
          <span>{chosen.label()}</span>
          <ChevronDownIcon className="size-3.5 opacity-70" />
        </>
      }
    >
      {CHOICES.map((c) => (
        <AppButton
          key={c.key}
          variant="plain"
          role="menuitemradio"
          aria-checked={c.key === visibility}
          className={`${MENU_ITEM} items-start rounded-lg px-3! whitespace-normal!`}
          onClick={() => void trySave(db.mutate('updateEvent', { id: eventId, visibility: c.key, at: Date.now() }))}
        >
          {c.icon('size-5 shrink-0 mt-0.5')}
          <span className="flex-1 min-w-0">
            <span className="block font-medium">{c.label()}</span>
            <span className="block text-xs text-stone-500 dark:text-stone-400">{c.hint()}</span>
          </span>
          {c.key === visibility && <CheckIcon className="size-4 shrink-0 mt-0.5 text-sky-600 dark:text-sky-400" />}
        </AppButton>
      ))}
    </Dropdown>
  );
}
