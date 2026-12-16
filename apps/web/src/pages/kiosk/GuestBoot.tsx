import { StrictMode, useEffect } from 'react';
import type { Root } from 'react-dom/client';
import { socketProtocols } from '@gp/sync/client';
import { forgetGuestToken, guestToken, saveGuestToken } from '../../auth/guest.ts';
import { Db } from '../../db/db.ts';
import { DbProvider, useDbStatus } from '../../db/react.tsx';
import { t } from '../../i18n.ts';
import { LiveLink, useLiveSessions } from '../../live/remote.ts';
import { errorMessage, Stopped } from '../../Stopped.tsx';
import { ToastProvider } from '../../ui/Toast.tsx';
import { RemoteLive } from '../live/RemoteLive.tsx';
import { GuestKiosk } from './GuestKiosk.tsx';

// A phone with no account at a kiosk (spec 04 §13; docs/kiosk.md "The guest's page is the controller's"): the kiosk's
// guest page, and once in, the controller's page as a member's, from its own database in memory, which pulls only the
// presentation's rows (PERM-R12). The role `guest` hides the editing as for any role without the permission.

/** How long the phone waits, its kiosk's session out of sight, before taking its key for ended (AUTH-R23). */
const GONE_MS = 2000;
/** Set as the phone goes back to the guest page having lost its key. */
const LEFT_KEY = 'gp.guestLeft';

/** The guest's controller: its kiosk's session, the one its socket sees; once that is gone, the page again. */
function GuestApp({ kioskId, link, back }: { kioskId: string; link: LiveLink; back: string }) {
  const { sessions, connected } = useLiveSessions(link);
  const status = useDbStatus();
  const mine = sessions.find((s) => s.kiosk === kioskId);
  const gone = (connected && !mine) || status?.authError === 'unauthenticated';
  useEffect(() => {
    if (!gone) return;
    // Back to the kiosk's guest page, the key forgotten: the kiosk went free, another guest came in, or it was turned off.
    const timer = setTimeout(() => {
      forgetGuestToken();
      sessionStorage.setItem(LEFT_KEY, '1'); // back without asking the kiosk for digits (GuestKiosk's `ask`)
      location.assign(back);
    }, GONE_MS);
    return () => clearTimeout(timer);
  }, [gone, back]);
  if (!mine?.presentationId) {
    return (
      <p className="text-[17px] text-center text-stone-600 dark:text-stone-300 pt-24 px-6 text-balance" data-testid="guest-waiting">
        {t('kiosk.page.opening', { name: mine?.deviceName ?? '' })}
      </p>
    );
  }
  return <RemoteLive id={mine.presentationId} role="guest" link={link} ownSessionId="" wanted={mine.id} />;
}

/** The guest's database in memory, its sockets and its controller, on its token. */
async function openGuest(root: Root, kioskId: string, token: string, back: string) {
  const db = new Db();
  try {
    // Its own user id, so its channel between tabs meets no member's (`shareChannelName`).
    await db.open({ userId: `guest:${kioskId}`, orgId: `guest:${kioskId}`, role: 'guest', token, device: null, storage: 'memory' });
  } catch (e) {
    return root.render(<Stopped why={{ kind: 'failed', error: errorMessage(e) }} />);
  }
  const link = new LiveLink(socketProtocols({ token }));
  root.render(
    <StrictMode>
      <ToastProvider>
        <DbProvider db={db}>
          <GuestApp kioskId={kioskId} link={link} back={back} />
        </DbProvider>
      </ToastProvider>
    </StrictMode>,
  );
}

/**
 * A kiosk's link opened signed out: with a key kept for this kiosk, its controller at once; else the guest page, and
 * `signIn` for a member.
 */
export function startGuest(root: Root, kioskId: string, code: string | null, signIn: () => void) {
  const back = location.pathname + location.search; // the controller's Avsluta leaves for another page
  const left = sessionStorage.getItem(LEFT_KEY) !== null;
  sessionStorage.removeItem(LEFT_KEY);
  const kept = guestToken(kioskId);
  if (kept) return void openGuest(root, kioskId, kept, back);
  const enter = (token: string) => {
    saveGuestToken(kioskId, token);
    void openGuest(root, kioskId, token, back);
  };
  root.render(
    <StrictMode>
      <GuestKiosk id={kioskId} code={code} ask={!left} onEnter={(e) => enter(e.token)} onSignIn={signIn} />
    </StrictMode>,
  );
}
