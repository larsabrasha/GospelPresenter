import type { ItemSlides, Overlay, PresentationItem } from '@gp/core';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { useDb } from '../../db/react.tsx';
import { t } from '../../i18n.ts';
import { removeItemsAsk } from '../../live/removeItem.ts';
import { AppButton } from '../../ui/AppButton.tsx';
import { useSaveFailed } from '../../ui/AutoSave.tsx';
import { useConfirm } from '../../ui/Dialog.tsx';
import { useToast } from '../../ui/Toast.tsx';
import { afterWrite } from '../../ui/debounce.ts';
import { CheckboxIcon, CheckIcon, CommentIcon, EllipsisOutlineIcon, ItemBadge, MenuIcon, PlusIcon, SquaresOverlapIcon, WarningIcon } from '../../ui/icons.tsx';
import { Dropdown } from '../../ui/Dropdown.tsx';
import { ROUND_DONE, SKY_TINT } from '../../ui/glass.ts';
import { useSortable } from '../../ui/sortable.ts';
import type { AddChoice } from '../presentation-editor/AddItemDialog.tsx';
import { AddChoices } from './AddChoices.tsx';
import { NOTE_CHIP, OVERLAY_CHIP } from './OverlayChip.tsx';
import { ItemContextMenu, type ItemMenuSource, type OpenItemMenu } from './ItemContextMenu.tsx';
import { TickedFoot } from './TickedFoot.tsx';

/**
 * The running order, one on a computer and a phone (Lars, 2026-11-02): on a computer or an iPad lying down the left
 * column, before and while presenting (docs/layout-2-0.md); on a phone its edit mode, select mode from the start, as
 * iOS's lists edit. The items, one row each,
 * the shown one marked by a red dot in the room left of its row (Lars, 2026-11-02) and a red tint across the row. A mouse drags a row straight
 * away (after 4 px, so a click still selects); a finger drags by ≡, so it still scrolls. A right click or the row's …
 * gives the item's menu, the same as its heading's (ItemContextMenu); the shown item cannot be removed. A click selects
 * the item, which scrolls the slides to it. With `ticking` (Markera, which ticks the row it was chosen on), rows are
 * ticked instead (Shift+click ticks a range), a finger moves them by ≡, and the buttons under the list move the ticked ones
 * a step or remove them after a question (TickedFoot); the shown item cannot be ticked. `tickFirst`
 * ticks a row when select mode starts from outside.
 */
export function RunningOrder({
  items,
  slides,
  selectedId,
  shownId,
  onSelect,
  onAdd,
  menuSource,
  ticking,
  tickFirst = null,
  onTicking,
  overlays = [],
  lit,
  scrolls = true,
  inCard = false,
}: {
  items: PresentationItem[];
  slides: Map<string, ItemSlides>;
  selectedId: string | null;
  shownId: string | null;
  onSelect: (itemId: string) => void;
  /** Lägg till at the foot, a kind or a heading: by the live list's rule (liveList.ts `addAfter`). */
  onAdd: (choice: AddChoice) => void;
  /** What a row's menu needs (ItemContextMenu); its Markera ticks the row it was chosen on here. */
  menuSource: ItemMenuSource;
  /** Select mode: Markera in a row's … starts it, Klar ends it. */
  ticking: boolean;
  tickFirst?: string | null;
  onTicking: (on: boolean) => void;
  /** The organisation's overlays: an item that carries one names it under its title. */
  overlays?: Overlay[];
  /** Items just added: they light up where they landed, as the add dialog closes. */
  lit?: ReadonlySet<string>;
  /**
   * A column of its own that scrolls, Lägg till kept at its foot; false where the page scrolls instead (an event's
   * Program): no box of its own that would cut Lägg till's menu off when there are few rows (Lars, 2026-11-30).
   */
  scrolls?: boolean;
  /**
   * In a white card among a form's (an event's Program; Lars, 2026-11-30, variant E of a mockup): rows edge to edge with
   * hairlines between, the chosen one a light blue rather than blue, and Lägg till its last row, as Medverkande's.
   */
  inCard?: boolean;
}) {
  const db = useDb();
  const saveFailed = useSaveFailed();
  const { dialog, ask } = useConfirm();
  const toast = useToast();
  const [menu, setMenu] = useState<OpenItemMenu | null>(null);
  const move = (itemId: string, by: number) => afterWrite(db.mutate('moveItem', { itemId, by }), () => {}, saveFailed);
  const { listRef, rowStyle, handle, wholeRow, dragging } = useSortable<HTMLOListElement>((from, to) => move(items[from]!.id, to - from));
  // The selected row comes into view when the selection moves, by the arrows or by an add.
  const scroller = useRef<HTMLDivElement>(null);
  const reveal = useCallback((itemId: string) => scroller.current?.querySelector(`[data-item-id="${CSS.escape(itemId)}"]`)?.scrollIntoView({ block: 'nearest' }), []);
  useEffect(() => {
    if (selectedId) reveal(selectedId);
  }, [selectedId, reveal]);
  const [ticked, setTicked] = useState<Set<string>>(new Set());
  // Where Shift+click ticks a range from.
  const [lastTicked, setLastTicked] = useState<string | null>(null);
  // A new select mode starts with the row Markera was chosen on ticked, or none.
  const [first, setFirst] = useState<string | null>(null);
  const order = items.map((i) => i.id);
  useStillWhenMoved(scroller, order);
  // The item on the outputs cannot be removed, black or not (its menu's rule, live/itemMenu.ts), so it cannot be ticked
  // either (docs/layout-2-0.md).
  const kept = menuSource.shownId;
  const tickable = order.filter((id) => id !== kept);
  const [wasTicking, setWasTicking] = useState(false);
  if (wasTicking !== ticking) {
    setWasTicking(ticking);
    const start = first ?? tickFirst;
    setTicked(new Set(ticking && start && tickable.includes(start) ? [start] : []));
    setLastTicked(ticking ? start : null);
    setFirst(null);
  }
  const tick = (itemId: string, range: boolean) => {
    const next = new Set(ticked);
    const from = lastTicked ? items.findIndex((i) => i.id === lastTicked) : -1;
    const to = items.findIndex((i) => i.id === itemId);
    if (range && from >= 0 && to >= 0) for (let i = Math.min(from, to); i <= Math.max(from, to); i++) next.add(items[i]!.id);
    else if (!next.delete(itemId)) next.add(itemId);
    if (kept) next.delete(kept);
    setLastTicked(itemId);
    setTicked(next);
  };
  // The ticked items as they stand: one removed on another device is no longer among them, nor the one now shown.
  const chosen = tickable.filter((id) => ticked.has(id));
  const allTicked = tickable.length > 0 && chosen.length === tickable.length;
  const removeTicked = async () => {
    const removed = items.filter((i) => chosen.includes(i.id));
    const ok = await ask({
      ...(await removeItemsAsk(db, removed, menuSource.songs)),
      run: async () => {
        try {
          for (const item of removed) await db.mutate('removeItem', { itemId: item.id });
        } catch (e) {
          console.error('save failed', e);
          saveFailed();
        }
      },
    });
    if (!ok) return;
    onTicking(false);
    toast(removed.length === 1 ? t('presentation.removedOne') : t('presentation.removedMany', { n: removed.length }));
  };

  // The scrollbar keeps its room at the right, the padding there making up the rest of 20px (app.css `--beside-scrollbar`).
  return (
    // In a low window, where the page scrolls as one, select mode's foot stays at the window's foot: no box that scrolls here.
    // Select mode's first buttons have 44 px to a press, drawn smaller (issue 84): this box starts 8 px up in the empty room
    // above it, or it would cut them there; a phone lying down has none, the page's bar right above, and they have 36.
    <div ref={scroller} data-ticking={ticking || undefined} className={scrolls ? `flex-1 min-h-0 overflow-y-auto low:basis-full low:[scrollbar-gutter:auto] ${ticking ? 'low:overflow-visible -mt-2 pt-2 lying:max-lg:mt-0 lying:max-lg:pt-0' : ''}` : undefined}>
      {dialog}
      {ticking && (
        // In a card Öppna presentation is 6 px above, so they reach further down, to where the first row's own room starts.
        <div className="relative z-[1] flex items-center justify-between pl-5 pr-(--beside-scrollbar) pb-2">
          <AppButton
            variant="plain"
            // Its box over the rows' boxes: the row's own padding and its button's.
            className={`relative before:absolute before:inset-x-0 ${inCard ? 'before:-top-2.5 before:-bottom-3.5' : 'before:-inset-y-3'} flex items-center gap-2.5 pl-3.5 pr-1 text-sm cursor-pointer select-none text-stone-500 dark:text-stone-400 hover:text-stone-700 dark:hover:text-stone-200`}
            aria-pressed={allTicked}
            onClick={() => setTicked(allTicked ? new Set() : new Set(tickable))}
          >
            <CheckboxIcon checked={allTicked} filled className={allTicked ? 'size-5 text-sky-500' : 'size-5 text-stone-300 dark:text-stone-500'} />
            {t('presentation.tickAll')}
          </AppButton>
          <AppButton variant="plain" aria-label={t('presentation.tickDone')} title={t('presentation.tickDone')} className={`relative before:absolute before:-left-3 before:-right-1 ${inCard ? 'before:-top-1.5 before:-bottom-2.5' : 'before:-inset-y-2'} size-7 ${ROUND_DONE}`} onClick={() => onTicking(false)}>
            <CheckIcon className="size-4" />
          </AppButton>
        </div>
      )}
      {/* As wide as the description's box above; the live dot sits in the room at the left, outside the row. */}
      <ol ref={listRef} className={`select-none ${inCard ? '' : 'pb-8 pl-5 pr-(--beside-scrollbar)'}`} aria-label={t('presentation.items')}>
        {items.map((item, i) => {
          const problem = slides.get(item.id)?.problem;
          const shown = item.id === shownId;
          const selected = item.id === selectedId;
          const isTicked = chosen.includes(item.id);
          return (
            <li
              key={item.id}
              data-sort-row
              data-item-id={item.id}
              style={rowStyle(i)}
              {...(ticking ? {} : wholeRow(i))}
              onContextMenu={(e) => {
                e.preventDefault();
                // From the keyboard (the menu key, Shift+F10) there is no point: under the row's start.
                const r = e.currentTarget.getBoundingClientRect();
                setMenu({ item, at: e.clientX || e.clientY ? { x: e.clientX, y: e.clientY } : { x: r.left + 8, y: r.bottom } });
              }}
              // The row is the hover's room, edge to edge with the next; its pill is drawn 2 px in from top and bottom, so
              // the rows stand apart and the pointer still never falls between them (Lars, 2026-11-02): the row's button
              // reaches over those 2 px (its `before`), and the pointer is a hand all the way.
              className={`group relative scroll-mb-18 cursor-pointer ${inCard ? 'text-row border-t-[0.5px] border-separator first:border-t-0 [&:first-child>div]:rounded-t-xl' : 'text-sm py-0.5'}`}
            >
              {/* Centred in the 20px room left of the row. */}
              {shown && <span className="absolute -left-3.5 top-1/2 -translate-y-1/2 size-2 rounded-full bg-red-500" data-testid="live-dot" />}
              <div
                // A pill on one line; with a comment or an overlay under the name, the same corners on a taller row, not an
                // oval (Lars, 2026-11-25): half a one-line row's height, 36 px or 44 by touch.
                className={`flex items-center ${inCard ? 'pl-2.5 pr-2 touch:pr-0.5 py-1' : 'pl-1 pr-1.5 touch:pr-0 rounded-[18px] touch:rounded-[22px]'} ${
                  // Chosen as Inställningar's list marks its row (Lars, 2026-11-02): blue, its words white; in a card a light
                  // blue. While ticking, as iOS's lists in edit mode, only the ticks and a light tint mark rows (Lars,
                  // 2026-11-03: the blue hid the tick).
                  ticking ? (isTicked ? 'bg-sky-500/12 dark:bg-sky-400/18' : 'group-hover:bg-black/5 dark:group-hover:bg-white/10')
                  : selected ? (inCard ? 'bg-sky-500/10 dark:bg-sky-400/15' : 'bg-sky-500 text-white [&_*]:text-white!') : shown ? 'bg-red-500/12 dark:bg-red-500/18' : inCard ? 'group-hover:bg-black/[0.03] dark:group-hover:bg-white/[0.04]' : 'group-hover:bg-black/5 dark:group-hover:bg-white/10'
                } ${lit?.has(item.id) ? 'added-glow' : ''} ${dragging === i ? `shadow-lg ${selected && !ticking ? '' : 'bg-surface dark:bg-raised'}` : ''} ${menu?.item.id === item.id ? 'ring-2 ring-inset ring-sky-500' : ''} has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-inset has-[:focus-visible]:ring-sky-500`}
              >
                {ticking ? (
                  <AppButton
                    variant="plain"
                    // The foot's height kept under it, as the row's own, so Tab never leaves it hidden there (WCAG 2.4.11).
                    className="scroll-mb-18 relative before:absolute before:inset-x-0 before:-inset-y-0.5 flex items-start gap-2.5 px-2.5 min-h-9 py-2 touch:min-h-11 touch:py-3 grow min-w-0 cursor-pointer text-left text-stone-700 dark:text-stone-200"
                    aria-pressed={isTicked}
                    disabled={shown}
                    onClick={(e) => tick(item.id, e.shiftKey)}
                  >
                    <CheckboxIcon checked={isTicked} filled className={isTicked ? 'size-5 shrink-0 text-sky-500' : `size-5 shrink-0 text-stone-300 dark:text-stone-500 ${shown ? 'opacity-40' : ''}`} />
                    <ItemBadge type={item.type} className="-my-0.5" />
                    <RowTitle item={item} overlays={overlays} />
                  </AppButton>
                ) : (
                  <>
                  <AppButton
                    variant="plain"
                    className="relative before:absolute before:inset-x-0 before:-inset-y-0.5 flex items-start gap-2.5 px-2.5 min-h-9 py-2 touch:min-h-11 touch:py-3 grow min-w-0 cursor-pointer text-left text-stone-700 dark:text-stone-200 rounded-[inherit] focus:outline-none"
                    aria-pressed={selected}
                    aria-current={shown ? 'true' : undefined}
                    onClick={() => onSelect(item.id)}
                  >
                    {/* The symbol on the name's line, the comment or overlay under the name (Lars, 2026-11-25): its 24 px
                        take the line's 20, so a row of one line is as tall as before. */}
                    <ItemBadge type={item.type} className="-my-0.5" />
                    <RowTitle item={item} overlays={overlays} />
                    {problem && problem !== 'no-parts' && (
                      <span className="text-amber-500 mt-0.5">
                        <WarningIcon className="size-4" />
                        <span className="sr-only">⚠</span>
                      </span>
                    )}
                  </AppButton>
                  <AppButton
                    variant="plain"
                    data-no-drag
                    aria-label={t('presentation.itemOptions', { title: item.title })}
                    title={t('presentation.options')}
                    // With a mouse its room is the row's whole height (its `before` is placed in the row, not in the button)
                    // and out past the row's end, 44 px wide (issue 84); rows are 40 px apart, so no higher.
                    className={`before:absolute before:inset-y-0 before:w-11 ${inCard ? 'before:-right-2' : 'before:-right-2.5'} touch:before:content-none shrink-0 size-7 touch:size-11 flex items-center justify-center rounded-full cursor-pointer text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 hover:bg-black/8 dark:hover:bg-white/12 aria-expanded:bg-black/8 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 touch:opacity-100 aria-expanded:opacity-100`}
                    aria-expanded={menu?.item.id === item.id}
                    onClick={(e) => {
                      const box = e.currentTarget.getBoundingClientRect();
                      setMenu({ item, at: { x: box.left, y: box.bottom + 4 } });
                    }}
                  >
                    <EllipsisOutlineIcon className="size-4" />
                  </AppButton>
                  </>
                )}
                {/* A finger drags by ≡ (a mouse drags the whole row); in select mode, where a row ticks, everyone does, as
                    iOS's edit mode has its grips. Alt+↑/↓ moves the selected item from the keyboard. It is named in the
                    accessibility tree as what it is, a picture to drag by: not a button, as nothing presses it. */}
                <div {...handle(i)} data-no-drag data-testid="drag-handle" role="img" aria-label={t('live.moveItem', { title: item.title })} title={t('live.moveItem', { title: item.title })} className={`${ticking ? 'flex cursor-grab' : 'hidden touch:flex'} items-center justify-center size-11 shrink-0 touch-none text-stone-400 dark:text-stone-500`}>
                  <MenuIcon className="size-4" />
                </div>
              </div>
            </li>
          );
        })}
      </ol>
      {/* In select mode it stays in view in a card too, which the page scrolls, so a ticked item is moved on and on. */}
      <div className={inCard ? `border-separator ${items.length ? 'border-t-[0.5px]' : ''} ${ticking ? '@container sticky bottom-0 px-4 py-3 bg-surface rounded-b-xl' : ''}` : `${scrolls ? 'sticky bottom-0' : ''} ${ticking ? '@container' : ''} pl-5 pr-(--beside-scrollbar) py-3 bg-ground lg:bg-sidebar`}>
        {ticking ? (
          <TickedFoot items={items} chosen={chosen} onReveal={reveal} onRemove={() => void removeTicked()} />
        ) : (
          // A menu, as a phone's + (Lars, 2026-11-05): the kinds, then Rubrik. No wider than a phone's (Lars, 2026-11-29:
          // across an event's Program it was a bar).
          <Dropdown
            className={inCard ? 'w-full' : 'w-full max-w-sm'}
            menuClassName="min-w-56 p-1.5 rounded-xl!"
            button={{
              'data-add-menu': true,
              // In a card, a row as Lägg till medverkande is (Lars, 2026-11-30); else a pill.
              className: inCard
                ? 'w-full flex items-center gap-2.5 px-4 min-h-12 rounded-b-xl text-row text-left cursor-pointer text-sky-600 dark:text-sky-400 hover:bg-black/[0.03] dark:hover:bg-white/[0.04]'
                : `w-full flex items-center justify-center gap-2 h-9 touch:h-11 rounded-full text-sm cursor-pointer ${SKY_TINT}`,
            }}
            trigger={
              <>
                <PlusIcon className="size-4" />
                {t('presentation.add')}
              </>
            }
          >
            <AddChoices onChoose={onAdd} numbered />
          </Dropdown>
        )}
      </div>
      {menu && (
        <ItemContextMenu
          menu={menu}
          source={{
            ...menuSource,
            onTick: (item) => {
              setFirst(item.id);
              onTicking(true);
            },
          }}
          onClose={() => setMenu(null)}
        />
      )}
    </div>
  );
}

/**
 * A move, here or on another device, leaves the list where it is scrolled. A browser keeps the topmost row in view in
 * place by itself (scroll anchoring), which is right as rows come and go above it; but when that row is the one moved, the
 * list went with it, and every other row jumped a step. So it is off while a new order of the same rows is laid out.
 */
function useStillWhenMoved(box: RefObject<HTMLElement | null>, order: readonly string[]) {
  const last = useRef(order);
  const key = order.join();
  useLayoutEffect(() => {
    const before = new Set(last.current);
    const moved = last.current.length === order.length && last.current.join() !== key && order.every((id) => before.has(id));
    last.current = order;
    const el = box.current;
    if (!moved || !el) return;
    el.style.setProperty('overflow-anchor', 'none');
    el.getBoundingClientRect(); // lays it out now
    el.style.removeProperty('overflow-anchor');
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` is the order; the array is new every render
  }, [box, key]);
}

/**
 * A row's title, and under it its note (spec 03 2f, as Reminders shows a note: Lars, 2026-11-05) as a grey chip and
 * the overlay it carries as a purple one, each on one line with its icon (Lars, 2026-11-25: colour for what shows on the
 * screens and for what whoever runs it must not miss); the whole note is above the item's slides. The
 * kind's icon is centred on the lines, as iOS's lists centre it beside a title and a subtitle.
 */
function RowTitle({ item, overlays }: { item: PresentationItem; overlays: Overlay[] }) {
  const overlay = item.overlayId ? overlays.find((o) => o.id === item.overlayId) : undefined;
  return (
    <span className="min-w-0 flex flex-col">
      <span className="truncate">{item.title}</span>
      {item.note && (
        <span className={`self-start mt-0.5 ${NOTE_CHIP}`} data-testid="row-note">
          <CommentIcon className="size-3 shrink-0" />
          <span className="truncate">{item.note}</span>
        </span>
      )}
      {overlay && (
        <span className={`self-start mt-0.5 ${OVERLAY_CHIP}`} data-testid="row-overlay" title={t('overlays.itemOverlay')}>
          <SquaresOverlapIcon className="size-3 shrink-0" />
          <span className="truncate">{overlay.title}</span>
        </span>
      )}
    </span>
  );
}
