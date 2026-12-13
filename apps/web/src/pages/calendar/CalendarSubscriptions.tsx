import { EVENT_LIMITS } from '@gp/core';
import { useState } from 'react';
import { api } from '../../auth/api.ts';
import { useDataReading, useDb } from '../../db/react.tsx';
import { locale, t } from '../../i18n.ts';
import { newId } from '../../ids.ts';
import { AppButton } from '../../ui/AppButton.tsx';
import { useTrySave } from '../../ui/AutoSave.tsx';
import { Dialog, DialogButtons, useConfirm } from '../../ui/Dialog.tsx';
import { FloatingInput } from '../../ui/Floating.tsx';
import { PlusIcon } from '../../ui/icons.tsx';
import { MENU_CARD } from '../../ui/List.tsx';
import { MoreMenu } from '../../ui/MoreMenu.tsx';
import { localToday } from '../dashboard.ts';
import { CalendarDot } from './CalendarPill.tsx';
import { ColorSwatches } from './ColorSwatches.tsx';
import { calendarSubscriptions, CALENDAR_READS, type Calendar, type CalendarSubscription } from './data.ts';
import { icsAddresses } from './icsAddresses.ts';
import { freeColor } from './tones.ts';

/** Sweden's public holidays, as Google keeps them: the calendar a church most often wants beside its own. */
const SWEDISH_HOLIDAYS = 'https://calendar.google.com/calendar/ical/sv.swedish%23holiday%40group.v.calendar.google.com/public/basic.ics';

/**
 * Prenumerationer under Kalendrar (docs/calendars.md, "Subscriptions"; Lars, 2026-12-13), for an Admin: the calendars
 * the church subscribes to, each its colour, its name, and when the server last fetched it or what failed then. A new
 * one, or one with a new address, is fetched at once, once this device has sent it; offline the server's hourly look
 * fetches it later.
 */
export function CalendarSubscriptions({ taken }: { taken: Calendar[] }) {
  const db = useDb();
  const trySave = useTrySave();
  const { dialog, ask } = useConfirm();
  const list = useDataReading((d) => calendarSubscriptions(d, localToday()), [], CALENDAR_READS);
  // A new subscription (null) or one changed.
  const [editing, setEditing] = useState<CalendarSubscription | null | undefined>(undefined);
  // Offline, or the sync failing, leaves it to the server's next hour: nothing to show here.
  const fetchNow = (id: string) => void db.syncNow().then(() => api('POST', '/api/calendar-subscriptions/refresh', { id })).catch(() => undefined);
  const remove = (s: CalendarSubscription) =>
    ask({
      title: t('subscriptions.deleteTitle', { name: s.name }),
      text: t('subscriptions.deleteText'),
      confirm: t('common.delete'),
      busy: t('common.deleting'),
      run: async () => void (await trySave(db.mutate('deleteCalendarSubscription', { id: s.id }))),
    });
  if (!list) return null;
  return (
    <section className="space-y-2 mt-8" aria-labelledby="subscriptions-title">
      {dialog}
      <h2 id="subscriptions-title" className="text-sm/5 font-semibold text-stone-500 dark:text-stone-400 px-5">
        {t('subscriptions.title')}
      </h2>
      <ul className={MENU_CARD} aria-label={t('subscriptions.title')}>
        {list.map((s) => (
          <li key={s.id} className="flex items-center gap-3 pl-5 pr-2 min-h-14 py-2 border-b-[0.5px] border-separator">
            <CalendarDot color={s.color} className="size-3" />
            <span className="flex-1 min-w-0">
              <span className="block truncate">{s.name}</span>
              <span className={`block truncate text-xs ${s.error ? 'text-red-600 dark:text-red-400' : 'text-stone-500 dark:text-stone-400'}`}>{statusOf(s)}</span>
            </span>
            <MoreMenu
              name={s.name}
              choices={[
                { label: t('subscriptions.edit'), onChoose: () => setEditing(s) },
                { label: t('subscriptions.fetchNow'), onChoose: () => fetchNow(s.id) },
                { label: t('common.delete'), danger: true, onChoose: () => remove(s) },
              ]}
            />
          </li>
        ))}
        <li>
          <AppButton variant="plain" className="w-full flex items-center gap-3 px-5 min-h-12 text-left cursor-pointer text-sky-600 dark:text-sky-400 rounded-b-xl hover:bg-stone-200/60 dark:hover:bg-white/[0.06]" onClick={() => setEditing(null)}>
            <PlusIcon className="size-4" strokeWidth={2.25} />
            {t('subscriptions.new')}
          </AppButton>
        </li>
      </ul>
      <p className="text-xs text-stone-500 dark:text-stone-400 px-5">{t('subscriptions.hint')}</p>
      {editing !== undefined && (
        <SubscriptionDialog
          subscription={editing}
          color={editing?.color ?? freeColor([...taken, ...list])}
          onClose={() => setEditing(undefined)}
          submit={async (name, url, color) => {
            const at = Date.now();
            const id = editing?.id ?? newId();
            const ok = await trySave(editing ? db.mutate('updateCalendarSubscription', { id, name, url, color, at }) : db.mutate('createCalendarSubscription', { id, name, url, color, at }));
            if (!ok) return;
            setEditing(undefined);
            if (!editing || editing.url !== url) fetchNow(id);
          }}
        />
      )}
    </section>
  );
}

/** "Hämtad 13 dec 07:10 · 12 händelser", what failed then, or that it is not fetched yet. */
function statusOf(s: CalendarSubscription): string {
  if (s.error === 'not-a-calendar') return t('subscriptions.notACalendar');
  if (s.error === 'refused') return t('subscriptions.refused');
  if (s.error === 'unreadable') return t('subscriptions.unreadable');
  if (s.error === 'too-large') return t('subscriptions.tooLarge');
  if (s.error) return t('subscriptions.unreachable');
  if (s.fetchedAt === null) return t('subscriptions.notYet');
  const when = new Date(s.fetchedAt).toLocaleString(locale(), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  return `${t('subscriptions.fetched', { when })} · ${s.events === 1 ? t('calendars.eventsOne') : t('calendars.events', { n: s.events })}`;
}

/** Prenumerera på kalender, or one changed: its name, its address (a Google Calendar link read as its own), its colour. */
function SubscriptionDialog({ subscription, color: initial, submit, onClose }: { subscription: CalendarSubscription | null; color: number; submit: (name: string, url: string, color: number) => Promise<void>; onClose: () => void }) {
  const [name, setName] = useState(subscription?.name ?? '');
  const [address, setAddress] = useState(subscription?.url ?? '');
  const [color, setColor] = useState(initial);
  const [busy, setBusy] = useState(false);
  // The first calendar a pasted address names; a Google embed naming several takes the first.
  const url = icsAddresses(address)[0] ?? null;
  const bad = !!address.trim() && !url;
  return (
    <Dialog title={subscription ? t('subscriptions.edit') : t('subscriptions.new')} onClose={onClose}>
      <form
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!name.trim() || !url || busy) return;
          setBusy(true);
          await submit(name.trim(), url, color);
          setBusy(false);
        }}
      >
        <FloatingInput label={t('calendars.name')} autoFocus maxChars={EVENT_LIMITS.calendarName} value={name} onChange={(e) => setName(e.target.value)} />
        <div className="space-y-1.5">
          <FloatingInput label={t('subscriptions.url')} type="url" inputMode="url" hasError={bad} maxChars={EVENT_LIMITS.subscriptionUrl} value={address} onChange={(e) => setAddress(e.target.value)} />
          {bad && <p className="text-xs text-red-600 dark:text-red-400 px-1">{t('subscriptions.badUrl')}</p>}
          {!subscription && !address && (
            <AppButton
              variant="secondary"
              onClick={() => {
                setAddress(SWEDISH_HOLIDAYS);
                if (!name.trim()) setName(t('subscriptions.holidaysName'));
              }}
            >
              {t('subscriptions.holidays')}
            </AppButton>
          )}
        </div>
        <ColorSwatches color={color} onColor={setColor} />
        <DialogButtons>
          <AppButton variant="cancel" onClick={onClose}>
            {t('common.cancel')}
          </AppButton>
          <AppButton type="submit" disabled={!name.trim() || !url} loading={busy}>
            {subscription ? t('common.save') : t('subscriptions.subscribe')}
          </AppButton>
        </DialogButtons>
      </form>
    </Dialog>
  );
}
