import { StrictMode } from 'react';
import type { Root } from 'react-dom/client';
import { socketProtocols } from '@gp/sync/client';
import { forgetSession, workerSession, type StoredSession } from '../../auth/session.ts';
import { Db } from '../../db/db.ts';
import { DbProvider } from '../../db/react.tsx';
import { LiveChannel } from '../../live/live.ts';
import { Playback } from '../../live/playback.ts';
import { Player } from '../../live/player.ts';
import { LiveLink } from '../../live/remote.ts';
import { windowSessionId } from '../../live/sessionIds.ts';
import { holdNewFeatures, holdWhilePresenting } from '../../newFeatures.ts';
import { errorMessage, Stopped } from '../../Stopped.tsx';
import { Kiosk } from './Kiosk.tsx';
import { KioskAdd } from './KioskAdd.tsx';

/** A kiosk that could not open its data tries again by itself: no one stands at it to press anything. */
const RETRY_MS = 30_000;

/**
 * The desktop app in kiosk mode (docs/kiosk.md): not added, the code to add it; added, its organisation's data on the
 * device (LIVE-R60), its live session and its screen. A person's session left in the data folder is no kiosk's: it is
 * forgotten, and the kiosk shows the code.
 */
export async function startKiosk(root: Root, stored: StoredSession | null) {
  if (stored && stored.me.role !== 'kiosk') forgetSession();
  if (!stored || stored.me.role !== 'kiosk') return root.render(<KioskAdd />);
  const session = workerSession(stored);
  // Until the live channel says whether it was presenting when the page was loaded again.
  const opened = holdNewFeatures();
  const db = new Db();
  try {
    await db.open(session);
  } catch (e) {
    root.render(<Stopped why={{ kind: 'failed', error: errorMessage(e) }} />);
    setTimeout(() => location.reload(), RETRY_MS);
    return;
  }
  const live = new LiveChannel(session.orgId, 'operator');
  holdWhilePresenting(live);
  opened();
  const player = new Player(db);
  const playback = new Playback(live, player);
  const link = new LiveLink(socketProtocols({ token: session.token, device: session.device }));
  root.render(
    <StrictMode>
      <DbProvider db={db}>
        <Kiosk me={stored.me} live={live} link={link} sessionId={windowSessionId()} playback={playback} player={player} />
      </DbProvider>
    </StrictMode>,
  );
}
