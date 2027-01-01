import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';
import { followsShown } from '../../live/liveList.ts';

/** What scrolls `list`: itself, or with `whole` (useWholePage in ui/useWide.ts) the page it is in (PhoneLive). */
export function scrollerOf(list: HTMLElement | null, whole: boolean): HTMLElement | null {
  return whole ? (list?.parentElement ?? null) : list;
}

/** Whether most of the live picture is in view in `page`, which it is at the top of, with Släck beside it. */
function pictureSeen(page: HTMLElement): boolean {
  const picture = page.querySelector('[data-live-picture]')?.getBoundingClientRect();
  return !!picture && picture.bottom - page.getBoundingClientRect().top > picture.height / 2;
}

/**
 * How a list of slides scrolls while presenting, the same on a computer and a phone: to the slide shown (it carries
 * `data-current="true"`; before presenting the one picked, `data-picked="true"`), once for each slide shown, there at once on opening and glided to after (Lars,
 * 2026-11-02), unless it was tapped where it already shows (liveList.ts `followsShown`); and at once to an item's
 * section (`data-item`) each time a new `toItem` is given, the same item chosen again too. `margin` is the room kept above the
 * slide under its section's sticky heading. With `hold` (a phone's user looking at another item, Lars 2026-11-26) a
 * new slide shown is not followed; nor, where the whole page scrolls (`whole`), while the live picture is in view: it
 * shows the slide, with Släck beside it. When the window comes to scroll the other way (zoomed, turned), what scrolls now
 * is at its top, so the slide is gone to again. Returns what to call when a tap shows a slide.
 */
export function useFollowShown(box: RefObject<HTMLElement | null>, shownKey: string, margin: number, toItem: { id: string } | null, hold = false, whole = false) {
  const tapped = useRef(false);
  const followed = useRef<{ key: string; whole: boolean } | null>(null);
  useLayoutEffect(() => {
    const before = followed.current;
    const opening = before === null;
    const turned = !opening && before.whole !== whole;
    if (before?.key === shownKey && !turned) return;
    followed.current = { key: shownKey, whole };
    const el = scrollerOf(box.current, whole);
    const picked = shownKey.startsWith('picked:');
    // The outlined slide when it is the one followed: while presenting the shown one is there too, outlined in red.
    const slide = el?.querySelector<HTMLElement>(picked ? '[data-picked="true"]' : '[data-current="true"], [data-picked="true"]');
    const byTap = tapped.current;
    tapped.current = false;
    if (!el || !slide || (!turned && ((hold && !opening) || (whole && !picked && pictureSeen(el))))) return;
    const top = slide.getBoundingClientRect().top - el.getBoundingClientRect().top;
    // The sticky heading as it is drawn (an item's … makes it taller), so the slide's ring is never under it; none sticks
    // where the whole page scrolls.
    const heading = whole ? 0 : (slide.closest('section')?.querySelector<HTMLElement>('[data-heading]')?.offsetHeight ?? 0);
    if (followsShown({ byTap, top, bottom: top + slide.offsetHeight, viewHeight: el.clientHeight, headingHeight: heading }))
      el.scrollTo({ top: el.scrollTop + top - heading - (whole ? 8 : margin), behavior: opening || turned ? 'instant' : 'smooth' });
  }, [box, shownKey, margin, hold, whole]);

  useEffect(() => {
    const el = scrollerOf(box.current, whole);
    const section = toItem ? el?.querySelector<HTMLElement>(`[data-item="${toItem.id}"]`) : null;
    // There at once, not glided: an item chosen in the running order jumps to its slides (Lars, 2026-11-24).
    if (el && section) el.scrollTo({ top: el.scrollTop + section.getBoundingClientRect().top - el.getBoundingClientRect().top, behavior: 'instant' });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a window that changes does not go back to what was added
  }, [box, toItem]);

  return () => {
    tapped.current = true;
  };
}
