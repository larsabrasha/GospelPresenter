import { useEffect } from 'react';
import { can, resumableSession, resumedSession, type Role } from '@gp/core';
import { t } from '../../i18n.ts';
import type { LiveChannel } from '../../live/live.ts';
import { setOutput } from '../../live/owner.ts';
import type { LiveLink } from '../../live/remote.ts';
import { adoptWindowSession, forgetOwned, lastOwned } from '../../live/sessionIds.ts';
import { useConfirm } from '../../ui/Dialog.tsx';
import { href } from '../../ui/router.ts';

/** Whether this window has looked for a session to resume: once in its life, whatever the effect does. */
let looked = false;

/**
 * Asks once, as the app starts, whether to go on with the session this device left frozen (LIVE-R50; Lars,
 * 2026-12-14): Fortsätt takes up its id, slide and outputs and opens the presentation, so no output asks "Ta över"
 * (LIVE-R23); Nej leaves it frozen, as before. Nothing happens without an answer.
 */
export function ResumeOffer({ role, live, link, sessionId }: { role: Role; live: LiveChannel; link: LiveLink; sessionId: string }) {
  const { dialog, ask } = useConfirm();
  useEffect(() => {
    if (!can(role, 'ManagePresentations')) return;
    // Only the first list after the start: later, a session frozen by another window's short drop (LIVE-R51) is
    // that window's to go on with, and a yes here would give the session two owners.
    return link.onFirstSessions((sessions) => {
      if (looked) return;
      looked = true;
      // A window that presents already has a session of its own to go on with.
      if (live.pointer.presentationId) return;
      const frozen = resumableSession(sessions, lastOwned(), sessionId);
      if (!frozen) return;
      void ask({
        title: t('live.resumeTitle'),
        text: t('live.resumeText', { presentation: frozen.presentationName }),
        bold: frozen.presentationName,
        confirm: t('live.resume'),
        cancel: t('live.resumeNo'),
        primary: true,
      }).then((yes) => {
        if (!yes) return forgetOwned();
        const resumed = resumedSession(frozen, live.pointer.rev);
        // Kept for the reload, which goes on under the old id: its report binds the same outputs again.
        adoptWindowSession(resumed.sessionId);
        for (const id of resumed.outputs) setOutput(id, true);
        live.keepForReload(resumed.pointer);
        location.assign(href({ page: 'presentation', id: frozen.presentationId }));
      });
    });
  }, [role, live, link, sessionId, ask]);
  return dialog;
}
