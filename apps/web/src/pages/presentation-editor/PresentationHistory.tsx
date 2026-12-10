import { BUILT_IN_THEMES, HISTORY_DAYS, HISTORY_VERSION_LIMIT } from '@gp/core';
import { ownThemes } from '../../db/queries.ts';
import { useDataReading, useDb } from '../../db/react.tsx';
import type { ReadDb } from '../../db/share.ts';
import { PRESENTATION_PAGE_READS, presentationPage } from '../../db/views.ts';
import { t } from '../../i18n.ts';
import { useLiveSessions, type LiveLink } from '../../live/remote.ts';
import { DetailHeader, PageContainer } from '../../ui/PageContainer.tsx';
import { loadingText } from '../../ui/playful.ts';
import { href, navigate } from '../../ui/router.ts';
import { VersionHistory } from '../VersionHistory.tsx';
import type { Version } from '../versionHistory.ts';
import { arrangementName, currentSnapshot, historyEntries, type Names } from './presentationHistory.ts';

// Historik of a presentation (docs/planning.md, "History"; Lars, 2026-12-10), from its info sheet; the list is
// VersionHistory's. While it is shown anywhere, Återställ's question says the running order changes on every screen.

const READS = [...PRESENTATION_PAGE_READS, 'presentation_versions'];
const presentationHistory = (db: ReadDb, id: string) => db.view<Version[]>('presentationHistoryView', { id });

export function PresentationHistory({ id, link }: { id: string; link: LiveLink }) {
  const db = useDb();
  const page = useDataReading((d) => presentationPage(d, id), [id], READS);
  const versions = useDataReading((d) => presentationHistory(d, id), [id], READS);
  const own = useDataReading(ownThemes, [], READS);
  const { sessions } = useLiveSessions(link);
  const header = <DetailHeader backHref={href({ page: 'presentation', id })} title={t('history.title')} />;
  if (page === undefined || !versions || !own) return <PageContainer>{header}<p className="loading-line px-4 py-3 text-stone-400">{loadingText()}</p></PageContainer>;
  const p = page.presentation;
  if (!p || p.deletedAt !== null || p.isTemplate) return <PageContainer><DetailHeader backHref={href({ page: 'presentations' })} title={t('presentation.notFound')} /></PageContainer>;

  const themes = [...BUILT_IN_THEMES, ...own];
  const names: Names = {
    theme: (themeId) => (themeId ? (themes.find((x) => x.id === themeId)?.name ?? '') : t('presentation.themeDefault')),
    arrangement: (arrangementId) => arrangementName(arrangementId, page.arrangements),
    overlay: (overlayId) => page.overlays.find((o) => o.id === overlayId)?.title ?? '',
  };
  const live = sessions.some((s) => s.presentationId === id);
  return (
    <VersionHistory
      header={header}
      entries={historyEntries(currentSnapshot(p, page.items), versions, names)}
      empty={t('presentationHistory.empty')}
      kept={t('presentationHistory.kept', { days: HISTORY_DAYS, n: HISTORY_VERSION_LIMIT })}
      testId="presentation-version"
      restore={{
        confirm: (time) => t(live ? 'presentationHistory.restoreLive' : 'presentationHistory.restoreConfirm', { time }),
        run: (versionId) => db.mutate('restorePresentationVersion', { presentationId: id, versionId, at: Date.now() }),
        done: () => navigate({ page: 'presentation', id }),
      }}
    />
  );
}
