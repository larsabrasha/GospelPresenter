import { CLASSIC, type PresentationItem } from '@gp/core';
import { useState } from 'react';
import { itemsOf } from '../../db/queries.ts';
import { useDataReading, useDb } from '../../db/react.tsx';
import { t } from '../../i18n.ts';
import { newId } from '../../ids.ts';
import { AppButton } from '../../ui/AppButton.tsx';
import { useTrySave } from '../../ui/AutoSave.tsx';
import { useConfirm } from '../../ui/Dialog.tsx';
import { Group, TEXT_ACTION } from '../../ui/Group.tsx';
import { ItemBadge, PlusIcon } from '../../ui/icons.tsx';
import { RowChevron, ROW_HOVER } from '../../ui/List.tsx';
import { MoreMenu } from '../../ui/MoreMenu.tsx';
import { href } from '../../ui/router.ts';
import { AddItemDialog } from '../presentation-editor/AddItemDialog.tsx';
import { useItemTexts } from '../presentation-editor/HeaderDialog.tsx';
import type { EventPage } from './data.ts';
import { useNewPresentationFor } from './NewPresentationFor.tsx';

/**
 * An event's Program (Lars, 2026-11-29: planning writes the order of the service, not slides for the wall): its
 * presentation's items as a plain list, a song or a programme point added last, each with its comment, moved up or down
 * or removed. It is the presentation's own running order, not a list of its own: the first item added makes the
 * presentation, named for the event and linked; Från mall… starts it from a presentation template instead. Öppna
 * presentation goes on to its slides. The slides, arrangements, pictures and the rest stay the presentation's.
 */
export function EventProgram({ page }: { page: EventPage }) {
  const db = useDb();
  const trySave = useTrySave();
  const { dialog, ask } = useConfirm();
  // The presentation made here a moment ago, before the event's page has read it.
  const [made, setMade] = useState<string | null>(null);
  const presentationId = page.presentation?.id ?? made;
  const items = useDataReading((d) => (presentationId ? itemsOf(d, presentationId) : Promise.resolve([])), [presentationId ?? ''], ['presentations', 'presentation_items']);
  const [addingSong, setAddingSong] = useState<string | null>(null);
  const texts = useItemTexts(presentationId ?? '', () => {});
  const fromTemplate = useNewPresentationFor(page, false);
  /** The presentation to add to: the event's, or a new one, named for the event and linked. */
  const ensure = async (): Promise<string | null> => {
    if (presentationId) return presentationId;
    const id = newId();
    const name = page.title.trim() || t('presentations.defaultName');
    if (!(await trySave(db.mutate('createPresentationForEvent', { eventId: page.id, presentationId: id, name, at: Date.now() })))) return null;
    setMade(id);
    return id;
  };
  const last = items?.at(-1)?.id ?? null;
  const remove = (item: PresentationItem) =>
    ask({
      title: t('common.delete'),
      text: t('presentation.removeConfirm', { title: item.title }),
      bold: item.title,
      confirm: t('common.delete'),
      run: async () => void (await trySave(db.mutate('removeItem', { itemId: item.id }))),
    });
  return (
    <Group title={t('event.program')}>
      {dialog}
      {items?.map((item, i) => (
        <div key={item.id} className="flex items-center gap-3 pl-4 pr-1 min-h-11 py-1.5">
          <ItemBadge type={item.type} />
          <span className="flex-1 min-w-0">
            <span className="block truncate">{item.title}</span>
            {item.note && <span className="block text-xs text-stone-500 dark:text-stone-400 truncate">{item.note}</span>}
          </span>
          <MoreMenu
            name={item.title}
            choices={[
              ...(item.type === 'header' ? [{ label: t('header.rename'), onChoose: () => texts.menu.onRename(item) }] : []),
              { label: t('note.title'), onChoose: () => texts.menu.onNote(item) },
              { label: t('event.moveUp'), disabled: i === 0, onChoose: () => void trySave(db.mutate('moveItem', { itemId: item.id, by: -1 })) },
              { label: t('event.moveDown'), disabled: i === items.length - 1, onChoose: () => void trySave(db.mutate('moveItem', { itemId: item.id, by: 1 })) },
              { label: t('event.removeField', { name: item.title }), danger: true, onChoose: () => remove(item) },
            ]}
          />
        </div>
      ))}
      <div className="flex flex-wrap items-center gap-2 px-4 py-2.5">
        <AppButton variant="plain" className={TEXT_ACTION} onClick={async () => setAddingSong(await ensure())}>
          <PlusIcon className="size-4" />
          {t('event.addSong')}
        </AppButton>
        <AppButton
          variant="plain"
          className={TEXT_ACTION}
          onClick={async () => {
            if (await ensure()) texts.addHeader({ afterItemId: last });
          }}
        >
          <PlusIcon className="size-4" />
          {t('header.kind')}
        </AppButton>
        {!presentationId && (
          <AppButton variant="plain" className={TEXT_ACTION} onClick={fromTemplate.start}>
            {t('event.fromTemplate')}
          </AppButton>
        )}
      </div>
      {presentationId && (
        <a href={href({ page: 'presentation', id: presentationId })} className={`flex items-center justify-between gap-3 px-4 min-h-11 no-underline text-sky-600 dark:text-sky-400 ${ROW_HOVER}`}>
          {t('event.openPresentation')}
          <RowChevron />
        </a>
      )}
      {texts.dialogs}
      {fromTemplate.picker}
      {addingSong && <AddItemDialog presentationId={addingSong} afterItemId={last} kind="songs" theme={CLASSIC} items={items ?? []} onAdded={() => {}} onClose={() => setAddingSong(null)} />}
    </Group>
  );
}
