import { useEffect, useRef, useState } from 'react';

// The start page's filter chips (Lars, 2026-11-30): their look, and the dropdown a chip opens under itself (Datum's
// month, Vecka's rooms).

/** A filter chip, as Gmail's and Material's: white with a hairline while off, light blue while on. */
export const CHIP = 'shrink-0 h-8 touch:h-9 rounded-full text-sm inline-flex items-center gap-1.5 cursor-pointer ring-1 ring-inset';
export const CHIP_ON = 'bg-sky-500/12 ring-sky-500/40 text-sky-800 dark:bg-sky-400/18 dark:ring-sky-400/40 dark:text-sky-100';
export const CHIP_OFF = 'bg-surface ring-stone-950/12 text-stone-700 hover:bg-stone-100 dark:bg-transparent dark:ring-white/15 dark:text-stone-200 dark:hover:bg-white/[0.06]';

/** The dropdown's box: fixed, as wide as `width`, kept inside the window on a phone. */
export const POPOVER = 'fixed z-50 p-3 space-y-2 rounded-2xl bg-white dark:bg-raised shadow-xl ring-1 ring-black/5 dark:ring-white/10 text-stone-900 dark:text-stone-100';

/**
 * A dropdown under a chip's button: where it stands while open, null while closed. A press outside, Escape (focus back
 * on the button), the page scrolling under it or the window resized closes it; it stands fixed, out of a row that
 * scrolls sideways.
 */
export function usePopover(width: number) {
  const [at, setAt] = useState<{ top: number; left: number } | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!at) return;
    const inside = (e: Event) => !!box.current?.contains(e.target as Node) || !!button.current?.contains(e.target as Node);
    const press = (e: PointerEvent) => !inside(e) && setAt(null);
    const scroll = (e: Event) => !inside(e) && setAt(null);
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      setAt(null);
      button.current?.focus();
    };
    const resize = () => setAt(null);
    document.addEventListener('pointerdown', press, true);
    document.addEventListener('scroll', scroll, true);
    document.addEventListener('keydown', key, true);
    window.addEventListener('resize', resize);
    return () => {
      document.removeEventListener('pointerdown', press, true);
      document.removeEventListener('scroll', scroll, true);
      document.removeEventListener('keydown', key, true);
      window.removeEventListener('resize', resize);
    };
  }, [at]);

  const toggle = () => {
    if (at) return setAt(null);
    const r = button.current!.getBoundingClientRect();
    setAt({ top: r.bottom + 6, left: Math.max(8, Math.min(r.left, innerWidth - width - 8)) });
  };
  const style = at ? { top: at.top, left: at.left, width, maxWidth: 'calc(100vw - 16px)' } : undefined;
  return { open: !!at, toggle, close: () => setAt(null), button, box, style };
}

/** A row of a dropdown's list of boxes to tick (Kalendrar, Lokaler): the box and its name, lit under the pointer. */
export const TICK_ROW = 'flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg cursor-pointer hover:bg-stone-200/60 dark:hover:bg-white/[0.06]';
