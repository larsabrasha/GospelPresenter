import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { useKeptRows } from './keepScroll.ts';

// A long list drawn from its top only as far as it is seen (2026-12-09: Tabell's 1 000 coming events took half a second
// to draw, at a tablet's speed two and a half): the rows down to a screen below the view at once, more as the page
// scrolls down to them, and room kept under them for the rest, as tall as they would be by the rows drawn, so the
// scrollbar is about the whole list's. For rows of any height, unlike useWindowed (ui/windowed.ts); a row once drawn
// stays, so what was drawn keeps its focus and its state.

/** Rows drawn at first, whatever the view. */
export const FIRST = 30;

/**
 * How many of `count` rows to draw (`shown`), two refs: `list`, round the rows drawn, and `room`, an empty element
 * after it, given the height of the rows not drawn; and `drawTo`, which draws at least so many (a jump down the list).
 * `from`, where the rows counted begin within `list`, when others stand over them there (Tabell's earlier weeks).
 */
export function useGrowing<T extends HTMLElement>(count: number, from?: RefObject<HTMLElement | null>) {
  // As many as when its page was left, on going back to it (keepScroll.ts).
  const [start, note] = useKeptRows(FIRST);
  const [drawn, setDrawn] = useState(start);
  useEffect(() => note(drawn), [drawn, note]);
  const list = useRef<T>(null);
  const room = useRef<HTMLDivElement>(null);
  const shown = Math.min(drawn, count);
  useLayoutEffect(() => {
    const el = list.current;
    if (!el) return;
    // At every scroll of the page, not at the next frame: a window not in front (a hidden test window) draws none.
    const measure = () => {
      const box = el.getBoundingClientRect();
      const row = shown ? (box.bottom - (from?.current?.getBoundingClientRect().top ?? box.top)) / shown : 0;
      if (room.current) room.current.style.height = `${Math.round(row * (count - shown))}px`;
      // A screen below the view drawn, so a scroll finds its rows there; the rows that takes, worked out at once.
      const missing = innerHeight * 2 - box.bottom;
      if (shown < count && missing > 0 && row > 0) setDrawn(Math.min(count, shown + Math.ceil(missing / row)));
    };
    measure();
    document.addEventListener('scroll', measure, { capture: true, passive: true });
    addEventListener('resize', measure);
    return () => {
      document.removeEventListener('scroll', measure, { capture: true });
      removeEventListener('resize', measure);
    };
  }, [count, shown, from]);
  const drawTo = useCallback((n: number) => setDrawn((was) => Math.max(was, n)), []);
  return { shown, list, room, drawTo };
}
