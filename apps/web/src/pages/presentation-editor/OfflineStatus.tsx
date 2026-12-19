import type { ReactNode } from 'react';
import type { Presentation } from '@gp/core';
import { t } from '../../i18n.ts';
import { CloudArrowDownIcon, CloudCheckIcon, ProgressRing, useKeepOffline } from '../../ui/KeepOffline.tsx';
import { ToggleRow } from '../../ui/Toggle.tsx';
import { PanelGroup } from '../live/PanelGroup.tsx';
import { MenuGroup } from '../live/phone/MenuRows.tsx';

type Kept = Pick<Presentation, 'id' | 'name' | 'eventDate' | 'isTemplate' | 'deletedAt'>;

/**
 * Spara offline in a presentation's info sheet (PresentationInfo; Lars, 2026-11-29: not a line of its own at the
 * column's foot): the switch for this presentation, and under its name what keeping does, how far it has come or that
 * all is here. Its icon says the same in grey, as Apple's iCloud does (Lars, 2026-12-19): a cloud with an arrow down
 * (not here), a ring that fills while the files come, a cloud with a tick (all here); never coloured, as the switch and
 * the line already say it. The coming days are kept under Lagring.
 * Under the presentation's own settings, `children` (Lars, 2026-12-16); only those where keeping does not apply
 * (`offline` false: a template, the host's own window).
 */
export function OfflineGroup({ presentation, offline, children }: { presentation: Kept; offline: boolean; children?: ReactNode }) {
  const keep = useKeepOffline(presentation);
  // The presentation's own settings (`children`) above the switch, in one group; alone where keeping does not apply.
  if (keep.hidden || !offline) return <MenuGroup>{children}</MenuGroup>;
  const disabled = keep.unavailable || !keep.ready || (keep.bySetting && keep.state !== 'none');
  const line = keep.unavailable
    ? t('offline.unavailable')
    : keep.bySetting && keep.state !== 'none'
      ? t('offline.byComing')
      : keep.state === 'fetching'
        ? t('offline.fetchingShort', { percent: Math.floor(keep.share * 100) })
        : keep.state === 'kept'
          ? t('offline.keptAll')
          : t('offline.dialogText');
  const grey = 'size-4 shrink-0 text-stone-500 dark:text-stone-400';
  const icon =
    keep.state === 'fetching' ? <ProgressRing share={keep.share} className="size-4 shrink-0" /> : keep.state === 'kept' ? <CloudCheckIcon className={grey} /> : <CloudArrowDownIcon className={grey} />;
  return (
    <div data-testid="offline-status" data-state={keep.state}>
      <PanelGroup sheet>
        {children}
        <ToggleRow cell label={t('offline.switch')} checked={keep.kept} disabled={disabled} icon={icon} sub={line} onChange={keep.set} />
      </PanelGroup>
    </div>
  );
}
