import { HISTORY_DAYS, HISTORY_VERSION_LIMIT } from '@gp/core';
import { useDataReading, useDb } from '../../db/react.tsx';
import type { ReadDb } from '../../db/share.ts';
import { t } from '../../i18n.ts';
import { DetailHeader, PageContainer } from '../../ui/PageContainer.tsx';
import { loadingText } from '../../ui/playful.ts';
import { href, navigate } from '../../ui/router.ts';
import { VersionHistory } from '../VersionHistory.tsx';
import type { Version } from '../versionHistory.ts';
import { CALENDAR_READS, calendars, eventPage } from './data.ts';
import { currentSnapshot, historyEntries } from './eventHistory.ts';
import { useLockedRental, useRentals } from './Rentals.tsx';

// Historik of an event (docs/planning.md, "History"; Lars, 2026-12-10), in the page's column, as the event's page;
// the list is VersionHistory's.

const READS = [...CALENDAR_READS, 'event_versions'];
const eventHistory = (db: ReadDb, id: string) => db.view<Version[]>('eventHistoryView', { id });

export function EventHistory({ id }: { id: string }) {
  const db = useDb();
  const page = useDataReading((d) => eventPage(d, id), [id], READS);
  const versions = useDataReading((d) => eventHistory(d, id), [id], READS);
  const list = useDataReading(calendars, [], READS);
  const { on: rentals } = useRentals();
  const locked = useLockedRental({ renter: page?.renter ?? null });
  const header = <DetailHeader backHref={href({ page: 'event', id })} title={t('history.title')} />;
  if (page === undefined || !versions || !list) return <PageContainer>{header}<p className="loading-line px-4 py-3 text-stone-400">{loadingText()}</p></PageContainer>;
  if (page === null || page.deletedAt !== null || page.isTemplate) return <PageContainer><DetailHeader backHref={href({ page: 'presentations' })} title={t('event.notFound')} /></PageContainer>;

  const calendarName = (c: string | null) => list.find((x) => x.id === c)?.name ?? '';
  return (
    <VersionHistory
      header={header}
      entries={historyEntries(currentSnapshot(page), versions, calendarName, rentals)}
      empty={t('eventHistory.empty')}
      kept={t('eventHistory.kept', { days: HISTORY_DAYS, n: HISTORY_VERSION_LIMIT })}
      testId="event-version"
      restore={
        locked
          ? undefined
          : {
              confirm: (time) => t('eventHistory.restoreConfirm', { time }),
              run: (versionId) => db.mutate('restoreEventVersion', { eventId: id, versionId, at: Date.now() }),
              done: () => navigate({ page: 'event', id }),
            }
      }
    />
  );
}
