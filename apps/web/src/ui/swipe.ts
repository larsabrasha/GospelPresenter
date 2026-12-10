import { useRef, type MouseEvent, type PointerEvent } from 'react';
import { flushSync } from 'react-dom';

// A row of pages swiped sideways as iOS's Calendar swipes its weeks and days (Lars, 2026-12-10): the page before, the
// one shown and the one after side by side in a track, the shown one in view; a finger dragged sideways takes the
// track with it, so the next page comes into view as it moves, and let go it goes on to that page when dragged a
// quarter of the way or flicked, else back. A drag up or down is the page's scroll, left to the browser (`touch-pan-y`).

/** The room between two pages, in px. */
const GAP = 12;
/** How long the track takes to settle once let go. */
const SETTLE_MS = 250;
/** How far a finger moves before the drag is taken as sideways or as a scroll. */
const SLOP = 8;
/** A flick: px a ms at the end of the drag. */
const FLICK = 0.4;

/** Where the track stands: `page` -1, 0 or 1 in view, moved `dx` px by a finger. */
const at = (page: number, dx: number) => `translateX(calc(${-100 * (1 + page)}% - ${GAP * (1 + page)}px + ${dx}px))`;

/** The track's class and its place at rest, for its first draw. */
export const TRACK = { className: 'flex gap-3 *:w-full *:shrink-0 *:min-w-0', style: { transform: at(0, 0) } };

/**
 * A swipe between pages: `onPage(1)` the next, `onPage(-1)` the one before, once the track has settled there. `track` goes
 * on the row of three pages (TRACK), `area` on what is swiped, which clips it; a tap that was a drag clicks nothing.
 */
export function useSwipe(onPage: (by: -1 | 1) => void) {
  const track = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: number; x: number; y: number; dx: number; sideways: boolean | null; lastX: number; lastT: number; speed: number } | null>(null);
  const dragged = useRef(false);
  const settling = useRef(false);

  const place = (page: number, dx: number, animate: boolean) => {
    const el = track.current;
    if (!el) return;
    el.style.transition = animate ? `transform ${SETTLE_MS}ms cubic-bezier(0.25, 1, 0.5, 1)` : '';
    el.style.transform = at(page, dx);
  };
  // To the page, then the page made the shown one and the track back in the middle in the same frame (flushSync), so
  // what is in view does not move. A timer, not transitionend: a window not in front may run no transition.
  const settle = (by: -1 | 0 | 1) => {
    settling.current = true;
    place(by, 0, true);
    setTimeout(() => {
      if (by) flushSync(() => onPage(by));
      place(0, 0, false);
      settling.current = false;
    }, SETTLE_MS);
  };

  const area = {
    className: 'overflow-hidden touch-pan-y select-none',
    onPointerDown: (e: PointerEvent<HTMLElement>) => {
      dragged.current = false;
      if (settling.current || (e.pointerType === 'mouse' && e.button !== 0)) return;
      drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, sideways: null, lastX: e.clientX, lastT: e.timeStamp, speed: 0 };
    },
    onPointerMove: (e: PointerEvent<HTMLElement>) => {
      const d = drag.current;
      if (!d || d.id !== e.pointerId) return;
      const dx = e.clientX - d.x;
      const dy = e.clientY - d.y;
      if (d.sideways === null) {
        if (Math.hypot(dx, dy) < SLOP) return;
        d.sideways = Math.abs(dx) > Math.abs(dy);
        if (!d.sideways) {
          drag.current = null;
          return;
        }
        e.currentTarget.setPointerCapture(e.pointerId);
        dragged.current = true;
      }
      d.speed = (e.clientX - d.lastX) / Math.max(1, e.timeStamp - d.lastT);
      d.lastX = e.clientX;
      d.lastT = e.timeStamp;
      d.dx = dx;
      place(0, dx, false);
    },
    onPointerUp: (e: PointerEvent<HTMLElement>) => {
      const d = drag.current;
      drag.current = null;
      if (!d?.sideways || d.id !== e.pointerId) return;
      const quarter = (track.current?.offsetWidth ?? 0) / 4;
      settle(d.dx < -quarter || (d.speed < -FLICK && d.dx < 0) ? 1 : d.dx > quarter || (d.speed > FLICK && d.dx > 0) ? -1 : 0);
    },
    onPointerCancel: () => {
      const d = drag.current;
      drag.current = null;
      if (d?.sideways) settle(0);
    },
    // The click a drag ends in is not a tap on what it started on (a free hour, an event, a day).
    onClickCapture: (e: MouseEvent<HTMLElement>) => {
      if (!dragged.current) return;
      dragged.current = false;
      e.preventDefault();
      e.stopPropagation();
    },
  };
  return { track, area };
}
