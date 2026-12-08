import { t } from '../../i18n.ts';
import { AppButton } from '../../ui/AppButton.tsx';
import { CheckIcon } from '../../ui/icons.tsx';
import { CalendarDot } from '../calendar/CalendarPill.tsx';
import type { Calendar } from '../calendar/data.ts';
import { toneOf } from '../calendar/tones.ts';

// Vilka kalendrar (docs/calendars.md): which of the church's calendars a calendar link holds, in Skapa kalenderlänk, in
// a link changed afterwards, and in Publik kalender. Alla kalendrar (null) holds those made later too; ticking a
// calendar holds only those ticked, and the last one unticked is all again: a link holds one at least.

/** A box ticked or not, in the calendar's colour while it has one. */
function Box({ on, color }: { on: boolean; color?: number }) {
  if (!on) return <span aria-hidden className="size-5 shrink-0 rounded-md border-[1.5px] border-stone-400 dark:border-stone-500" />;
  return (
    <span aria-hidden className={`size-5 shrink-0 rounded-md grid place-items-center text-white ${color === undefined ? 'bg-sky-600 dark:bg-sky-500' : toneOf(color).dot}`}>
      <CheckIcon className="size-3.5" />
    </span>
  );
}

/** `calendars`: the church's; `value`: the ids held, or null for all. */
export function FeedCalendars({ calendars, value, onChange, className = '' }: { calendars: Calendar[]; value: string[] | null; onChange: (v: string[] | null) => void; className?: string }) {
  const flip = (id: string) => {
    if (value === null) return onChange([id]);
    const next = value.includes(id) ? value.filter((x) => x !== id) : [...value, id];
    onChange(next.length ? next : null);
  };
  const row = 'w-full flex items-center gap-3 px-4 py-2.5 text-left cursor-pointer hover:bg-stone-200/60 dark:hover:bg-white/[0.06]';
  return (
    <div role="group" aria-label={t('calendarFeeds.which')} className={`flex flex-col [&>*+*]:border-t-[0.5px] [&>*+*]:border-separator ${className}`}>
      <AppButton variant="plain" role="checkbox" aria-checked={value === null} className={row} onClick={() => onChange(null)}>
        <span className="flex-1 min-w-0">
          <span className="block font-medium">{t('calendars.all')}</span>
          <span className="block text-xs text-stone-500 dark:text-stone-400">{t('calendars.allHint')}</span>
        </span>
        <Box on={value === null} />
      </AppButton>
      {calendars.map((c) => {
        const on = !!value?.includes(c.id);
        return (
          <AppButton key={c.id} variant="plain" role="checkbox" aria-checked={on} className={row} onClick={() => flip(c.id)}>
            <CalendarDot color={c.color} />
            <span className="flex-1 min-w-0 truncate">{c.name}</span>
            <Box on={on} color={c.color} />
          </AppButton>
        );
      })}
    </div>
  );
}

/** What a link's calendars are, said short: Alla kalendrar, the names of those held, or how many (another church's). */
export function calendarsText(value: string[] | null, calendars: Calendar[] | null): string {
  if (value === null) return t('calendars.all');
  const names = calendars ? calendars.filter((c) => value.includes(c.id)).map((c) => c.name) : [];
  return names.length ? names.join(', ') : t('calendars.some', { n: value.length });
}
