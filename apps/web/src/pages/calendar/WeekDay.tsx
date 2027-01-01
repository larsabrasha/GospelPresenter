import { locale, t } from '../../i18n.ts';
import { AppButton } from '../../ui/AppButton.tsx';
import { DesktopIcon, GlobeIcon } from '../../ui/icons.tsx';
import { href } from '../../ui/router.ts';
import type { EventRow, Room } from './data.ts';
import type { Tone } from './tones.ts';
import { NO_ROOM, weekendTint, type Block, type Day, type WeekEvent } from './week.ts';
import { useHoverCard } from './WeekHoverCard.tsx';

// One day of Vecka (docs/planning.md, "Vecka"): its hours, a button each to book a free one, the events' blocks in their
// calendars' colours (docs/calendars.md; Lars, 2026-12-07, in place of their rooms'), each naming its rooms, and the
// time now. The week shows seven beside each other, a phone one.

/** What a day draws its blocks with: the church's rooms, to name them, and an event's colour, its calendar's. */
export interface Look {
  rooms: Room[];
  tone: (e: EventRow) => Tone;
}

export const roomName = (rooms: Room[], id: string): string => (id === NO_ROOM ? t('week.noRoom') : (rooms.find((r) => r.id === id)?.name ?? ''));

/** Where an event's block leads: its page; a subscribed calendar's event opens nothing (docs/calendars.md). */
const linkOf = (e: EventRow) => (e.subscribed ? {} : { href: href({ page: 'event', id: e.id }) });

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

/** An event's block in its calendar's colour, naming its rooms; it opens the event. A room taken twice at once is ringed in red. */
function EventBlock({ block, look, top, height }: { block: Block; look: Look; top: number; height: number }) {
  const { event } = block;
  const { handlers, card } = useHoverCard(event);
  // Its rooms named, none for an event without one (Lars, 2026-12-10: Utan lokal on its block was noise; the filter has it).
  const where = block.rooms.filter((id) => id !== NO_ROOM).map((id) => roomName(look.rooms, id)).join(', ');
  const meta = [event.time, where, event.note].filter(Boolean).join(' · ');
  // A link, or a box for what opens nothing.
  const Block = (event.subscribed ? 'div' : 'a') as 'a';
  return (
    <Block
      {...linkOf(event)}
      {...handlers}
      data-block={block.room}
      className={`absolute box-border rounded-md px-1.5 py-1 text-xs leading-snug overflow-hidden no-underline ${look.tone(event).block} ${event.subscribed ? '' : look.tone(event).hover} ${block.clash ? 'ring-[1.5px] ring-inset ring-red-600 dark:ring-red-400' : ''}`}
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
      {card}
    </Block>
  );
}

/** A day as a button to book it names it: "tors 10 dec". */
const slotDay = (date: string) => new Date(`${date}T12:00`).toLocaleDateString(locale(), { weekday: 'short', day: 'numeric', month: 'short' });

const SLOT_FOCUS = 'focus-visible:outline-2 focus-visible:outline-sky-500 focus-visible:-outline-offset-2';

/** Day `date`: a button per hour to book it, the blocks over them, and a red line at `now` (minutes) when it is today. */
export function DayColumn({ date, day, look, start, end, row, now, onSlot }: { date: string; day: Day; look: Look; start: number; end: number; row: number; now: number | null; onSlot: (date: string, time: string) => void }) {
  const name = slotDay(date);
  const y = (m: number) => ((m - start * 60) / 60) * row;
  return (
    <div className={`relative border-l-[0.5px] border-separator ${weekendTint(date)}`} style={{ height: (end - start) * row }}>
      {/* A free hour's tooltip says what a click does, as its name does for a screen reader (Lars, 2026-12-13). */}
      {range(start, end).map((h) => (
        <AppButton
          key={h}
          variant="plain"
          aria-label={t('week.slot', { day: name, time: hourText(h) })}
          title={t('week.slot', { day: name, time: hourText(h) })}
          className={`block w-full border-t-[0.5px] border-stone-950/5 dark:border-white/5 hover:bg-sky-500/10 cursor-pointer ${SLOT_FOCUS}`}
          style={{ height: row }}
          onClick={() => onSlot(date, hourText(h))}
        />
      ))}
      {day.blocks.map((b) => (
        <EventBlock key={b.event.id} block={b} look={look} top={y(b.from)} height={y(b.to) - y(b.from)} />
      ))}
      {now !== null && now >= start * 60 && now < end * 60 && (
        <div aria-hidden className="absolute inset-x-0 h-0 border-t-2 border-red-500 pointer-events-none" style={{ top: y(now) }}>
          <span className="absolute -left-1 -top-[5px] size-2 rounded-full bg-red-500" />
        </div>
      )}
    </div>
  );
}

/**
 * The events of a day that have no time, as small links over its hours; with `onSlot` (a computer's Vecka) the room
 * around them a button that books an event without a time that day, as Apple's Calendar's all-day row (Lars, 2026-12-10),
 * 24 px of it free under the events, to be hit (issue 82; WCAG 2.5.8: 2 px were left beside one).
 */
export function AllDay({ date, day, look, onSlot }: { date: string; day: Day; look: Look; onSlot?: (date: string) => void }) {
  return (
    <div className={`relative flex flex-col gap-0.5 p-0.5 min-w-0 min-h-6 ${onSlot && day.allDay.length ? 'pb-6' : ''}`}>
      {onSlot && (
        <AppButton
          variant="plain"
          aria-label={t('week.allDaySlot', { day: slotDay(date) })}
          title={t('week.allDaySlot', { day: slotDay(date) })}
          className={`absolute inset-0 hover:bg-sky-500/10 cursor-pointer ${SLOT_FOCUS}`}
          onClick={() => onSlot(date)}
        />
      )}
      {day.allDay.map(({ event }) => (
        <AllDayItem key={event.id} event={event} look={look} />
      ))}
    </div>
  );
}

/** An event without a time in a day's row: its title, darker under the mouse, with its card after a rest. */
function AllDayItem({ event, look }: { event: WeekEvent; look: Look }) {
  const { handlers, card } = useHoverCard(event);
  const Item = (event.subscribed ? 'div' : 'a') as 'a';
  return (
    <Item {...linkOf(event)} {...handlers} className={`relative block truncate rounded px-1.5 py-0.5 text-xs font-semibold no-underline ${look.tone(event).block} ${event.subscribed ? '' : look.tone(event).hover}`}>
      {event.title || t('calendar.untitled')}
      {card}
    </Item>
  );
}
