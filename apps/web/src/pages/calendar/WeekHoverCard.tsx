import { useEffect, useId, useRef, useState, type MouseEvent } from 'react';
import { createPortal } from 'react-dom';
import { t } from '../../i18n.ts';
import { fullDate } from '../dashboard.ts';
import type { WeekEvent } from './week.ts';

// A card with more of an event, beside its block in Vecka once the mouse has rested on it half a second (Lars,
// 2026-12-13, variant E of a mockup): its title whole, its day and times, where it is, its note and its filled fields.
// Only where there is a mouse; the block opens the event as before. On the page's body, so the week's scrolling and
// the block's clipping do not cut it; scrolling hides it.

const DELAY = 500; // ms the mouse rests on a block before its card shows: not every pass over the week opens one
const WIDTH = 240; // px
const GAP = 8; // px

/** The card's handlers for an event's block, the card itself while it shows, and the id the block is described by. */
export function useHoverCard(event: WeekEvent) {
  const [at, setAt] = useState<DOMRect | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const id = useId();
  useEffect(() => () => window.clearTimeout(timer.current), []);
  useEffect(() => {
    if (!at) return;
    const hide = () => setAt(null);
    window.addEventListener('scroll', hide, true);
    return () => window.removeEventListener('scroll', hide, true);
  }, [at]);
  const onMouseEnter = (e: MouseEvent<HTMLElement>) => {
    if (!window.matchMedia('(hover: hover)').matches) return;
    const block = e.currentTarget;
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setAt(block.getBoundingClientRect()), DELAY);
  };
  const onMouseLeave = () => {
    window.clearTimeout(timer.current);
    setAt(null);
  };
  const card = at && createPortal(<HoverCard id={id} event={event} at={at} />, document.body);
  return { handlers: { onMouseEnter, onMouseLeave, 'aria-describedby': at ? id : undefined }, card };
}

/** The times as the event's page writes them: "08:30–10:00", or Hela dagen. */
function timesOf(e: WeekEvent): string {
  if (!e.time) return t('event.allDay');
  return e.endTime ? `${e.time}–${e.endTime}` : e.time;
}

function HoverCard({ id, event, at }: { id: string; event: WeekEvent; at: DOMRect }) {
  // At the block's right, or its left where the window ends; level with its top, kept inside the window.
  const left = at.right + GAP + WIDTH <= window.innerWidth ? at.right + GAP : Math.max(GAP, at.left - GAP - WIDTH);
  const top = Math.min(Math.max(GAP, at.top), window.innerHeight - 160);
  return (
    <div
      id={id}
      role="tooltip"
      data-testid="week-hover-card"
      className="fixed z-50 pointer-events-none rounded-xl px-3 py-2 text-xs leading-relaxed bg-white text-stone-900 dark:bg-stone-800 dark:text-stone-100 shadow-lg ring-[0.5px] ring-black/10 dark:ring-white/10"
      style={{ left, top, width: WIDTH }}
    >
      <p className="text-[13px] font-semibold leading-snug">{event.title || t('calendar.untitled')}</p>
      <p className="text-stone-500 dark:text-stone-400">{[event.date && fullDate(event.date), timesOf(event)].filter(Boolean).join(' · ')}</p>
      {event.where && <p>{event.where}</p>}
      {event.note && <p className="text-stone-500 dark:text-stone-400 line-clamp-2">{event.note}</p>}
      {event.filled?.map((f) => (
        <p key={f.name} className="truncate">
          <span className="text-stone-500 dark:text-stone-400">{f.name}:</span> {f.text}
        </p>
      ))}
    </div>
  );
}
