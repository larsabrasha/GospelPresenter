import { EVENT_LIMITS } from '@gp/core';
import { useState } from 'react';
import { useDataReading, useDb } from '../../db/react.tsx';
import { t } from '../../i18n.ts';
import { newId } from '../../ids.ts';
import { AddButton } from '../../ui/AddButton.tsx';
import { useTrySave } from '../../ui/AutoSave.tsx';
import { useConfirm } from '../../ui/Dialog.tsx';
import { EmptySmall } from '../../ui/Empty.tsx';
import { BuildingIcon } from '../../ui/icons.tsx';
import { MENU_CARD } from '../../ui/List.tsx';
import { MoreMenu } from '../../ui/MoreMenu.tsx';
import { NameDialog } from '../../ui/NameDialog.tsx';
import { PageContainer, PageHeader } from '../../ui/PageContainer.tsx';
import { CALENDAR_READS, rooms, type Room } from './data.ts';

/**
 * Lokaler under Inställningar (docs/planning.md, "Rooms"; Lars, 2026-11-29), for an Admin: the church's rooms by name,
 * which an event takes as its place. + names a new one; a row's … renames or deletes it, asked first, the events that
 * took it keeping their place as written.
 */
export function Rooms() {
  const db = useDb();
  const trySave = useTrySave();
  const list = useDataReading(rooms, [], CALENDAR_READS);
  const { dialog, ask } = useConfirm();
  // A new room (null) or one renamed.
  const [naming, setNaming] = useState<Room | null | undefined>(undefined);
  const remove = (room: Room) =>
    ask({
      title: t('rooms.delete'),
      text: t('rooms.deleteText', { name: room.name }),
      bold: room.name,
      confirm: t('common.delete'),
      busy: t('common.deleting'),
      run: async () => void (await trySave(db.mutate('deleteRoom', { id: room.id, at: Date.now() }))),
    });
  return (
    <PageContainer>
      {dialog}
      <PageHeader title={t('rooms.title')}>
        <AddButton label={t('rooms.new')} onClick={() => setNaming(null)} />
      </PageHeader>
      {list && !list.length && <EmptySmall icon={<BuildingIcon className="size-10 mb-3 text-stone-300 dark:text-stone-600" />} title={t('rooms.empty')} text={t('rooms.emptyText')} />}
      {!!list?.length && (
        <ul className={MENU_CARD} aria-label={t('rooms.title')}>
          {list.map((room) => (
            <li key={room.id} className="flex items-center gap-3 pl-5 pr-2 min-h-12 border-b-[0.5px] border-separator last:border-b-0">
              <span className="flex-1 min-w-0 truncate">{room.name}</span>
              <MoreMenu
                name={room.name}
                choices={[
                  { label: t('rooms.rename'), onChoose: () => setNaming(room) },
                  { label: t('common.delete'), danger: true, onChoose: () => remove(room) },
                ]}
              />
            </li>
          ))}
        </ul>
      )}
      {naming !== undefined && (
        <NameDialog
          title={naming ? t('rooms.rename') : t('rooms.new')}
          label={t('rooms.name')}
          maxChars={EVENT_LIMITS.roomName}
          initial={naming?.name ?? ''}
          onClose={() => setNaming(undefined)}
          submit={async (name) => {
            const at = Date.now();
            const ok = await trySave(naming ? db.mutate('renameRoom', { id: naming.id, name, at }) : db.mutate('createRoom', { id: newId(), name, at }));
            if (ok) setNaming(undefined);
          }}
        />
      )}
    </PageContainer>
  );
}
