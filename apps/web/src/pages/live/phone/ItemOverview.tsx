// A phone's overview of the running order (docs/layout-2-0.md, Lars 2026-11-26): each item one row until it is opened,
// so the whole service fits a screen, for whoever runs it and for someone given a link to control it remotely.
import { useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import type { Overlay, PresentationItem } from '@gp/core';
import { t } from '../../../i18n.ts';
import { AppButton } from '../../../ui/AppButton.tsx';
import { FLOATING_EDGE, LIFTED } from '../../../ui/glass.ts';
import { ChevronDownIcon, ChevronRightIcon, ChevronsApartIcon, ChevronsTogetherIcon, CommentIcon, ItemBadge, SquaresOverlapIcon } from '../../../ui/icons.tsx';
import { pictureSeen, scrollerOf, type SlideTap } from '../followShown.ts';
import { NOTE_CHIP, OVERLAY_CHIP } from '../OverlayChip.tsx';

/**
 * Which items show their parts: those the user opened, as many as they like, each open until they close it, so nothing
 * closes and moves under a finger (Lars, 2026-12-15: one at a time moved things unexpectedly, the slides being tall);
 * and the one shown while presenting, which closes again when the shown part moves on unless the user opened it. The
 * shown one closes by its chevron too, and opens again when the next item is shown. An item just added opens, as the
 * list goes to it, but only a tap makes the list stay at an item (issue 138). Fäll ihop alla closes every one, the
 * shown one too; Fäll ut alla opens every one. On a computer (`overview` false) every item shows its parts.
 */
export function useItemOverview({ overview, items, shownId, toItem }: { overview: boolean; items: readonly { id: string }[]; shownId: string | null; toItem: { id: string } | null }) {
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set());
  // The item the user opened last, which the list keeps in place and does not follow away from (`hold`), until the list
  // goes to something added or the item is removed.
  const [last, setLast] = useState<string | null>(null);
  const [closedShown, setClosedShown] = useState<string | null>(null);
  const [lastTo, setLastTo] = useState(toItem);
  if (toItem !== lastTo) {
    setLastTo(toItem);
    if (toItem) {
      setOpened((o) => new Set(o).add(toItem.id));
      setLast(null);
    }
  }
  const isOpen = (itemId: string) => !overview || opened.has(itemId) || (itemId === shownId && itemId !== closedShown);
  const anchor = overview && last !== null && opened.has(last) && items.some((i) => i.id === last) ? last : null;
  return {
    isOpen,
    /** Opens an item, or closes it, the shown one too. */
    toggle: (itemId: string) => {
      const open = isOpen(itemId);
      setOpened((o) => {
        const next = new Set(o);
        if (open) next.delete(itemId);
        else next.add(itemId);
        return next;
      });
      setLast(open ? null : itemId);
      setClosedShown(open && itemId === shownId ? itemId : null);
    },
    /** Fäll ihop alla with `false`, the shown one too; Fäll ut alla with `true`, the items given. */
    setAll: (open: boolean, itemIds: string[]) => {
      setOpened(new Set(open ? itemIds : []));
      setLast(null);
      setClosedShown(open ? null : shownId);
    },
    opened: anchor,
    /** Whether the user is looking at an item other than the shown one: the list then neither follows nor jumps. */
    hold: anchor !== null && anchor !== shownId,
  };
}

/**
 * Fäll ihop alla while any item is open, else Fäll ut alla: a round button at the bottom left of a phone's running
 * order, the + at the right its pair, the same size and height (Lars, 2026-12-15).
 */
export function FoldAllButton({ anyOpen, onFold }: { anyOpen: boolean; onFold: (open: boolean) => void }) {
  const label = t(anyOpen ? 'live.collapseAll' : 'live.expandAll');
  const Icon = anyOpen ? ChevronsTogetherIcon : ChevronsApartIcon;
  return (
    <AppButton
      variant="plain"
      aria-label={label}
      title={label}
      onClick={() => onFold(!anyOpen)}
      className={`absolute low:static z-10 left-7 low:ml-7 low:mb-5 bottom-[max(1.75rem,env(safe-area-inset-bottom))] size-14 rounded-full flex items-center justify-center cursor-pointer text-stone-700 dark:text-stone-200 ${LIFTED} ${FLOATING_EDGE}`}
    >
      <Icon className="size-6" />
    </AppButton>
  );
}

/**
 * Keeps the item the user opened where it is on the screen while items above it open and close as the shown one moves
 * on (Safari has no scroll anchoring of its own): after each render, the list scrolls by as much as the item moved.
 * Without one (`anchorId` null), or with one kept only from now on (shown until another device showed another item), it
 * does so only when the running order changed (`order`, its ids; issue 138: another device adds, moves or removes an
 * item) or another item is shown (`shownId`), the one shown before then closing over it (issue 118): the first of these
 * that was in view stays where it is: the item kept from now on, the slide shown, or else what was in view, by the item
 * there that moved least, so one that was itself moved away is not gone after. Not while the whole page scrolls with the
 * live picture in view, as Släck then stays in place. An item shown by a tap on its slide (`tap`) always stays under the
 * finger, before any other. `order` is null on a computer: nothing.
 */
export function useKeepInPlace(
  box: RefObject<HTMLElement | null>,
  tap: SlideTap | null,
  { anchorId, order, shownId, whole }: { anchorId: string | null; order: string | null; shownId: string | null; whole: boolean },
) {
  const last = useRef<{ tap: SlideTap | null; anchorId: string | null; order: string; shownId: string | null; shown: string | undefined; tops: Map<string, number> } | null>(null);
  useLayoutEffect(() => {
    const el = scrollerOf(box.current, whole);
    if (!el || order === null) return;
    const sections = [...el.querySelectorAll<HTMLElement>('[data-item]')];
    const before = last.current;
    /** How far the items `ids` names have moved, the least moved first. */
    const movedOf = (ids: (string | null | undefined)[]) =>
      sections
        .filter((s) => ids.includes(s.dataset.item) && before?.tops.has(s.dataset.item!))
        .map((s) => s.getBoundingClientRect().top - before!.tops.get(s.dataset.item!)!)
        .toSorted((a, b) => Math.abs(a) - Math.abs(b));
    let moved: number | undefined;
    const shownNow = before && before.shownId !== shownId ? shownId : null;
    if (shownNow && tap !== before?.tap && tap?.itemId === shownNow) moved = movedOf([shownNow])[0];
    else if (anchorId && before?.anchorId === anchorId) moved = movedOf([anchorId])[0];
    else if (before && (before.order !== order || shownNow) && !(whole && pictureSeen(el))) moved = movedOf([anchorId])[0] ?? movedOf([shownNow])[0] ?? movedOf([before.shown])[0] ?? movedOf([...before.tops.keys()])[0];
    if (moved && Math.abs(moved) > 0.5) el.scrollBy({ top: moved, behavior: 'instant' });
    const record = () => {
      const view = el.getBoundingClientRect();
      const inView = (x: Element) => x.getBoundingClientRect().bottom > view.top && x.getBoundingClientRect().top < view.bottom;
      const slide = el.querySelector('[data-current="true"]');
      last.current = {
        tap,
        anchorId,
        order,
        shownId,
        shown: slide && inView(slide) ? slide.closest<HTMLElement>('[data-item]')?.dataset.item : undefined,
        tops: new Map(sections.filter((s) => s.dataset.item === anchorId || inView(s)).map((s) => [s.dataset.item!, s.getBoundingClientRect().top])),
      };
    };
    record();
    el.addEventListener('scroll', record, { passive: true });
    return () => el.removeEventListener('scroll', record);
  });
}

/**
 * An item's row on a phone, the same closed and open (Lars, 2026-11-26, as Notes' sections): its kind and its title,
 * then its overlay and its comment as the computer's running order has them on its row (they say what shows and
 * what to mind), and a chevron, › closed and ⌄ open; a tap opens or closes it and shows nothing on the screens. The
 * chevron is at the far right, the … left of it, drawn over the row (the row is the button, and a button holds no
 * button) where the row keeps room for it. The item shown has the red dot at its left. A programme point (a heading
 * item) is the same row with its icon and nothing to open: no `onToggle`, the chevron's room empty, so the …s line up.
 */
export function ItemRow({
  item,
  overlays,
  open,
  shown,
  marked,
  onToggle,
  menuButton,
}: {
  item: PresentationItem;
  overlays: Overlay[];
  open: boolean;
  shown: boolean;
  /** Just added: its title blue for a moment, as a heading's was. */
  marked: boolean;
  onToggle?: () => void;
  menuButton: ReactNode;
}) {
  const overlay = item.overlayId ? overlays.find((o) => o.id === item.overlayId) : undefined;
  const row = 'grow min-w-0 flex items-center gap-3 pl-4 pr-4 py-3 min-h-14 text-left';
  const Chevron = open ? ChevronDownIcon : ChevronRightIcon;
  const content = (
    <>
      {shown && <span className="absolute left-1.5 top-1/2 -translate-y-1/2 size-2 rounded-full bg-red-500" aria-label={t('live.badge')} />}
      <ItemBadge type={item.type} />
        <span className="min-w-0 flex flex-col gap-0.5">
          <span className={`truncate text-[17px]/snug transition-colors ${marked ? 'text-sky-500' : 'text-stone-900 dark:text-stone-100'}`}>{item.title}</span>
          {overlay && (
            <span className={`self-start ${OVERLAY_CHIP}`} title={t('overlays.itemOverlay')}>
              <SquaresOverlapIcon className="size-3 shrink-0" />
              <span className="truncate">{overlay.title}</span>
            </span>
          )}
          {item.note && (
            <span className={NOTE_CHIP}>
              <CommentIcon className="size-3 shrink-0" />
              <span className="truncate">{item.note}</span>
            </span>
          )}
        </span>
      {/* The …'s room, 44 pt, then the chevron's. */}
      <span className="ml-auto w-11 shrink-0" aria-hidden />
      {onToggle ? <Chevron className={CHEVRON} /> : <span className="size-4 shrink-0" aria-hidden />}
    </>
  );
  return (
    // Open, a faint blue, as the computer's chosen item is blue: the chevron alone was too small a sign (Lars, 2026-12-19).
    <div className={`relative flex items-center rounded-2xl transition-colors ${open ? OPEN_TINT : 'bg-surface'}`}>
      {onToggle ? (
        <AppButton variant="plain" aria-expanded={open} onClick={onToggle} className={`${row} cursor-pointer`}>
          {content}
        </AppButton>
      ) : (
        <span className={row}>{content}</span>
      )}
      {/* Right of the …: the row's 16 px, the chevron's 16 and the gap of 12. */}
      <span className="absolute right-11 top-1/2 -translate-y-1/2 flex">{menuButton}</span>
    </div>
  );
}

/** An open item's row: the card's own colour with a little sky in it, opaque, as the row sticks over the slides. */
const OPEN_TINT =
  'bg-[color-mix(in_oklab,var(--color-surface)_88%,var(--color-sky-400))] dark:bg-[color-mix(in_oklab,var(--color-surface)_82%,var(--color-sky-400))]';

/** The chevron of a phone's item, at the far right of its row. */
const CHEVRON = 'size-4 shrink-0 text-stone-400 dark:text-stone-500';
