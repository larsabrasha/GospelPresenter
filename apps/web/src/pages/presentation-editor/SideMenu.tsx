import type { Presentation } from '@gp/core';
import type { ReactNode } from 'react';
import { SyncLine } from '../../TopBar.tsx';
import { MediaReadiness } from '../../ui/MediaReadiness.tsx';
import { useKeepOffline } from '../../ui/KeepOffline.tsx';

/**
 * The left column on a computer, before and while presenting: the running order (`children`, whose rows' … hold
 * Markera: Lars, 2026-11-02), and at its foot a line only when something is wrong: a sync that waits or fails, or this
 * device lacking a file it needs. The event, the description and Spara offline are in the info sheet from the bar's
 * name (PresentationInfo; Lars, 2026-11-29), and the column is always out.
 */
export function SideMenu({
  presentation,
  media = false,
  children,
}: {
  presentation: Presentation;
  /** Whether to say if this device has the files: while it presents the presentation (and while it keeps it offline). */
  media?: boolean;
  children: ReactNode;
}) {
  const keep = useKeepOffline(presentation);
  return (
    <aside className="flex w-[300px] shrink-0 h-full pt-3 flex-col overflow-hidden bg-sidebar border-r-[0.5px] border-separator">
      {children}
      {/* The sync, and whether this device has the files while it presents or keeps the presentation: a line only when
          something is wrong. */}
      <div className="shrink-0 px-2 pt-1 pb-safe-1 empty:hidden">
        <SyncLine />
        {(media || keep.kept) && <MediaReadiness presentationId={presentation.id} audio />}
      </div>
    </aside>
  );
}
