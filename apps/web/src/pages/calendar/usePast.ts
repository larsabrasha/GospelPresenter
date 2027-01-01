import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useDataReading } from '../../db/react.tsx';
import type { ReadDb } from '../../db/share.ts';
import { cameBack, startAfresh } from '../../ui/cameBack.ts';
import { currentRoute, NAVIGATED } from '../../ui/router.ts';
import { scrollerOf } from '../../ui/windowed.ts';
import { calendarTable, CALENDAR_READS, type Scope, type TableData } from './data.ts';
import { earlierWeeks } from './week.ts';

// Visa tidigare in Lista and Tabell (docs/planning.md; issue 156): how many weeks of what has been are shown, the
// reading of it, and the page held still as they come and go. What one looks at stays where it is on the screen: the
// place of what is right under the earlier weeks is measured before they are drawn and the page scrolled by as much as
// it moved, before the browser paints.

/** How many weeks a press adds. */
const WEEKS = 4;

/** What each view had shown as the start page was left, for the way back to it: its weeks, and the room under it. */
const kept = new Map<string, { weeks: number; room: number }>();

/** What has been, of the start page's view: how much of it is asked for. */
export interface Past {
  /** Whether the button shows: the view lists what is coming, and something has been. */
  offered: boolean;
  view: string;
  /** How many weeks are asked for; 0, none. */
  weeks: number;
  /** Whether the page is held still as they go: they were put away by the button, not by a new start at today. */
  hold: boolean;
  more: () => void;
  hide: () => void;
}

/**
 * How many weeks of what has been view `view` shows, `on` while it lists what is coming (not Vecka, Datum or a search)
 * and `any` while there is something behind it. None as the page opens, as another view or another filter (`filters`, a
 * text that changes with them) is chosen and as the start page is pressed on itself (the church's name): a list opened to
 * show today's service starts at today, and the weeks another filter lets through would push today out of view. As many
 * as when the page was left, on going back to it from an event.
 */
export function usePast(view: string, filters: string, on: boolean, any: boolean): Past {
  const [open, setOpen] = useState(() => ({ view, filters, weeks: cameBack() ? (kept.get(view)?.weeks ?? 0) : 0, hold: false }));
  if (open.view !== view || open.filters !== filters || (!on && open.weeks)) setOpen({ view, filters, weeks: 0, hold: false });
  useEffect(() => {
    const home = () => {
      if (currentRoute().page === 'presentations' && !cameBack()) setOpen((o) => (o.weeks ? { ...o, weeks: 0, hold: false } : o));
    };
    addEventListener(NAVIGATED, home);
    return () => removeEventListener(NAVIGATED, home);
  }, []);
  const weeks = on && open.view === view && open.filters === filters ? open.weeks : 0;
  const set = (n: number) => {
    startAfresh();
    setOpen({ view, filters, weeks: n, hold: true });
  };
  return { offered: on && any, view, weeks, hold: open.hold, more: () => set(weeks + WEEKS), hide: () => set(0) };
}

/** All that has been, latest first, read only while some of it is shown: a church may have years of it. */
export const usePastRead = <D>(past: Past, today: string, load: (db: ReadDb, scope: Scope) => Promise<D>): D | undefined =>
  useDataReading<D | undefined>((db) => (past.weeks ? load(db, { today, past: true, subscribed: true }) : Promise.resolve(undefined)), [past.weeks > 0, today], CALENDAR_READS);

/**
 * The earlier weeks for Skriv ut…, the `weeks` the list shows: counted with the subscribed calendars' events, as there,
 * and printed without, as the coming ones are.
 */
export async function earlierToPrint(db: ReadDb, today: string, weeks: number, keep: (row: TableData['rows'][number]) => boolean): Promise<TableData> {
  if (!weeks) return { columns: [], rows: [] };
  const all = await calendarTable(db, { today, past: true, subscribed: true });
  return { columns: all.columns, rows: earlierWeeks(all.rows.filter(keep), weeks).weeks.flatMap((w) => w.rows).filter((r) => !r.subscribed) };
}

interface Row {
  id: string;
  date: string | null;
  time: string | null;
}

/** Event `id`'s link, or its row where that takes the focus itself; a subscribed calendar's in Tabell has neither. */
const focusableOf = (root: HTMLElement, id: string) => root.querySelector<HTMLElement>(`:is(a, [tabindex])[data-event="${CSS.escape(id)}"]`);

/** What stands still as the earlier weeks come or go: `el`, `top` down the window, in `scroller`; null, nothing to hold. */
interface Held {
  el: HTMLElement | null;
  top: number;
  scroller: HTMLElement;
  /** How many earlier events were shown before. */
  shown: number;
}

/**
 * Measures, right before the earlier weeks of `list` change, what is right under them: the oldest week shown as `more`
 * come, else what is from today on; none to hold when `bare`. Not to be held, a new start at today: the top instead.
 */
function holdStill(list: HTMLElement, more: boolean, hold: boolean, bare: boolean, count: number): Held | null {
  const el = (more ? list.querySelector<HTMLElement>('[data-earlier-week]') : null) ?? list.querySelector<HTMLElement>('[data-from-today]');
  const scroller = scrollerOf(el ?? list);
  if (!scroller) return null;
  if (!hold) {
    scroller.scrollTo({ top: 0 });
    return null;
  }
  // Chrome's own scroll anchoring would move it a second time.
  scroller.style.overflowAnchor = 'none';
  return { el: bare ? null : el, top: el?.getBoundingClientRect().top ?? 0, scroller, shown: more ? count : 0 };
}

/** Right after the change, before it is painted: the page scrolled so that what was held is where it was. */
function settle({ el, top, scroller }: Held, list: HTMLElement, room: HTMLElement, open: boolean) {
  if (!open) room.style.height = '0px';
  if (el?.isConnected) {
    scroller.scrollTop += el.getBoundingClientRect().top - top;
    // The list ends too soon to scroll that far: as much room under it as is missing. Twice, as Tabell's card first grows
    // to the page's height and only then scrolls.
    for (let i = 0; i < 2; i++) {
      const short = el.getBoundingClientRect().top - top;
      if (!open || short <= 0.5) break;
      room.style.height = `${Math.ceil(room.offsetHeight + short)}px`;
      scroller.scrollTop += short;
    }
  } else if (open) {
    // Nothing to hold: today's line to the middle, the latest right over it.
    const line = list.querySelector<HTMLElement>('[data-today-line]');
    const box = line && scrollerOf(line);
    const seen = box?.getBoundingClientRect();
    if (line && box && seen) box.scrollTop += line.getBoundingClientRect().top - seen.top - seen.height / 2;
  }
  scroller.style.overflowAnchor = '';
}

/**
 * The earlier weeks to draw, of `rows`, all that has been (usePastRead) latest first, those `keep` lets through. They
 * are drawn once read, in one go, and the page scrolled so that nothing on it moves; `bare`, with nothing from today on
 * to hold, it is scrolled so that the latest comes into view instead. The focus goes to the latest of those added, so ↑
 * goes on back in time, and as they are put away to the button. The list puts `root` on itself and `room` on an empty
 * element at its end, and marks its parts: `data-earlier-top` (EarlierRows.tsx), `data-earlier-week` on each of these
 * weeks, `data-today-line`, `data-from-today` on what is from today on, and `data-event` on a row's link.
 */
export function useEarlier<R extends Row>(past: Past, rows: R[] | undefined, keep: (row: R) => boolean, bare: boolean) {
  const { view, weeks: asked, hold } = past;
  const [drawn, setDrawn] = useState(asked);
  const fitting = useMemo(() => rows?.filter(keep), [rows, keep]);
  const { weeks, more } = useMemo(() => earlierWeeks(drawn && fitting ? fitting : [], drawn), [fitting, drawn]);
  const root = useRef<HTMLDivElement>(null);
  // Room kept under a list too short to scroll as far as the earlier weeks moved it; there until they are put away.
  const room = useRef<HTMLDivElement>(null);
  const [roomAtStart] = useState(() => (asked ? (kept.get(view)?.room ?? 0) : 0));
  useEffect(() => {
    // Another view opened starts at its top, wherever the one before was scrolled to.
    if (!cameBack() && root.current) scrollerOf(root.current)?.scrollTo({ top: 0 });
  }, []);
  useEffect(() => void kept.set(view, { weeks: drawn, room: room.current?.offsetHeight ?? roomAtStart }), [view, drawn, roomAtStart]);

  // What is measured before a change, for the one drawn with it.
  const held = useRef<Held | null>(null);
  const count = weeks.reduce((n, w) => n + w.rows.length, 0);
  useLayoutEffect(() => {
    if (asked === drawn || (asked && !rows)) return;
    if (root.current) held.current = holdStill(root.current, asked > 0, hold, bare && !drawn, count);
    // eslint-disable-next-line react/set-state-in-effect -- drawn only once the page before it is measured, in the same frame
    setDrawn(asked);
  }, [asked, hold, rows, drawn, bare, count]);
  useLayoutEffect(() => {
    const was = held.current;
    held.current = null;
    if (!was || !root.current || !room.current) return;
    settle(was, root.current, room.current, drawn > 0);
    // The latest of those added, newest first; put away, or none of them to open: the button, or what stands for it.
    const added = drawn ? weeks.flatMap((w) => w.rows).toReversed().slice(was.shown) : [];
    const list = root.current;
    const target = added.reduce<HTMLElement | null>((found, r) => found ?? focusableOf(list, r.id), null);
    (target ?? list.querySelector<HTMLElement>('[data-earlier-top]'))?.focus({ preventScroll: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once for each change of what is drawn, which `weeks` follows.
  }, [drawn]);

  return {
    root,
    room,
    roomAtStart,
    weeks,
    count,
    more,
    /** Shown or asked for and read, though nothing of it may fit. */
    open: drawn > 0,
    /** Gone back to with earlier weeks that are not read yet: the list waits, so its place is right at once. */
    waiting: drawn > 0 && !rows,
    /** The next weeks; a second press before they are drawn adds none. */
    show: () => asked === drawn && past.more(),
    hide: past.hide,
  };
}

export type Earlier = ReturnType<typeof useEarlier>;
