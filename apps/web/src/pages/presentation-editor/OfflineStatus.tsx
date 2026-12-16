import type { ReactNode } from 'react';
import type { Presentation } from '@gp/core';
import { t } from '../../i18n.ts';
import { CheckCircleIcon } from '../../ui/icons.tsx';
import { CloudArrowDownIcon, ProgressRing, useKeepOffline } from '../../ui/KeepOffline.tsx';
import { ToggleRow } from '../../ui/Toggle.tsx';
import { PanelGroup } from '../live/PanelGroup.tsx';
import { MenuGroup } from '../live/phone/MenuRows.tsx';

type Kept = Pick<Presentation, 'id' | 'name' | 'eventDate' | 'isTemplate' | 'deletedAt'>;

/** Not kept, being fetched (a ring that fills) or all here: the line's icon and the switch's. */
function StateIcon({ state, share }: { state: 'none' | 'fetching' | 'kept'; share: number }) {
  if (state === 'kept') return <CheckCircleIcon className="size-4 shrink-0 text-sky-500" />;
  if (state === 'fetching') return <ProgressRing share={share} className="size-4 shrink-0" />;
  return <CloudArrowDownIcon className="size-4 shrink-0 text-stone-500 dark:text-stone-400" />;
}

/**
 * Spara offline in a presentation's info sheet (PresentationInfo; Lars, 2026-11-29: not a line of its own at the
 * column's foot): the switch for this presentation, its icon showing whether it is kept, being fetched (a ring that
 * fills) or not, and under its name what keeping does or how far it has come. The coming days are kept under Lagring.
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
  return (
    <div data-testid="offline-status" data-state={keep.state}>
      <PanelGroup sheet>
        {children}
        <ToggleRow cell label={t('offline.switch')} checked={keep.kept} disabled={disabled} icon={<StateIcon state={keep.state} share={keep.share} />} sub={line} onChange={keep.set} />
      </PanelGroup>
    </div>
  );
}
