import { ORIGINAL_ARRANGEMENT, type LivePointer, type SongArrangement, type Theme, type ItemSlides, type SlideMarkKind } from '@gp/core';
import type { ReactNode } from 'react';
import { useShownOverlay } from '../../db/react.tsx';
import { t } from '../../i18n.ts';
import { AppButton } from '../../ui/AppButton.tsx';
import { AudioMark, SlideMark, tileClass } from '../../ui/SlideTile.tsx';
import { SlideView } from '../../ui/SlideView.tsx';

/**
 * Arrangement pills, shown when a song has an arrangement of its own (spec 02): Original, then each arrangement, unnamed
 * ones read "Arrangemang 2", by their place. "Arrangemang:" stands before them on their line, as "Överlägg:" does, so
 * one who has not met arrangements knows what the pills choose between (Lars, 2026-11-25).
 */
export function ArrangementPills({ arrangements, chosen, onChoose, className }: { arrangements: SongArrangement[]; chosen: string | null; onChoose: (id: string) => void; className?: string }) {
  if (!arrangements.length) return null;
  // Original first, the song's parts in their own order, beside an arrangement of its own (Lars, 2026-11-19).
  const pills = [{ id: ORIGINAL_ARRANGEMENT, title: t('song.original') }, ...arrangements.map((a, i) => ({ id: a.id, title: a.name ?? `${t('song.arrangement')} ${i + 1}` }))];
  return (
    <div className={`flex flex-wrap items-center gap-1.5 ${className ?? ''}`} role="group" aria-label={t('song.arrangements')}>
      <span aria-hidden="true" className="mr-1 text-xs font-medium text-stone-500 dark:text-stone-400">
        {t('song.arrangements')}:
      </span>
      {pills.map((a) => (
        <AppButton
          key={a.id}
          variant="plain"
          aria-pressed={a.id === chosen}
          onClick={() => onChoose(a.id)}
          className={`${a.id === chosen ? 'bg-sky-500 text-white' : 'bg-stone-200 dark:bg-raised text-stone-700 dark:text-stone-200 hover:bg-stone-300 dark:hover:bg-raised-2'} rounded-full px-3 py-1 text-xs font-medium cursor-pointer transition-colors`}
        >
          {a.title}
        </AppButton>
      ))}
    </div>
  );
}

/**
 * Where n tiles of 340 px fit to a row but n of 384 do not (each with its 8 px margin, 12 px between), they share the
 * row: three to it on an iPad lying down with both columns folded (Lars, 2026-11-03), two or four in a window of that
 * width. Elsewhere they stay 384 px.
 */
/**
 * Below `lg` (a phone, upright or lying down; an iPad upright), by the list's own width, not the screen's: one to a row,
 * two from 460 px and three from 700 px, so lying down beside the live picture they are two and not three a third of a
 * narrow column wide (Lars, 2026-12-15: too small).
 */
const NARROW = 'max-lg:@min-[460px]:w-[calc((100%-1.75rem)/2)] max-lg:@min-[700px]:w-[calc((100%-3rem)/3)]';

/** "Tryck Enter för att visa" goes while Tab has the focus on another slide of the item, the one ↵ then shows. */
const NOT_ENTER = 'group-has-[[data-picked=false][data-focus-from=tab]:focus-visible]/slides:hidden';

const FIT = 'lg:@min-[708px]:@max-[796px]:w-[calc((100%-1.75rem)/2)] lg:@min-[1068px]:@max-[1200px]:w-[calc((100%-3rem)/3)] lg:@min-[1428px]:@max-[1604px]:w-[calc((100%-4.25rem)/4)]';

/**
 * The slides of an item, or a song in the add dialog; with the overlay the item
 * carries drawn above each, and no credits (SlideGrid.razor gives its tiles none).
 * A wrapping grid of tiles: below `lg` one to three to a row by the list's width (`NARROW`), from `lg` 384 px
 * each (SlideGrid.razor's scale), shrinking to no less than 340 px where that fits one more to a row (`FIT`); or with
 * `column` one under the other at full
 * width, as the add dialog's preview, which marks its search's words with `highlight`.
 * With `shown`, while presenting, each tile is a button that shows its slide live, and the
 * one shown is marked (SlideGrid.razor's SelectSlide). With `picked`, before presenting, a tile clicked gets the
 * current app's blue outline and nothing more (spec 04: Starta presentation still starts black; Lars, 2026-11-03);
 * while presenting the slide ↵ shows, which wins over the red of the one shown (VISAS still says it). Each tile names
 * its slide (`data-slide`, `itemId`/part) for the arrows to move through them as they stand (useEditorKeys.ts).
 * `media`, before presenting, goes over an audio or video item's one tile: its preview's controls, in place of the
 * tile's speaker and number, as the live picture has them (MediaPreview.tsx).
 */
export function SlideGrid({
  slides,
  label,
  theme,
  overlayId = null,
  column,
  highlight,
  shown,
  picked,
  itemId,
  media,
  typing = false,
}: {
  /** The item the slides are of, for `data-slide`. */
  itemId?: string;
  slides: ItemSlides['slides'];
  label: string;
  theme: Theme;
  overlayId?: string | null;
  column?: boolean;
  highlight?: string;
  shown?: { pointer: LivePointer; itemId: string; mark: (partIndex: number) => SlideMarkKind | null; onShow: (partIndex: number) => void };
  picked?: { partIndex: number | null; onPick: (partIndex: number) => void };
  media?: ReactNode;
  /** While presenting, digits are being typed: the slide they name has its number lit (Lars, 2026-11-25). */
  typing?: boolean;
}) {
  const overlay = useShownOverlay(overlayId);
  const size = column ? '' : `w-full ${NARROW} lg:w-96 m-1 ${FIT}`;
  if (shown || picked) {
    return (
      <ol className="group/slides @container flex flex-wrap gap-3" aria-label={label}>
        {slides.map((s, i) => {
          // After Släck nothing is shown: the slide last shown is only outlined in grey, where → goes on from.
          const here = !!shown && shown.pointer.itemId === shown.itemId && shown.pointer.partIndex === i;
          const live = here && !shown.pointer.black;
          // Outlined in blue: before presenting the slide picked, while presenting the one ↵ shows (useEditorKeys.ts).
          const chosen = picked?.partIndex === i;
          // VISAS on the slide shown; while presenting, ENTER on the one made ready, unless it is that one.
          const mark = shown?.mark(i) === 'shown' ? 'shown' : shown && chosen ? 'enter' : null;
          return (
            <li key={s.key} className={`${size} flex relative`}>
              <AppButton
                variant="plain"
                aria-label={`${label} ${i + 1}`}
                aria-pressed={shown ? live : chosen}
                data-current={live}
                data-rested={(here && shown.pointer.black) || undefined}
                data-picked={chosen}
                data-slide={itemId && `${itemId}/${i}`}
                className={`${tileClass(shown && !chosen ? { selected: live, live: true, rested: here && shown.pointer.black } : { selected: chosen })} w-full p-0`}
                onClick={() => (shown ? shown.onShow(i) : picked?.onPick(i))}
              >
                <SlideView slide={s} theme={theme} overlay={overlay} credits={false} />
                {!media && <AudioMark slide={s} />}
                {mark && <SlideMark kind={mark} className={`absolute top-2 left-2 z-[3] ${mark === 'enter' ? NOT_ENTER : ''}`} />}
                {/* Its number, for a number and ↵ to show it while presenting (Lars, 2026-11-07); 6 px in and 10 round,
                    so its end follows the tile's 16 px corner, as the part's label does (SlideView). */}
                {!media && (
                  <span className={`absolute bottom-1.5 right-1.5 z-[3] min-w-5 rounded-full px-1.5 text-center text-xs/5 font-semibold tabular-nums text-white ${typing && chosen ? 'bg-sky-500' : 'bg-black/55'}`} aria-hidden>
                    {i + 1}
                  </span>
                )}
              </AppButton>
              {media}
            </li>
          );
        })}
      </ol>
    );
  }
  return (
    <ol className={column ? 'flex flex-col gap-2' : '@container flex flex-wrap gap-3'} aria-label={label}>
      {slides.map((s, i) => (
        <li key={s.key} className={`${tileClass({ interactive: false })} ${size}`} aria-label={`${label} ${i + 1}`}>
          <SlideView slide={s} theme={theme} overlay={overlay} credits={false} highlight={highlight} />
          <AudioMark slide={s} />
        </li>
      ))}
    </ol>
  );
}
