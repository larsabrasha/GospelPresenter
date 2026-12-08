import { EVENT_LIMITS } from '@gp/core';
import { useState } from 'react';
import { useDb } from '../../db/react.tsx';
import { t, type TextKey } from '../../i18n.ts';
import { newId } from '../../ids.ts';
import { AddButton } from '../../ui/AddButton.tsx';
import { AppButton } from '../../ui/AppButton.tsx';
import { useTrySave } from '../../ui/AutoSave.tsx';
import { Dialog, DialogButtons } from '../../ui/Dialog.tsx';
import { FloatingInput } from '../../ui/Floating.tsx';
import { CheckIcon, GripIcon } from '../../ui/icons.tsx';
import { MENU_CARD } from '../../ui/List.tsx';
import { MoreMenu } from '../../ui/MoreMenu.tsx';
import { PageContainer, PageHeader } from '../../ui/PageContainer.tsx';
import { useSortable } from '../../ui/sortable.ts';
import { CalendarDot, useCalendars } from './CalendarPill.tsx';
import type { Calendar } from './data.ts';
import { TONE_COUNT, toneOf } from './tones.ts';

/**
 * Kalendrar under Inställningar (docs/calendars.md; Lars, 2026-12-07), for an Admin, as Lokaler: the church's
 * calendars, each its colour, its name and how many events are in it, in the order a row is dragged to (the first is
 * the one an event gets when nothing names one). + makes one; a row's … changes its name and colour, or removes it,
 * asking which calendar its events go to. The last one stays.
 */
export function Calendars() {
  const db = useDb();
  const trySave = useTrySave();
  const list = useCalendars();
  // A new calendar (null) or one changed.
  const [editing, setEditing] = useState<Calendar | null | undefined>(undefined);
  const [removing, setRemoving] = useState<Calendar | null>(null);
  const move = (from: number, to: number) => {
    const c = list?.[from];
    if (!c || to < 0 || to >= list.length || to === from) return;
    void trySave(db.mutate('moveCalendar', { id: c.id, to, at: Date.now() }));
  };
  const { listRef, rowStyle, handle, dragging } = useSortable<HTMLUListElement>(move);
  return (
    <PageContainer>
      <PageHeader title={t('calendars.title')}>
        {/* Past the limit the core refuses it, and says so (EVENT_LIMITS.calendars). */}
        <AddButton label={t('calendars.new')} onClick={() => setEditing(null)} />
      </PageHeader>
      {!!list?.length && (
        <ul ref={listRef} className={MENU_CARD} aria-label={t('calendars.title')}>
          {list.map((c, i) => (
            <li
              key={c.id}
              data-sort-row
              style={rowStyle(i)}
              className={`flex items-center gap-3 pr-2 min-h-12 bg-surface first:rounded-t-xl last:rounded-b-xl border-b-[0.5px] border-separator last:border-b-0 ${dragging === i ? 'shadow-lg' : ''}`}
              onKeyDown={(e) => {
                if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
                e.preventDefault();
                move(i, e.key === 'ArrowUp' ? i - 1 : i + 1);
              }}
            >
              {/* The grip drags the row, by mouse or finger; Alt+↑/↓ moves it from the keyboard, as Etiketter's rows. */}
              <div {...handle(i)} title={t('calendars.drag', { name: c.name })} className="flex items-center justify-center w-10 self-stretch shrink-0 touch-none cursor-grab active:cursor-grabbing text-stone-400 dark:text-stone-500">
                <GripIcon className="size-4" />
              </div>
              <CalendarDot color={c.color} className="size-3" />
              <span className="flex-1 min-w-0 truncate">{c.name}</span>
              <span className="shrink-0 text-sm text-stone-500 dark:text-stone-400 tabular-nums">{c.events === 1 ? t('calendars.eventsOne') : t('calendars.events', { n: c.events })}</span>
              <MoreMenu
                name={c.name}
                choices={[
                  { label: t('calendars.edit'), onChoose: () => setEditing(c) },
                  // The last one stays: every event is in one.
                  ...(list.length > 1 ? [{ label: t('common.delete'), danger: true, onChoose: () => setRemoving(c) }] : []),
                ]}
              />
            </li>
          ))}
        </ul>
      )}
      {editing !== undefined && list && (
        <CalendarDialog
          calendar={editing}
          color={editing?.color ?? freeColor(list)}
          onClose={() => setEditing(undefined)}
          submit={async (name, color) => {
            const at = Date.now();
            const ok = await trySave(editing ? db.mutate('updateCalendar', { id: editing.id, name, color, at }) : db.mutate('createCalendar', { id: newId(), name, color, at }));
            if (ok) setEditing(undefined);
          }}
        />
      )}
      {removing && list && (
        <RemoveDialog
          calendar={removing}
          others={list.filter((c) => c.id !== removing.id)}
          onClose={() => setRemoving(null)}
          submit={async (moveTo) => {
            if (await trySave(db.mutate('deleteCalendar', { id: removing.id, moveTo, at: Date.now() }))) setRemoving(null);
          }}
        />
      )}
    </PageContainer>
  );
}

/** A new calendar's colour: the first no calendar has, else the next round. */
const freeColor = (list: Calendar[]) => Array.from({ length: TONE_COUNT }, (_, i) => i).find((i) => !list.some((c) => c.color === i)) ?? list.length % TONE_COUNT;

/** The colours' names, for screen readers and as the swatches' tooltips. */
const COLOR_NAMES: TextKey[] = ['calendars.color0', 'calendars.color1', 'calendars.color2', 'calendars.color3', 'calendars.color4', 'calendars.color5', 'calendars.color6', 'calendars.color7'];

/** Ny kalender, or one changed: its name and its colour, a swatch of each to choose. */
function CalendarDialog({ calendar, color: initial, submit, onClose }: { calendar: Calendar | null; color: number; submit: (name: string, color: number) => Promise<void>; onClose: () => void }) {
  const [name, setName] = useState(calendar?.name ?? '');
  const [color, setColor] = useState(initial);
  const [busy, setBusy] = useState(false);
  return (
    <Dialog title={calendar ? t('calendars.edit') : t('calendars.new')} onClose={onClose}>
      <form
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!name.trim() || busy) return;
          setBusy(true);
          await submit(name.trim(), color);
          setBusy(false);
        }}
      >
        <FloatingInput label={t('calendars.name')} autoFocus maxChars={EVENT_LIMITS.calendarName} value={name} onChange={(e) => setName(e.target.value)} />
        <div className="space-y-2">
          <p className="text-sm font-medium">{t('calendars.color')}</p>
          <div role="radiogroup" aria-label={t('calendars.color')} className="flex flex-wrap gap-2.5">
            {COLOR_NAMES.map((key, i) => (
              <AppButton
                key={key}
                variant="plain"
                role="radio"
                aria-checked={i === color}
                aria-label={t(key)}
                title={t(key)}
                className={`size-9 touch:size-10 rounded-full grid place-items-center cursor-pointer text-white ${toneOf(i).dot} ${i === color ? 'ring-2 ring-offset-2 ring-stone-900 dark:ring-white ring-offset-surface' : ''}`}
                onClick={() => setColor(i)}
              >
                {i === color && <CheckIcon className="size-4" />}
              </AppButton>
            ))}
          </div>
        </div>
        <DialogButtons>
          <AppButton variant="cancel" onClick={onClose}>
            {t('common.cancel')}
          </AppButton>
          <AppButton type="submit" disabled={!name.trim()} loading={busy}>
            {calendar ? t('common.save') : t('common.create')}
          </AppButton>
        </DialogButtons>
      </form>
    </Dialog>
  );
}

/** Ta bort: which of the other calendars the removed one's events and templates go to, the first to start with. */
function RemoveDialog({ calendar, others, submit, onClose }: { calendar: Calendar; others: Calendar[]; submit: (moveTo: string) => Promise<void>; onClose: () => void }) {
  const [moveTo, setMoveTo] = useState(others[0]!.id);
  const [busy, setBusy] = useState(false);
  return (
    <Dialog title={t('calendars.deleteTitle', { name: calendar.name })} onClose={onClose}>
      <div className="space-y-4">
        <p className="text-sm text-stone-600 dark:text-stone-300">{t('calendars.deleteText')}</p>
        <div role="radiogroup" aria-label={t('calendars.moveTo')} className="rounded-xl border border-stone-200 dark:border-stone-600 overflow-hidden [&>*+*]:border-t-[0.5px] [&>*+*]:border-separator">
          {others.map((c) => (
            <AppButton
              key={c.id}
              variant="plain"
              role="radio"
              aria-checked={c.id === moveTo}
              className="w-full flex items-center gap-3 px-4 min-h-11 text-left cursor-pointer hover:bg-stone-200/60 dark:hover:bg-white/[0.06]"
              onClick={() => setMoveTo(c.id)}
            >
              <CalendarDot color={c.color} />
              <span className="flex-1 min-w-0 truncate">{c.name}</span>
              {c.id === moveTo && <CheckIcon className="size-4 shrink-0 text-sky-600 dark:text-sky-400" />}
            </AppButton>
          ))}
        </div>
        <DialogButtons>
          <AppButton variant="cancel" onClick={onClose}>
            {t('common.cancel')}
          </AppButton>
          <AppButton
            variant="danger"
            filled
            loading={busy}
            onClick={async () => {
              setBusy(true);
              await submit(moveTo);
              setBusy(false);
            }}
          >
            {t('common.delete')}
          </AppButton>
        </DialogButtons>
      </div>
    </Dialog>
  );
}
