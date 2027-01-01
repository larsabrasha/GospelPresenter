import type { PresentationItem } from '@gp/core';
import { moveChosen } from '@gp/core/core';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { itemsOf } from '../../db/queries.ts';
import { useDb } from '../../db/react.tsx';
import { t } from '../../i18n.ts';
import { AppButton } from '../../ui/AppButton.tsx';
import { useSaveFailed } from '../../ui/AutoSave.tsx';
import { handFocus } from '../../ui/focusFrom.ts';
import { SKY_TINT } from '../../ui/glass.ts';
import { ChevronDownIcon, ChevronUpIcon, TrashIcon } from '../../ui/icons.tsx';

/**
 * Select mode's foot (RunningOrder): Flytta upp, Flytta ned and Ta bort for the ticked items, or what to tick while none
 * is. The two move them without a drag (issue 81; WCAG 2.5.7), one step a press, by the core's rule (`moveChosen`): each
 * keeps its distance to the others, and none moves when one of them is already at that end. The button is dimmed there but
 * keeps the focus, which a disabled one loses. Where they came to is told to a screen reader. On a computer each has 44 px
 * to a press, drawn 36 high as its other buttons (issue 84).
 */
export function TickedFoot({ items, chosen, onReveal, onRemove }: { items: PresentationItem[]; chosen: readonly string[]; onReveal: (itemId: string) => void; onRemove: () => void }) {
  const db = useDb();
  const saveFailed = useSaveFailed();
  const [told, setTold] = useState('');
  // A press waits for the one before it and reads the order anew, so quick ones move the items as slow ones do.
  const queue = useRef(Promise.resolve());
  // The item that goes first and the place it is on its way to: the list scrolls to it as it lands there, and only then,
  // so a change from another device scrolls nothing.
  const landing = useRef<{ itemId: string; at: number } | null>(null);
  useEffect(() => {
    const to = landing.current;
    if (!to || items[to.at]?.id !== to.itemId) return;
    landing.current = null;
    onReveal(to.itemId);
  }, [items, onReveal]);

  // The buttons gone with the focus on one, as another device removed the last ticked item: it goes to what stands there now.
  const hint = useRef<HTMLDivElement>(null);
  const none = chosen.length === 0;
  const hadNone = useRef(none);
  useLayoutEffect(() => {
    if (none && !hadNone.current) handFocus(hint.current);
    hadNone.current = none;
  }, [none]);

  const step = async (by: -1 | 1) => {
    const order = async () => (await itemsOf(db, items[0]!.presentationId)).map((i) => i.id);
    const before = await order();
    const moves = moveChosen(before, chosen, by);
    if (!moves.length) return;
    landing.current = { itemId: moves[0]!, at: before.indexOf(moves[0]!) + by };
    for (const itemId of moves) await db.mutate('moveItem', { itemId, by });
    const after = await order();
    const place = { at: after.findIndex((id) => moves.includes(id)) + 1, of: after.length };
    setTold(moves.length === 1 ? t('presentation.movedOne', { title: items.find((i) => i.id === moves[0])?.title ?? '', ...place }) : t('presentation.movedMany', { n: moves.length, ...place }));
  };
  const press = (by: -1 | 1) => {
    queue.current = queue.current.then(() => step(by)).catch((e: unknown) => {
      console.error('save failed', e);
      saveFailed();
    });
  };
  const order = items.map((i) => i.id);
  const arrow = (by: -1 | 1, label: string, Icon: typeof ChevronUpIcon) => (
    <AppButton
      variant="plain"
      aria-label={label}
      title={label}
      aria-disabled={moveChosen(order, chosen, by).length === 0}
      onClick={() => press(by)}
      className={`relative before:absolute before:-inset-1 touch:before:inset-0 shrink-0 size-9 touch:size-11 rounded-full flex items-center justify-center cursor-pointer aria-disabled:opacity-50 aria-disabled:cursor-default ${SKY_TINT}`}
    >
      <Icon className="size-4" />
    </AppButton>
  );

  return (
    <>
      <p role="status" className="sr-only">
        {told}
      </p>
      {chosen.length ? (
        <div className="flex items-center gap-2">
          {arrow(-1, t('common.moveUp'), ChevronUpIcon)}
          {arrow(1, t('common.moveDown'), ChevronDownIcon)}
          <AppButton
            variant="plain"
            className="relative before:absolute before:inset-x-0 before:-inset-y-1 touch:before:inset-y-0 text-sm text-center flex-1 min-w-0 max-w-sm whitespace-nowrap bg-red-500 text-white px-3 h-9 touch:h-11 rounded-full hover:bg-red-600 cursor-pointer flex items-center justify-center gap-2"
            onClick={onRemove}
          >
            <TrashIcon className="size-4 shrink-0" strokeWidth={1.5} />
            {/* Fewer words where there is no room for all, in a computer's column and on the narrowest phone; the name a
                screen reader says has what is seen and then the rest. */}
            <span className="hidden @[19rem]:inline">{t('presentation.removeTicked', { n: chosen.length })}</span>
            <span className="@[19rem]:hidden">
              {t('presentation.removeCount', { n: chosen.length })}
              <span className="sr-only"> {t('presentation.ticked')}</span>
            </span>
          </AppButton>
        </div>
      ) : (
        <div ref={hint} tabIndex={-1} className="text-sm text-center text-stone-400 dark:text-stone-500 py-2.5">{t('presentation.tickHint')}</div>
      )}
    </>
  );
}
