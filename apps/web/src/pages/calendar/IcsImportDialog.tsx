import { EVENT_LIMITS, eventsFromIcs, type IcsImport, type MutatorArgs } from '@gp/core';
import { useState } from 'react';
import { api } from '../../auth/api.ts';
import { useDataReading, useDb } from '../../db/react.tsx';
import { t } from '../../i18n.ts';
import { newId } from '../../ids.ts';
import { AppButton } from '../../ui/AppButton.tsx';
import { useTrySave } from '../../ui/AutoSave.tsx';
import { Dialog, DialogButtons } from '../../ui/Dialog.tsx';
import { SimpleInput, SimpleSelect } from '../../ui/SimpleInput.tsx';
import { useToast } from '../../ui/Toast.tsx';
import { CalendarDot, useCalendars } from './CalendarPill.tsx';
import { orgTimeZone, type Calendar } from './data.ts';
import { icsAddresses } from './icsAddresses.ts';
import { freeColor } from './tones.ts';
import { DEMO } from '../../demo/demo.ts';
import { NotInDemoLine } from '../../demo/NotInDemo.tsx';

// Importera från kalender (docs/planning.md, "Import from a calendar"): an address (a Google Calendar link naming
// several calendars is each of them) fetched by the server, or a file chosen; each calendar read shown with how many
// events it gives and the calendar they go to, ticked; nothing saved before Importera.

/** A calendar read: from where, what it gave (or why it gave nothing), whether it is taken, and where its events go. */
interface Source {
  from: string;
  read: IcsImport | null;
  failed: string | null;
  on: boolean;
  /** A calendar's id, or NEW for a new calendar of the read one's name. */
  to: string;
}
const NEW = '';

/** Where a calendar read goes at first: the church's of its name, else a new one (for an Admin), else the first. */
const targetOf = (name: string | null, list: Calendar[], admin: boolean) =>
  list.find((c) => name && c.name.toLocaleLowerCase() === name.toLocaleLowerCase())?.id ?? (admin ? NEW : (list[0]?.id ?? NEW));

type Save = <N extends 'createCalendar' | 'importEvents'>(name: N, args: MutatorArgs<N>) => Promise<boolean>;

/** Saves the calendars read, each into its calendar, a new one made first where chosen; false once a save fails. */
async function importSources(taken: Source[], calendars: Calendar[], save: Save): Promise<boolean> {
  const colors: { color: number }[] = [...calendars];
  for (const s of taken) {
    const events = s.read!.events;
    let calendarId = s.to;
    if (calendarId === NEW) {
      const color = freeColor(colors);
      colors.push({ color });
      calendarId = newId();
      if (!(await save('createCalendar', { id: calendarId, name: s.read!.name ?? t('icsImport.unnamed'), color, at: Date.now() }))) return false;
    }
    for (let i = 0; i < events.length; i += EVENT_LIMITS.importAtOnce)
      if (!(await save('importEvents', { events: events.slice(i, i + EVENT_LIMITS.importAtOnce), at: Date.now(), calendarId }))) return false;
  }
  return true;
}

export function IcsImportDialog({ today, admin, onClose }: { today: string; admin: boolean; onClose: () => void }) {
  const db = useDb();
  const trySave = useTrySave();
  const toast = useToast();
  const calendars = useCalendars();
  const zone = useDataReading(orgTimeZone, [], ['org_settings']);
  const [address, setAddress] = useState('');
  const [sources, setSources] = useState<Source[]>([]);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const source = (from: string, text: string | null, failed: string | null): Source => {
    try {
      const read = text === null ? null : eventsFromIcs(text, { today, zone: zone! });
      return { from, read, failed, on: !!read?.events.length, to: targetOf(read?.name ?? null, calendars ?? [], admin) };
    } catch {
      return { from, read: null, failed: t('icsImport.failed', { address: from }), on: false, to: NEW };
    }
  };
  const fetched = async (url: string): Promise<Source> => {
    const r = await api<{ text?: string }>('POST', '/api/calendar-import', { url }).catch(() => null);
    if (r?.body?.text) return source(url, r.body.text, null);
    return source(url, null, r?.error === 'fetch-failed' && url.includes('calendar.google.com') ? t('icsImport.private') : t('icsImport.failed', { address: url }));
  };
  const readAddress = async () => {
    const urls = icsAddresses(address);
    if (!urls.length) return setProblem(t('icsImport.noAddress'));
    setProblem(null);
    setBusy(true);
    setSources(await Promise.all(urls.map(fetched)));
    setBusy(false);
  };
  const readFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    setProblem(null);
    setSources(await Promise.all([...files].map(async (f) => source(f.name, await f.text(), null))));
  };
  const change = (i: number, to: Partial<Source>) => setSources((all) => all.map((s, j) => (j === i ? { ...s, ...to } : s)));

  const taken = sources.filter((s) => s.on && s.read?.events.length);
  const count = taken.reduce((n, s) => n + s.read!.events.length, 0);
  const run = async () => {
    if (!count || busy) return;
    setBusy(true);
    const ok = await importSources(taken, calendars ?? [], (name, args) => trySave(db.mutate(name, args)));
    setBusy(false);
    if (!ok) return;
    toast(t('icsImport.done', { n: count }));
    onClose();
  };

  return (
    <Dialog title={t('icsImport.title')} onClose={onClose}>
      <p className="text-sm text-stone-600 dark:text-stone-300">{t('icsImport.hint')}</p>
      {/* The server reads an address for the app (no CORS): a file only, in the demo (docs/demo.md). */}
      {DEMO ? <NotInDemoLine className="text-sm" /> : <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void readAddress();
        }}
      >
        <SimpleInput className="flex-1 min-w-0" aria-label={t('icsImport.address')} placeholder="https://…" value={address} onChange={(e) => setAddress(e.target.value)} />
        <AppButton type="submit" variant="secondary" disabled={!address.trim() || busy || !zone}>
          {busy && !sources.length ? t('icsImport.reading') : t('icsImport.read')}
        </AppButton>
      </form>}
      <AppButton asLabel variant="secondary" disabled={!zone || busy}>
        {t('icsImport.pick')}
        <input type="file" data-testid="ics-file" multiple accept=".ics,text/calendar" className="sr-only" disabled={!zone || busy} onChange={(e) => void readFiles(e.target.files)} />
      </AppButton>
      {problem && <p className="text-sm text-red-600 dark:text-red-400">{problem}</p>}
      {sources.length > 0 && calendars && (
        <ul aria-label={t('icsImport.title')} className="space-y-3">
          {sources.map((s, i) => (
            <li key={s.from} className="rounded-xl border-[0.5px] border-separator px-3 py-2.5 space-y-2 text-sm">
              {s.failed || !s.read ? (
                <p className="text-red-600 dark:text-red-400 break-all">{s.failed}</p>
              ) : (
                <SourceRow source={s} calendars={calendars} admin={admin} onChange={(to) => change(i, to)} />
              )}
            </li>
          ))}
        </ul>
      )}
      <DialogButtons>
        <AppButton variant="cancel" onClick={onClose}>
          {t('common.cancel')}
        </AppButton>
        <AppButton disabled={!count || busy} onClick={() => void run()}>
          {t('icsImport.run', { n: count })}
        </AppButton>
      </DialogButtons>
    </Dialog>
  );
}

/** A calendar read: ticked or not, its name and how many events, and the church's calendar its events go to. */
function SourceRow({ source: s, calendars, admin, onChange }: { source: Source; calendars: Calendar[]; admin: boolean; onChange: (to: Partial<Source>) => void }) {
  const read = s.read!;
  const name = read.name ?? t('icsImport.unnamed');
  const target = calendars.find((c) => c.id === s.to);
  return (
    <>
      <label className="flex items-center gap-2.5 cursor-pointer">
        <input type="checkbox" className="size-4 cursor-pointer" checked={s.on} disabled={!read.events.length} onChange={(e) => onChange({ on: e.target.checked })} />
        <span className="flex-1 min-w-0 truncate font-medium">{name}</span>
        <span className="shrink-0 text-stone-500 dark:text-stone-400 tabular-nums">{t('icsImport.events', { n: read.events.length })}</span>
      </label>
      {read.skipped.length > 0 && <p className="text-xs text-stone-500 dark:text-stone-400">{t('icsImport.skipped', { names: read.skipped.join(', ') })}</p>}
      <div className="flex items-center gap-2">
        {target && <CalendarDot color={target.color} />}
        <SimpleSelect className="flex-1 min-w-0" aria-label={t('icsImport.to')} value={s.to} disabled={!s.on} onChange={(e) => onChange({ to: e.target.value })}>
          {admin && <option value={NEW}>{t('icsImport.newCalendar', { name })}</option>}
          {calendars.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </SimpleSelect>
      </div>
    </>
  );
}
