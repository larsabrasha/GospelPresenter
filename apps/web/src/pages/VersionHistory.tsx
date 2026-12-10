import type { ReactNode } from 'react';
import { t } from '../i18n.ts';
import { AppButton } from '../ui/AppButton.tsx';
import { useTrySave } from '../ui/AutoSave.tsx';
import { useConfirm } from '../ui/Dialog.tsx';
import { CAPTION, GROUP_ROW } from '../ui/Group.tsx';
import { ClockIcon } from '../ui/icons.tsx';
import { CARD } from '../ui/List.tsx';
import { PageContainer } from '../ui/PageContainer.tsx';
import { usePeople } from './calendar/data.ts';
import { versionClock, versionDay, versionTime } from './songHistory.ts';
import type { Change, HistoryEntry } from './versionHistory.ts';

/** Återställ's question and what it does: `confirm` says it with the version's time, `run` restores, `done` after. */
export interface Restoring {
  confirm: (time: string) => string;
  run: (versionId: string) => Promise<unknown>;
  done: () => void;
}

/**
 * Historik of an event or a presentation (docs/planning.md, "History"; Lars, 2026-12-10): the owner as it is now, then
 * each version the server kept, newest first in runs by day, each with who changed it into that and what they
 * changed; Återställ gives it a version, after a question. `restore` absent shows no Återställ (a locked rental).
 * `kept` is the line under the list, how long the history stays.
 */
export function VersionHistory({ header, entries, empty, kept, testId, restore }: { header: ReactNode; entries: HistoryEntry[]; empty: string; kept: string; testId: string; restore?: Restoring }) {
  const trySave = useTrySave();
  const { dialog, ask } = useConfirm();
  const people = usePeople();
  const who = (userId: string) => people.find((p) => p.id === userId)?.name ?? t('history.someone');
  const days: { heading: string; entries: HistoryEntry[] }[] = [];
  for (const e of entries) {
    const heading = versionDay(e.at);
    if (days.at(-1)?.heading === heading) days.at(-1)!.entries.push(e);
    else days.push({ heading, entries: [e] });
  }
  const confirmRestore = (r: Restoring, versionId: string, at: number) => {
    const time = versionTime(at);
    void ask({
      title: t('history.restore'),
      text: r.confirm(time),
      bold: time,
      confirm: t('common.restore'),
      busy: t('history.restoring'),
      primary: true,
      run: async () => {
        if (await trySave(r.run(versionId))) r.done();
      },
    });
  };

  return (
    <PageContainer>
      {dialog}
      {header}
      {!entries.length ? (
        <div className="flex flex-col items-center justify-center py-16 px-6 text-center text-stone-400">
          <ClockIcon className="size-12 mb-3" />
          <span className="text-sm">{empty}</span>
        </div>
      ) : (
        <div className="space-y-4">
          {days.map((day) => (
            <section key={day.heading} className="space-y-1.5" aria-label={day.heading}>
              <h2 className={CAPTION}>{day.heading}</h2>
              <ul className={`${CARD} flex flex-col [&>li+li]:border-t-[0.5px] [&>li+li]:border-separator`}>
                {day.entries.map((e) => (
                  <li key={e.versionId ?? 'current'} data-testid={e.versionId ? testId : `${testId}-current`} className={`${GROUP_ROW} items-start`}>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span className="text-sm tabular-nums dark:text-stone-100">{e.userId ? versionClock(e.at) : t('history.before', { time: versionClock(e.at) })}</span>
                        {e.userId && <span className="text-sm text-stone-500 dark:text-stone-400 truncate">{who(e.userId)}</span>}
                        {!e.versionId && <CurrentChip />}
                      </div>
                      {!e.userId && <div className="text-xs text-stone-400 mt-0.5">{t('history.oldest')}</div>}
                      {e.changes.length > 0 && (
                        <ul className="mt-1 space-y-0.5 text-xs text-stone-600 dark:text-stone-300">
                          {e.changes.map((c, i) => <ChangeLine key={i} change={c} />)}
                        </ul>
                      )}
                    </div>
                    {e.versionId && restore && (
                      <AppButton className="shrink-0" onClick={() => confirmRestore(restore, e.versionId!, e.at)}>
                        {t('common.restore')}
                      </AppButton>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          ))}
          <p className="px-4 text-xs text-stone-400">{kept}</p>
        </div>
      )}
    </PageContainer>
  );
}

/** "Predikan: Kalle → Lisa": what it is, how it read before, struck out, and how after. */
function ChangeLine({ change }: { change: Change }) {
  return (
    <li className="break-words">
      <span className="text-stone-400">{change.label}: </span>
      {change.before && <del className="text-stone-400">{change.before}</del>}
      {change.before && change.after && ' → '}
      {change.after}
    </li>
  );
}

/** "Nuvarande version", green: the owner as it is now, as a song's history marks it. */
function CurrentChip() {
  return <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px]/4 font-medium bg-green-500/15 text-green-700 dark:text-green-400">{t('history.current')}</span>;
}
