import { type LivePointer, type Overlay, type PresentationItem, type SlideMarkKind, type Song, type Theme, type ItemSlides } from '@gp/core';
import { slideMarks, slideOrderOf } from '../../live/presenting.ts';
import { useRef, useState, type ReactNode } from 'react';
import { t } from '../../i18n.ts';
import { AppButton } from '../../ui/AppButton.tsx';
import { ROUND_DONE } from '../../ui/glass.ts';
import { CheckIcon, CommentIcon, EllipsisIcon, EmptySlidesPicture } from '../../ui/icons.tsx';
import { useWide } from '../../ui/useWide.ts';
import { ImageItemEditor, ItemWarnings } from '../presentation-editor/ItemParts.tsx';
import { MediaPreview } from './MediaPreview.tsx';
import { SlideGrid } from '../presentation-editor/SlideGrid.tsx';
import { OverlayChip } from './OverlayChip.tsx';
import { ItemContextMenu, type ItemMenuSource, type OpenItemMenu } from './ItemContextMenu.tsx';
import { useFollowShown, type SlideTap } from './followShown.ts';
import { FoldAllButton, ItemRow, useItemOverview, useKeepInPlace } from './phone/ItemOverview.tsx';

/** A slide picked before presenting: outlined in blue, shown nowhere. */
export type SlidePick = { itemId: string; partIndex: number };

/**
 * A presentation's slides, the same before and while it is presented (docs/layout-2-0.md; Lars, 2026-11-02): on a
 * phone the whole running order in one list, on a computer the item selected (`only`), each item a section whose heading sticks at the
 * top until the next pushes it away, with its warnings and its player under it; from `lg` the item's arrangement and
 * overlay too, and its slides a grid of pictures; on a phone every part a row with its whole text. While presenting
 * (`onShow`) a click or a tap shows a slide; the list follows the shown one only when it changed some other way, and
 * only when out of view. An item's … beside its name opens on a computer the same menu as its row at the left
 * (`menuSource`, ItemContextMenu), and on a phone `onItemMenu`'s sheet. With `only` (a computer's, Lars 2026-11-25:
 * the whole running order at once was a lot), only that item, the one selected at the left, which follows the slide
 * picked and the one shown into the next item.
 */
export function SlideList({
  items,
  slides,
  theme,
  songs,
  overlays,
  pointer,
  toItem,
  markedId = null,
  onShow,
  onItemMenu,
  menuSource,
  editingImages: editingShown,
  onEditingImages,
  picked: pickedShown,
  onPick,
  onAddImages,
  footer,
  header,
  template = false,
  only,
  typing = false,
  whole = false,
}: {
  items: PresentationItem[];
  slides: Map<string, ItemSlides>;
  theme: Theme;
  songs: Map<string, Song>;
  overlays: Overlay[];
  pointer: LivePointer;
  /** The item to scroll to: chosen at the left, or just added; a new object each time, the same item again too. */
  toItem: { id: string } | null;
  /** An item just added, its heading marked for a moment. */
  markedId?: string | null;
  /** While presenting: a slide clicked or tapped is shown. */
  onShow?: (itemId: string, partIndex: number) => void;
  /** On a phone: an item's … opens its sheet. */
  onItemMenu?: (item: PresentationItem) => void;
  /** On a computer: what an item's menu needs, the same as its row's at the left. */
  menuSource?: ItemMenuSource;
  /** On a computer: the picture item edited in place, which its row's menu at the left can start too. */
  editingImages?: string | null;
  onEditingImages?: (itemId: string | null) => void;
  /** On a computer: the slide picked before presenting, which the page's keys move too. */
  picked?: SlidePick | null;
  onPick?: (pick: SlidePick) => void;
  /** "Lägg till bilder" on an image item edited in place: the add dialog's picture tab, adding to it. */
  onAddImages?: (itemId: string) => void;
  /** Under the last item: on a phone, whether it is kept offline and Fjärrstyrning, as a computer's columns have them. */
  footer?: ReactNode;
  /** Above the items, scrolling with them: a phone's description while nothing is presented. */
  header?: ReactNode;
  /** A template's editor: the empty list says the template is empty. */
  template?: boolean;
  /** On a computer: the item selected, the only one shown (null: the first). */
  only?: string | null;
  /** While presenting, digits are being typed: the slide they name has its number lit. */
  typing?: boolean;
  /**
   * On a phone: the page it is in scrolls, not the list (useWholePage). Asked once, by the page: asked here too, the page
   * is drawn twice as it changes, and the second time takes back what the first scrolled to.
   */
  whole?: boolean;
}) {
  const wide = useWide();
  const box = useRef<HTMLDivElement>(null);
  // Redigera on an image item, on a computer: its pictures to reorder, remove and add to, one item at a time.
  const [ownEditing, setOwnEditing] = useState<string | null>(null);
  const editingImages = editingShown === undefined ? ownEditing : editingShown;
  const setEditingImages = onEditingImages ?? setOwnEditing;
  const [menu, setMenu] = useState<OpenItemMenu | null>(null);
  // Before presenting, a slide clicked is only outlined in blue, as in the current app; Starta presentation starts
  // black all the same (spec 04), and lets go of it. The page's own when it moves it by the keys too (a computer's).
  const [ownPicked, setOwnPicked] = useState<SlidePick | null>(null);
  const [wasShowing, setWasShowing] = useState(!!onShow);
  if (wasShowing !== !!onShow) {
    setWasShowing(!!onShow);
    setOwnPicked(null);
  }
  const picked = pickedShown === undefined ? ownPicked : pickedShown;
  // A phone's overview (Lars, 2026-11-26): items closed to a row each, the shown one and those opened open.
  const overview = !wide && only === undefined;
  const shownKey = `${pointer.itemId}/${pointer.partIndex}`;
  const shownId = onShow ? pointer.itemId : null;
  const fold = useItemOverview({ overview, items, shownId, toItem });
  // A tap in the list shows or picks the slide that comes next: the list stays at it.
  const [tap, setTap] = useState<SlideTap | null>(null);
  useKeepInPlace(box, tap, { anchorId: fold.hold ? fold.opened : null, order: overview ? items.map((i) => i.id).join() : null, shownId, whole });
  // It scrolls into view as a slide shown does, the one shown while presenting, unless one is outlined to show next;
  // not while the user looks at another item on a phone (`hold`).
  const there = items.some((i) => i.id === toItem?.id);
  useFollowShown(box, tap, !picked ? shownKey : `picked:${picked.itemId}/${picked.partIndex}`, { margin: wide ? 16 : 56, toItem, there, phone: overview, hold: fold.hold, whole });
  // One item on a computer: the one selected, or the first when none is (or it is gone).
  const at = only === undefined ? -1 : Math.max(0, items.findIndex((i) => i.id === only));
  const listed = only === undefined ? items : items.slice(at, at + 1);
  // VISAS only: NÄSTA is not drawn, the slides' numbers say the order (Lars, 2026-11-25).
  const marks = slideMarks(slideOrderOf(items.map((i) => ({ itemId: i.id, parts: slides.get(i.id)?.slides.length ?? 0 }))), pointer);
  const markOf = (itemId: string, partIndex: number): SlideMarkKind | null => (marks(itemId, partIndex) === 'shown' ? 'shown' : null);
  const show =
    onShow &&
    ((itemId: string, partIndex: number) => {
      setTap({ itemId, key: `${itemId}/${partIndex}` });
      onShow(itemId, partIndex);
    });
  const pick = (p: SlidePick) => {
    setTap({ itemId: p.itemId, key: `picked:${p.itemId}/${p.partIndex}` });
    (onPick ?? setOwnPicked)(p);
  };

  // `elevated` on a computer: a step lighter in dark mode, so black slides stand out from the ground (app.css).
  /** An item's …: on a phone its sheet (`onItemMenu`), on a computer its menu under the button; `row`: on a phone's row. */
  const itemMenuButton = (item: PresentationItem, place: 'heading' | 'row' = 'heading') =>
    onItemMenu ? (
      <AppButton
        variant="plain"
        aria-label={t('live.itemMore', { title: item.title })}
        onClick={() => onItemMenu(item)}
        // 44 pt to a finger, drawn into the heading's space above and down to the card, so the row stays its height.
        className={`${place === 'row' ? '' : 'ml-auto -mr-3 -mt-5 -mb-2'} size-11 shrink-0 rounded-full flex items-center justify-center cursor-pointer text-stone-600 dark:text-stone-300`}
      >
        <EllipsisIcon className="size-5" />
      </AppButton>
    ) : (
      menuSource && (
        <AppButton
          variant="plain"
          aria-label={t('presentation.itemOptions', { title: item.title })}
          title={t('presentation.itemOptions', { title: item.title })}
          // The menu opens under the button, as a row's … at the left opens it.
          onClick={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            setMenu({ item, at: { x: rect.left, y: rect.bottom + 4 } });
          }}
          // 44 px to a press in the heading's own height, drawn smaller (issue 84).
          className="relative before:absolute before:-inset-2 size-7 rounded-full flex items-center justify-center cursor-pointer text-stone-500 hover:bg-stone-200/60 dark:hover:bg-white/[0.06] normal-case tracking-normal font-normal"
        >
          <EllipsisIcon className="size-4" />
        </AppButton>
      )
    );

  /**
   * An item's parts: its pictures edited in place, or its slides as tiles, a phone's too, one to a row upright, so a phone and
   * a computer look alike (Lars, 2026-12-15: known again between them is worth the room; rows of whole text before).
   */
  const partsOf = (item: PresentationItem, set: ItemSlides | undefined, editing: boolean) =>
    set && editing ? (
      <ImageItemEditor item={item} slides={set.slides} theme={theme} onAddImages={() => onAddImages?.(item.id)} />
    ) : !set?.slides.length ? null : (
      // Before presenting, an audio or video item's one tile carries its preview's controls, as the live picture
      // does while presenting (MediaPreview.tsx), on a phone too; while presenting they are on the live picture.
      <SlideGrid
        itemId={item.id}
        slides={set.slides}
        label={item.title}
        theme={theme}
        overlayId={item.overlayId}
        shown={show && { pointer, itemId: item.id, mark: (partIndex) => markOf(item.id, partIndex), onShow: (partIndex) => show(item.id, partIndex) }}
        picked={{ partIndex: picked?.itemId === item.id ? picked.partIndex : null, onPick: (partIndex) => pick({ itemId: item.id, partIndex }) }}
        media={!onShow && (set.audio || set.video) ? <MediaPreview itemId={item.id} set={set} /> : undefined}
        typing={typing}
      />
    );

  // Items that open: every one but a programme point (a heading item), which has no parts.
  const foldable = overview ? listed.filter((i) => i.type !== 'header').map((i) => i.id) : [];
  return (
    <>
      <div
        ref={box}
        // A column, so the footer (a phone's offline and Fjärrstyrning lines) stands at the foot of the page when the
        // items are few, and after them when they are many; never floating over them (Lars, 2026-11-02). On a phone the
        // room at the foot is more than the floating + takes, so the last item's … scrolls clear of it (Lars, 2026-11-04).
        className={`${wide ? 'elevated' : ''} relative flex-1 min-w-0 min-h-0 overflow-y-auto flex flex-col px-4 lg:px-6 pb-safe-28 lg:pb-safe-12 low:basis-full low:pb-4 low:[scrollbar-gutter:auto] bg-ground`}
        data-testid={wide ? 'live-slides' : 'live-order'}
      >
        {/* A phone lying down: room above the first item that scrolls away. Not the list's padding: a sticky row stops
            inside that, and the slides under it showed through above it (Lars, 2026-12-15). */}
        <div className="hidden max-lg:lying:block h-3 shrink-0" />
        {header}
        {!items.length && (
          <div className="h-full flex flex-col items-center justify-center text-center px-6 py-12 select-none">
            <EmptySlidesPicture className="w-48 h-auto mb-6 text-stone-300 dark:text-stone-600" />
            <h2 className="text-lg/7 font-semibold text-stone-500 dark:text-stone-400 mb-2">{t(template ? 'templates.emptyTemplate' : 'presentation.empty')}</h2>
            <p className="text-sm text-stone-400 dark:text-stone-500 max-w-xs leading-relaxed">{t('presentation.emptyText')}</p>
          </div>
        )}
        {listed.map((item) => {
          const set = slides.get(item.id);
          const song = item.type === 'song' ? songs.get(item.sourceId) : undefined;
          const editing = !onItemMenu && item.type === 'image' && editingImages === item.id;
          // A phone's overview: the item's row, the same closed and open, sticking at the top while its parts scroll under
          // it as a heading did; a programme point (a heading item) has no parts and nothing to open.
          if (overview) {
            const open = item.type !== 'header' && fold.isOpen(item.id);
            const warnings = <ItemWarnings item={item} set={set} songName={song?.name} />;
            return (
              <section key={item.id} data-item={item.id} aria-label={item.title} className="flex flex-col gap-1.5">
                {/* Straight in the section, so it sticks while the item's tiles scroll under it, until the next item pushes it away. */}
                <div data-heading className="sticky -top-px z-[2] -mx-4 px-4 pt-[calc(0.5rem+1px)] bg-ground">
                  <ItemRow
                    item={item}
                    overlays={overlays}
                    open={open}
                    shown={item.id === pointer.itemId && !pointer.black}
                    marked={item.id === markedId}
                    onToggle={item.type === 'header' ? undefined : () => fold.toggle(item.id)}
                    menuButton={itemMenuButton(item, 'row')}
                  />
                </div>
                {warnings}
                {open && partsOf(item, set, editing)}
              </section>
            );
          }
          return (
            <section key={item.id} data-item={item.id} aria-label={item.title} className="flex flex-col gap-1.5 lg:gap-2 max-lg:mb-2 lg:pb-3">
              {/* As iOS's grouped lists on a phone: the heading close above its rows, the space between sections above it. It
                  sticks a pixel above the top, a pixel taller, so no sliver of a row's red frame shows above it where the
                  scroll lands between pixels (Lars, 2026-11-02). Its name starts where the rows' text does, as the start
                  page's captions (Lars, 2026-11-03). */}
              <h3
                data-heading
                className={`sticky -top-px z-[2] -mx-4 lg:-mx-6 pl-8 pr-5 lg:pl-10 lg:pr-6 pt-[calc(1.25rem+1px)] lg:pt-[calc(0.875rem+1px)] pb-0.5 lg:pb-2 lg:min-h-[44px] flex items-center gap-2 lg:gap-2.5 text-sm/5 font-semibold bg-ground transition-colors ${item.id === markedId ? 'text-sky-500' : 'text-stone-500 dark:text-stone-400'}`}
              >
                {/* The item's name, not renamed here: that confused (Lars, 2026-11-02). */}
                {/* The dot of the item shown stands in the room left of its name, so the name never moves (Lars, 2026-11-03). */}
                <span className="relative min-w-0 flex">
                  {item.id === pointer.itemId && !pointer.black && <span className="absolute -left-3 top-1/2 -translate-y-1/2 size-2 rounded-full bg-red-500" aria-label={t('live.badge')} />}
                  <span className="min-w-0 truncate">{item.title}</span>
                </span>
                {editing ? (
                  // While its pictures are edited, ✓ (Klar) ends it at once.
                  <AppButton variant="plain" aria-label={t('presentation.doneEditingImages')} title={t('presentation.doneEditingImages')} onClick={() => setEditingImages(null)} className={`ml-auto size-7 ${ROUND_DONE}`}>
                    <CheckIcon className="size-4" />
                  </AppButton>
                ) : (
                  itemMenuButton(item)
                )}
              </h3>
              {/* The overlay it carries on a line of its own under the heading, then its comment (Lars, 2026-11-25), close
                  under the heading and a step further from the slides, as the heading's they are, and in from the slides'
                  edge where the heading's name starts (Lars, 2026-11-25). */}
              <div className="flex flex-col gap-1.5 ml-4 -mt-0.5 lg:-mt-2 mb-1 empty:hidden">
                <OverlayChip item={item} overlays={overlays} />
                <ItemNote item={item} />
              </div>
              <ItemWarnings item={item} set={set} songName={song?.name} />
              {partsOf(item, set, editing)}
            </section>
          );
        })}
        {footer && <div className="mt-auto flex flex-col items-center gap-1 pt-4 empty:hidden">{footer}</div>}
        {menu && menuSource && <ItemContextMenu menu={menu} source={menuSource} onClose={() => setMenu(null)} />}
      </div>
      {/* Beside the list, not in it, so it stays at the foot as the list scrolls: the + floats there too (PhoneLive). */}
      {foldable.length > 0 && <FoldAllButton anyOpen={foldable.some(fold.isOpen)} onFold={(open) => fold.setAll(open, foldable)} />}
    </>
  );
}

/**
 * An item's comment for those who run it (spec 03 2f), under its name where its text starts, on a neutral grey card
 * where it is read in full, as its chip in the running order (Lars, 2026-11-25); never on a screen. The overlay's chip
 * above it is the same size; its corners round one line to a pill as the chip's, and more lines to a card.
 */
function ItemNote({ item }: { item: PresentationItem }) {
  if (!item.note) return null;
  return (
    <p className="self-start max-w-full flex gap-1.5 rounded-[15px] px-3 py-1.5 text-[13px]/[18px] bg-stone-500/10 text-stone-700 dark:bg-white/[0.07] dark:text-stone-200 whitespace-pre-line" data-testid="item-note">
      <CommentIcon className="size-3.5 shrink-0 mt-0.5" />
      <span className="min-w-0">{item.note}</span>
    </p>
  );
}

