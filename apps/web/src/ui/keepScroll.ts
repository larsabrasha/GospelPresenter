import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { cameBack } from './cameBack.ts';

/** Where each kept page was scrolled to, for this window's life. */
const positions = new Map<string, number>();

/** How many rows each kept page's growing list had drawn (ui/growing.ts). */
const drawn = new Map<string, number>();

/** How long a page coming back tries to reach its place while its rows still load. */
const RESTORE_MS = 2000;

const Page = createContext<string | null>(null);

/**
 * The page a PageContainer is in, as its path (App.tsx): the page under Inställningar and the one in it each their own,
 * as both are in the window at once.
 */
export const ScrollPage = Page.Provider;

/** The path of the page this is drawn in, or null outside one. */
export const usePagePath = () => useContext(Page);

/** The key a PageContainer keeps its scroll under, for the list in it (useKeptRows). */
const Kept = createContext<string | undefined>(undefined);
export const KeptScroll = Kept.Provider;

/**
 * How many rows a list drawn as far as it is seen starts with (ui/growing.ts): as many as it had drawn when its page
 * was left, when the page is gone back to, so the rows above the kept place are drawn and it is reached exactly (Lars,
 * 2026-12-11: back to Lista scrolled far down, only its first rows were drawn and the place was missed); `first`
 * otherwise. And `note`, which keeps how many it has drawn.
 */
export function useKeptRows(first: number) {
  const key = useContext(Kept);
  const [start] = useState(() => (key && cameBack() ? (drawn.get(key) ?? first) : first));
  const note = useCallback((n: number) => void (key && drawn.set(key, n)), [key]);
  return [start, note] as const;
}

/**
 * A page's scroll kept while the page is left and gone back to (Lars, 2026-12-11: back from an event, the start page's
 * list stood at its top; every page so): under its path, and `part` where a page has more than one (the start page's
 * views). Only going back puts it there again, as a browser does (router.ts `cameBack`); a page opened anew, from a
 * menu or a link, starts at its top. The list reads its rows after it is drawn, so the place is set again as the page grows, until it is reached,
 * the person scrolls, or two seconds pass. Outside a ScrollPage nothing is kept.
 */
export function useKeptScroll(part?: string) {
  const page = useContext(Page);
  const key = page === null ? undefined : part ? `${page}:${part}` : page;
  const scroller = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = scroller.current;
    if (!el || !key) return;
    const target = positions.get(key) ?? 0;
    let restoring = target > 0 && cameBack();
    const grown = new ResizeObserver(() => place());
    // A hand on the page (a wheel, a touch, a click, a key, typing in its search) takes over: it is never pulled back.
    const HANDS = ['wheel', 'touchstart', 'pointerdown', 'keydown', 'input'] as const;
    const stop = () => {
      restoring = false;
      grown.disconnect();
      for (const h of HANDS) el.removeEventListener(h, stop);
    };
    // Only once the page is tall enough to stand there: a page still filling, or one a search made shorter, is left
    // alone, so its list is not drawn again at every change of height (library-performance.spec).
    const place = () => {
      if (!restoring || el.scrollHeight - el.clientHeight < target) return;
      el.scrollTop = target;
      stop();
    };
    const save = () => {
      if (!restoring) positions.set(key, el.scrollTop);
    };
    for (const h of HANDS) el.addEventListener(h, stop, { passive: true });
    el.addEventListener('scroll', save, { passive: true });
    if (restoring && el.firstElementChild) grown.observe(el.firstElementChild);
    place();
    const timer = setTimeout(stop, RESTORE_MS);
    return () => {
      stop();
      clearTimeout(timer);
      el.removeEventListener('scroll', save);
    };
  }, [key]);
  return { scroller, key };
}
