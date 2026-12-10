import { useEffect, useLayoutEffect, useRef, useState, type ButtonHTMLAttributes, type KeyboardEvent, type ReactNode } from 'react';
import { AppButton } from './AppButton.tsx';

/**
 * A menu that opens under its button, or above it when it does not fit
 * (Components/Dropdown.razor). It is a popover, in the page's top layer, so no box around it that clips what overflows
 * it can cut it, a sheet's rounded group included (Lars, 2026-12-10: Ny händelse's Kalender opened into nothing); its
 * place is worked out here, under the button, its right edge at the button's (`align` start: its left). A click
 * outside, a choice in the menu or Escape closes it. `button` is the
 * button's own attributes: its label, its class. Opened from the keyboard,
 * focus moves to the first choice, the arrows move between the choices, and
 * Escape puts focus back on the button. A choice with `data-shortcut` is chosen by that key while the menu is open.
 */
export function Dropdown({
  button,
  trigger,
  children,
  menuClassName,
  className,
  align = 'end',
}: {
  button: ButtonHTMLAttributes<HTMLButtonElement> & { 'data-testid'?: string; 'data-add-menu'?: boolean };
  trigger: ReactNode;
  children: ReactNode;
  menuClassName?: string;
  className?: string;
  align?: 'start' | 'end';
}) {
  const [open, setOpen] = useState<false | 'mouse' | 'keyboard'>(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const items = () => [...(menuRef.current?.querySelectorAll<HTMLElement>(ITEMS) ?? [])];

  useEffect(() => {
    if (open === 'keyboard') menuRef.current?.querySelector<HTMLElement>(ITEMS)?.focus();
  }, [open]);

  // Shown in the top layer and put by its button: under it, or above it when there is more room there, cut to fit and
  // scrolled otherwise (utils.js positionDropdown), kept inside the window sideways. Put again as the page scrolls or the
  // window changes, so it stays with its button.
  useLayoutEffect(() => {
    const menu = menuRef.current;
    const anchor = root.current;
    if (!open || !menu || !anchor) return;
    if (!menu.matches(':popover-open')) menu.showPopover();
    const again = () => place(menu, anchor, align);
    again();
    // A scroll inside the menu moves nothing.
    const scrolled = (e: Event) => {
      if (!menu.contains(e.target as Node)) again();
    };
    document.addEventListener('scroll', scrolled, true);
    window.addEventListener('resize', again);
    return () => {
      document.removeEventListener('scroll', scrolled, true);
      window.removeEventListener('resize', again);
    };
  }, [open, align]);

  // A press anywhere outside closes it. Listened for on the document rather than by a cover under the menu: a cover
  // inside a blurred sticky heading (backdrop-filter) is held to that heading, and a press beside it went through.
  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', outside, true);
    return () => document.removeEventListener('pointerdown', outside, true);
  }, [open]);

  // Focus back on the button, once the menu has gone, unless the choice has put it somewhere: a dialog it opened has its
  // field in focus, to type in at once (Lars, 2026-11-25: Lägg till bibeltext lost its search to the + behind it).
  const close = (refocus: boolean) => {
    setOpen(false);
    if (!refocus) return;
    const menu = menuRef.current;
    setTimeout(() => {
      const at = document.activeElement;
      if (!at || at === document.body || menu?.contains(at)) triggerRef.current?.focus();
    });
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (!open) {
      if (e.key === 'ArrowDown' && e.target === triggerRef.current) {
        e.preventDefault();
        setOpen('keyboard');
      }
      return;
    }
    if (e.key === 'Escape') {
      e.stopPropagation();
      close(true);
      return;
    }
    if (e.key === 'Tab') {
      setOpen(false);
      return;
    }
    const all = items();
    if (!all.length) return;
    // A choice's own key, as its row shows it (Lars, 2026-11-25: + and then a number).
    const keyed = !e.altKey && !e.ctrlKey && !e.metaKey && all.find((el) => el.dataset.shortcut === e.key.toLowerCase());
    if (keyed) {
      // The menu's, not the page's too: B in it is Bibeltext, not the black screen behind.
      e.preventDefault();
      e.stopPropagation();
      keyed.click();
      return;
    }
    const at = all.indexOf(document.activeElement as HTMLElement);
    const next = { ArrowDown: at + 1, ArrowUp: at < 0 ? all.length - 1 : at - 1, Home: 0, End: all.length - 1 }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    all[(next + all.length) % all.length]?.focus();
  };

  return (
    <div ref={root} className={`relative flex items-center ${className ?? ''}`} onKeyDown={onKeyDown}>
      <AppButton
        variant="plain"
        {...button}
        ref={triggerRef}
        aria-haspopup="menu"
        aria-expanded={!!open}
        // A click from the keyboard (Enter, Space) has no pointer position.
        onClick={(e) => setOpen((o) => (o ? false : e.detail === 0 ? 'keyboard' : 'mouse'))}
      >
        {trigger}
      </AppButton>
      {open && (
        <div
          ref={menuRef}
          // Manual: this component opens and closes it, a press outside and Escape included, as it did before.
          popover="manual"
          className={`m-0 text-inherit bg-white dark:bg-raised rounded-2xl shadow-lg border-[0.5px] border-stone-200 dark:border-stone-600 overflow-hidden ${menuClassName ?? ''}`}
          role="menu"
          onClick={() => close(open === 'keyboard')}
        >
          {children}
        </div>
      )}
    </div>
  );
}

/** Puts `menu` by `anchor`: under it, or above it when there is more room there, cut to fit; inside the window. */
function place(menu: HTMLElement, anchor: HTMLElement, align: 'start' | 'end') {
  const margin = 8;
  const gap = 4;
  Object.assign(menu.style, { inset: 'auto', maxHeight: '', overflowY: '' });
  const a = anchor.getBoundingClientRect();
  const { width, height } = menu.getBoundingClientRect();
  const below = window.innerHeight - a.bottom - gap - margin;
  const above = a.top - gap - margin;
  const down = height <= below || below >= above;
  const fits = Math.min(height, down ? below : above);
  const x = align === 'start' ? a.left : a.right - width;
  const left = Math.max(margin, Math.min(x, document.documentElement.clientWidth - margin - width));
  Object.assign(menu.style, {
    top: `${down ? a.bottom + gap : a.top - gap - fits}px`,
    left: `${left}px`,
    ...(fits < height ? { maxHeight: `${fits}px`, overflowY: 'auto' } : {}),
  });
}

/** The choices the arrows move between, a ticked one included. */
const ITEMS = '[role="menuitem"]:not([disabled]), [role="menuitemcheckbox"]:not([disabled]), [role="menuitemradio"]:not([disabled])';

/** A choice in a Dropdown, as a link or a button, with an icon before it. */
export const MENU_ITEM =
  'flex items-center gap-3 w-full text-left px-4 py-3 text-sm text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-raised-2 focus:bg-stone-100 dark:focus:bg-stone-600 focus:outline-none cursor-pointer no-underline whitespace-nowrap';

/** A red choice that deletes (Images.razor's Radera): smaller, as the current app draws it. */
export const MENU_ITEM_DANGER =
  'w-full flex items-center gap-2 px-3 py-2 text-sm text-red-600 dark:text-red-400 hover:bg-raised focus:bg-stone-100 dark:focus:bg-stone-700 focus:outline-none cursor-pointer whitespace-nowrap';
