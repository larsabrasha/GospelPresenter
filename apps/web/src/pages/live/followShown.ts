import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';
import { followsShown, scrollToTapped } from '../../live/liveList.ts';

/** What scrolls `list`: itself, or with `whole` (useWholePage in ui/useWide.ts) the page it is in (PhoneLive). */
export function scrollerOf(list: HTMLElement | null, whole: boolean): HTMLElement | null {
  return whole ? (list?.parentElement ?? null) : list;
}

/** Whether most of the live picture is in view in `page`, which it is at the top of, with Släck beside it. */
export function pictureSeen(page: HTMLElement): boolean {
  const picture = page.querySelector('[data-live-picture]')?.getBoundingClientRect();
  return !!picture && picture.bottom - page.getBoundingClientRect().top > picture.height / 2;
}

/**
 * A tap on a slide in the list: its item, and its key as `shownKey` has it once it is shown. A new object for each tap,
 * set together with what it shows, so it counts only in the render it causes: one that was not sent, or showed what was
 * shown already, is not taken for a later change made elsewhere.
 */
export interface SlideTap {
  itemId: string;
  key: string;
}

/**
 * How a list of slides scrolls while presenting, the same on a computer and a phone: to the slide shown (it carries
 * `data-current="true"`; before presenting the one picked, `data-picked="true"`), once for each slide shown, there at once on opening and glided to after (Lars,
 * 2026-11-02), unless it was tapped (`tap`; liveList.ts `followsShown`), when a phone's list (`phone`) only shows the
 * whole of one tapped half out of view (issue 118), also one shown already; and at once to an item's
 * section (`data-item`) each time a new `toItem` is given, the same item chosen again too, as soon as it is `there`, in the list. `margin` is the room kept above the
 * slide under its section's sticky heading. With `hold` (a phone's user looking at another item, Lars 2026-11-26) a
 * new slide shown is not followed; nor, where the whole page scrolls (`whole`), while the live picture is in view: it
 * shows the slide, with Släck beside it. When the list scrolls again after the whole page did (zoomed out), it is at its
 * top, so it opens anew, at the slide.
 */
export function useFollowShown(
  box: RefObject<HTMLElement | null>,
  tap: SlideTap | null,
  shownKey: string,
  { margin, toItem, there, phone, hold, whole }: { margin: number; toItem: { id: string } | null; there: boolean; phone: boolean; hold: boolean; whole: boolean },
) {
  const followed = useRef<string | null>(null);
  const lastTap = useRef(tap);
  useLayoutEffect(() => {
    if (!whole) return;
    return () => {
      followed.current = null;
    };
  }, [whole]);
  useLayoutEffect(() => {
    const byTap = tap !== lastTap.current && tap?.key === shownKey;
    lastTap.current = tap;
    if (followed.current === shownKey && !byTap) return;
    const opening = followed.current === null;
    followed.current = shownKey;
    const el = scrollerOf(box.current, whole);
    const picked = shownKey.startsWith('picked:');
    // The outlined slide when it is the one followed: while presenting the shown one is there too, outlined in red.
    const slide = el?.querySelector<HTMLElement>(picked ? '[data-picked="true"]' : '[data-current="true"], [data-picked="true"]');
    if (!el || !slide || (hold && !opening && !byTap) || (whole && !picked && pictureSeen(el))) return;
    const top = slide.getBoundingClientRect().top - el.getBoundingClientRect().top;
    // The sticky heading as it is drawn (an item's … makes it taller), so the slide's ring is never under it; none sticks
    // where the whole page scrolls.
    const heading = whole ? 0 : (slide.closest('section')?.querySelector<HTMLElement>('[data-heading]')?.offsetHeight ?? 0);
    const place = { top, bottom: top + slide.offsetHeight, viewHeight: el.clientHeight, headingHeight: heading };
    const by = byTap && phone ? scrollToTapped(place, 8) : followsShown({ byTap, ...place }) ? top - heading - (whole ? 8 : margin) : 0;
    if (by) el.scrollTo({ top: el.scrollTop + by, behavior: opening ? 'instant' : 'smooth' });
  }, [box, tap, shownKey, margin, phone, hold, whole]);

  // An item just added is named before the list has it, so the list goes there once it does (`there`), once for each.
  const wentTo = useRef<{ id: string } | null>(null);
  useEffect(() => {
    if (!toItem || !there || wentTo.current === toItem) return;
    const el = scrollerOf(box.current, whole);
    const section = el?.querySelector<HTMLElement>(`[data-item="${toItem.id}"]`);
    if (!el || !section) return;
    wentTo.current = toItem;
    // There at once, not glided: an item chosen in the running order jumps to its slides (Lars, 2026-11-24).
    el.scrollTo({ top: el.scrollTop + section.getBoundingClientRect().top - el.getBoundingClientRect().top, behavior: 'instant' });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a window that changes does not go back to what was added
  }, [box, toItem, there]);
}
