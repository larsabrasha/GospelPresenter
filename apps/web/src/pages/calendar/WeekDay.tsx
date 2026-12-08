import { locale, t } from '../../i18n.ts';
import { AppButton } from '../../ui/AppButton.tsx';
import { DesktopIcon, GlobeIcon } from '../../ui/icons.tsx';
import { href } from '../../ui/router.ts';
import type { Room } from './data.ts';
import { NO_ROOM, type Block, type Day } from './week.ts';

// One day of Vecka (docs/planning.md, "Vecka"): its hours, a button each to book a free one, the events' blocks in their
// rooms' colours, and the time now. The week shows seven beside each other, a phone one.

/** A room's colour: its block, its dot, and the tick of its box in the list of rooms. */
export interface Tone {
  block: string;
  dot: string;
  accent: string;
}

// The colours differ in lightness as well as hue, and each block names its room, so colour is never all there is.
const TONES: Tone[] = [
  { block: 'bg-sky-500/15 text-sky-900 dark:bg-sky-400/25 dark:text-sky-100', dot: 'bg-sky-600', accent: '#0284c7' },
  { block: 'bg-orange-500/15 text-orange-900 dark:bg-orange-400/25 dark:text-orange-100', dot: 'bg-orange-600', accent: '#ea580c' },
  { block: 'bg-emerald-500/15 text-emerald-900 dark:bg-emerald-400/25 dark:text-emerald-100', dot: 'bg-emerald-600', accent: '#059669' },
  { block: 'bg-violet-500/15 text-violet-900 dark:bg-violet-400/25 dark:text-violet-100', dot: 'bg-violet-600', accent: '#7c3aed' },
  { block: 'bg-rose-500/15 text-rose-900 dark:bg-rose-400/25 dark:text-rose-100', dot: 'bg-rose-600', accent: '#e11d48' },
  { block: 'bg-amber-500/20 text-amber-900 dark:bg-amber-400/25 dark:text-amber-100', dot: 'bg-amber-600', accent: '#d97706' },
  { block: 'bg-teal-500/15 text-teal-900 dark:bg-teal-400/25 dark:text-teal-100', dot: 'bg-teal-600', accent: '#0d9488' },
  { block: 'bg-fuchsia-500/15 text-fuchsia-900 dark:bg-fuchsia-400/25 dark:text-fuchsia-100', dot: 'bg-fuchsia-600', accent: '#c026d3' },
];
const GREY: Tone = { block: 'bg-stone-500/15 text-stone-800 dark:bg-stone-400/20 dark:text-stone-100', dot: 'bg-stone-500', accent: '#78716c' };

/** Room `id`'s colour, by its place among the church's rooms; the events without a room are grey. */
export const toneOf = (rooms: Room[], id: string): Tone => (id === NO_ROOM ? GREY : (TONES[Math.max(0, rooms.findIndex((r) => r.id === id)) % TONES.length] ?? GREY));

export const roomName = (rooms: Room[], id: string): string => (id === NO_ROOM ? t('week.noRoom') : (rooms.find((r) => r.id === id)?.name ?? ''));

const hourText = (h: number) => `${String(h).padStart(2, '0')}:00`;
const range = (start: number, end: number) => Array.from({ length: end - start }, (_, i) => start + i);

/** The hours down the left of the days. */
export function HourLabels({ start, end, row }: { start: number; end: number; row: number }) {
  return (
    <div aria-hidden className="relative" style={{ height: (end - start) * row }}>
      {range(start, end).map((h) => (
        <span key={h} className="absolute right-2 text-[11px] text-stone-500 dark:text-stone-400 tabular-nums" style={{ top: h === start ? 4 : (h - start) * row - 7 }}>
          {hourText(h)}
        </span>
      ))}
    </div>
  );
}

/** An event's block in its first room's colour, naming its rooms; it opens the event. A room taken twice at once is ringed in red. */
function EventBlock({ block, rooms, top, height }: { block: Block; rooms: Room[]; top: number; height: number }) {
  const { event } = block;
  const meta = [event.time, block.rooms.map((id) => roomName(rooms, id)).join(', '), event.note].filter(Boolean).join(' · ');
  return (
    <a
      href={href({ page: 'event', id: event.id })}
      data-block={block.room}
      className={`absolute box-border rounded-md px-1.5 py-1 text-xs leading-snug overflow-hidden no-underline ${toneOf(rooms, block.room).block} ${block.clash ? 'ring-[1.5px] ring-inset ring-red-600 dark:ring-red-400' : ''}`}
      style={{ top: top + 1, height: Math.max(height - 2, 18), left: `calc(${(block.lane / block.lanes) * 100}% + 2px)`, width: `calc(${100 / block.lanes}% - 4px)` }}
    >
      <span className="flex items-center gap-1 font-semibold min-w-0">
        <span className="truncate">{event.title || t('calendar.untitled')}</span>
        {/* The screen of Lista's and Tabell's presentation button (Lars, 2026-12-07). */}
        {event.presentation && (
          <span role="img" aria-label={t('start.withPresentation')} title={t('start.withPresentation')} className="shrink-0">
            <DesktopIcon className="size-3 opacity-70" />
          </span>
        )}
        {event.visibility === 'shown' && (
          <span role="img" aria-label={t('event.publicShort')} title={t('event.publicShort')} className="shrink-0">
            <GlobeIcon className="size-3 opacity-70" />
          </span>
        )}
      </span>
      <span className="block truncate opacity-80">{meta}</span>
      {block.clash && <span className="inline-block mt-0.5 px-1.5 rounded-full bg-red-600 text-white text-[10px] font-bold">{t('week.clash')}</span>}
    </a>
  );
}

/** Day `date`: a button per hour to book it, the blocks over them, and a red line at `now` (minutes) when it is today. */
export function DayColumn({ date, day, rooms, start, end, row, now, onSlot }: { date: string; day: Day; rooms: Room[]; start: number; end: number; row: number; now: number | null; onSlot: (date: string, time: string) => void }) {
  const name = new Date(`${date}T12:00`).toLocaleDateString(locale(), { weekday: 'short', day: 'numeric', month: 'short' });
  const y = (m: number) => ((m - start * 60) / 60) * row;
  return (
    <div className="relative border-l-[0.5px] border-separator" style={{ height: (end - start) * row }}>
      {range(start, end).map((h) => (
        <AppButton
          key={h}
          variant="plain"
          aria-label={t('week.slot', { day: name, time: hourText(h) })}
          className="block w-full border-t-[0.5px] border-stone-950/5 dark:border-white/5 hover:bg-sky-500/10 cursor-pointer focus-visible:outline-2 focus-visible:outline-sky-500 focus-visible:-outline-offset-2"
          style={{ height: row }}
          onClick={() => onSlot(date, hourText(h))}
        />
      ))}
      {day.blocks.map((b) => (
        <EventBlock key={b.event.id} block={b} rooms={rooms} top={y(b.from)} height={y(b.to) - y(b.from)} />
      ))}
      {now !== null && now >= start * 60 && now < end * 60 && (
        <div aria-hidden className="absolute inset-x-0 h-0 border-t-2 border-red-500 pointer-events-none" style={{ top: y(now) }}>
          <span className="absolute -left-1 -top-[5px] size-2 rounded-full bg-red-500" />
        </div>
      )}
    </div>
  );
}

/** The events of a day that have no time, as small links over its hours. */
export function AllDay({ day, rooms }: { day: Day; rooms: Room[] }) {
  return (
    <div className="flex flex-col gap-0.5 p-0.5 min-w-0">
      {day.allDay.map(({ event, room }) => (
        <a key={event.id} href={href({ page: 'event', id: event.id })} className={`block truncate rounded px-1.5 py-0.5 text-xs font-semibold no-underline ${toneOf(rooms, room).block}`}>
          {event.title || t('calendar.untitled')}
        </a>
      ))}
    </div>
  );
}
