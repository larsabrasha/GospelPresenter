import type { LivePointer, Overlay, CustomPage, Slide, Theme } from '@gp/core';
import { useRef } from 'react';
import { t } from '../../i18n.ts';
import type { LiveControl } from '../../live/remote.ts';
import type { Presenting } from '../presentation-editor/PresentationEditor.tsx';
import { LivePicture } from './LivePicture.tsx';
import { useLiveMotion } from './liveMotion.ts';
import { NoOutputLine } from './NoOutputLine.tsx';
import { OutputsPanel } from './OutputsPanel.tsx';
import { OverlaysPanel } from './OverlaysPanel.tsx';

/**
 * The live column on a computer or an iPad lying down (docs/layout-2-0.md): what is used during a service and no
 * more. The picture shown with Släck, as on a phone (LivePicture), the overlays and the outputs folded to their
 * state. Fjärrstyrning and Anslut tillfällig utgång are in the info sheet from the bar's name (PresentationInfo; Lars,
 * 2026-11-29), Avsluta in the bar.
 */
export function LivePanel({
  presenting,
  live,
  pointer,
  current,
  overlay,
  theme,
  overlays,
}: {
  presenting: Presenting;
  live: LiveControl;
  pointer: LivePointer;
  current: Slide | null;
  overlay: CustomPage | null;
  theme: Theme;
  overlays: Overlay[];
}) {
  const { owner, link } = presenting;
  // The column, which slides in from the right before the picture fades in after a start (liveMotion.ts).
  const column = useRef<HTMLElement>(null);
  useLiveMotion(column, { side: true });
  // As wide at the right as at the left whatever the scrollbar, as the left column (app.css `--beside-scrollbar`).
  return (
    <aside ref={column} className="flex w-[340px] shrink-0 overflow-y-auto flex-col gap-5 pl-5 pr-(--beside-scrollbar) pb-safe-4 pt-5 bg-surface border-l-[0.5px] border-separator" data-testid="live-panel">
      {/* A little more room under it while this window presents, for its line (NoOutputLine), there or not. */}
      <div className={`relative ${owner ? 'mb-4' : ''}`}>
        <LivePicture slide={current} theme={theme} overlay={overlay} black={pointer.black} onClear={() => live.set({ black: true })} players={presenting} itemId={pointer.itemId} />
        {owner && <NoOutputLine link={link} owner={owner} className="mt-0.5 text-center" />}
      </div>
      {/* Utgångar first: whether anything shows is what matters most while presenting (Lars, 2026-11-02). */}
      {/* A kiosk's controller ends it from the bar (LIVE-R56): no line that only the computer can. */}
      {owner ? <OutputsPanel link={link} live={live} sessionId={owner.sessionId} /> : !presenting.kioskEnd && <p className="text-xs text-stone-500 dark:text-stone-400 text-center">{t('remote.onlyOwnerStops')}</p>}
      {!!overlays.length && <OverlaysPanel overlays={overlays} pointer={pointer} live={live} />}
    </aside>
  );
}
