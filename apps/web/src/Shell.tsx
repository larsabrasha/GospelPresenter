import { useEffect, useState, type ReactNode } from 'react';
import { api } from './auth/api.ts';
import { forgetSession, saveDeviceToken, SIGN_IN_RETURN } from './auth/session.ts';
import { REPAIR_KEY } from './Boot.tsx';
import { useDataReading, useDbStatus } from './db/react.tsx';
import { getSong } from './db/views.ts';
import { t } from './i18n.ts';
import { leaveNow, leaveWhenSaved, okToLeave, saveNow } from './leaving.ts';
import { AppButton } from './ui/AppButton.tsx';
import { lostTexts, type LostText } from './ui/lostTexts.ts';
import { navigate } from './ui/router.ts';
import { syncNotice } from './ui/syncState.ts';
import { WarningIcon } from './ui/icons.tsx';
import { isHostWindow } from './hostWindow.ts';
import { useToast } from './ui/Toast.tsx';
import { reportClientError } from './clientErrors.ts';

// What the signed-in app's frame shares (Layout/MainLayout.razor): signing out, the warnings under the bar, and the
// bar for an error nothing caught. The bar is TopBar.tsx; Inställningar's frame pages/settings/SettingsLayout.tsx.

/** Back to the sign-in screen. The local database stays (D3, DESK-A7); `ended`, when it was the server that ended the session. */
function toSignIn(ended = false) {
  forgetSession({ keepReports: ended });
  location.reload();
}

/**
 * Signs out and in again, then back to this page: for a sign-in from the last ten minutes, as a key needs, or a
 * session the server has ended (OAuthAllow, the kiosk's page).
 */
export function signInAgain() {
  void signOut(location.pathname + location.search);
}

/**
 * Signs out: the server revokes the session (if it can be reached; offline,
 * the session is only forgotten here), and this device forgets it. `backTo`, the page to open once signed in again.
 * It saves first, while the server still takes this session's changes. With something not saved a browser asks, and
 * one who stays is signed in as before; the desktop app signs out all the same (its question is issue 160).
 */
export async function signOut(backTo?: string) {
  if (window.gpDesktop) await saveNow();
  else if (!(await okToLeave())) return;
  if (backTo) sessionStorage.setItem(SIGN_IN_RETURN, backTo);
  await api('POST', '/api/auth/signout', undefined, { timeoutMs: 3000 }).catch(() => undefined);
  leaveNow(toSignIn);
}

const pairAgain = () =>
  leaveWhenSaved(() => {
    saveDeviceToken(null);
    sessionStorage.setItem(REPAIR_KEY, '1');
    location.reload();
  });

/** The refused texts (`lostTexts`) the person has closed the line of; the worker's list only grows. */
const closedTexts = new Set<number>();

/** A text that was not saved, with the way to the song's history; to the trash where the song is there, as its history opens first when it is back. */
function LostTextLine({ lost, close }: { lost: LostText; close: () => void }) {
  const song = useDataReading((d) => getSong(d, lost.songId), [lost.songId], ['songs']);
  const trashed = lost.kept && !!song && song.deletedAt !== null;
  const show = () => {
    close();
    navigate(trashed ? { page: 'trash', kind: 'Song' } : { page: 'songHistory', id: lost.songId });
  };
  // The two buttons together, beside the text or under it.
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
      <span role="alert">{trashed ? `${lost.text} ${t('lost.songTrashed')}` : lost.text}</span>
      <span className="flex gap-1">
        {lost.kept && (
          <AppButton variant="secondary" onClick={show}>
            {t(trashed ? 'lost.showTrash' : 'lost.showHistory')}
          </AppButton>
        )}
        <AppButton variant="cancel" onClick={close}>
          {t('common.close')}
        </AppButton>
      </span>
    </div>
  );
}

/**
 * What needs the user's attention (sign in again, pair again, data only in
 * memory, a text that was not saved as its part was gone), in a strip under the bar until it is dealt with. In the page's
 * flow, so it never covers a button.
 */
export function SyncWarnings() {
  const s = useDbStatus();
  const [, setClosed] = useState(0);
  // What the sync needs of the person, as the core says it (`syncStatusView`); the words and buttons are the web's.
  const notice = syncNotice(s ?? null);
  const warnings: ReactNode[] = [];
  if (s && s.storage !== 'opfs' && !isHostWindow()) warnings.push(t('status.memory', { reason: s.storage }));
  if (notice?.code === 'updateRequired') warnings.push(t('status.updateRequired'));
  if (notice?.code === 'notPaired')
    warnings.push(
      <>
        {t('status.notPaired')}
        <AppButton variant="secondary" className="ml-3 py-1.5!" onClick={() => void pairAgain()}>
          {t('status.pairAgain')}
        </AppButton>
      </>,
    );
  if (notice?.code === 'authRequired')
    warnings.push(
      <>
        {t('status.authRequired')}
        <AppButton variant="secondary" className="ml-3 py-1.5!" onClick={() => void leaveWhenSaved(() => toSignIn(true))}>
          {t('status.signInAgain')}
        </AppButton>
      </>,
    );
  for (const lost of lostTexts(s?.rejected.filter((r) => !closedTexts.has(r.id)) ?? [])) {
    const close = () => {
      for (const id of lost.ids) closedTexts.add(id);
      setClosed(closedTexts.size);
    };
    warnings.push(<LostTextLine lost={lost} close={close} />);
  }
  if (!warnings.length) return null;
  return (
    <div
      data-testid="sync-warnings"
      className="shrink-0 px-4 py-2 space-y-1 bg-amber-50 dark:bg-amber-950/40 border-b-[0.5px] border-amber-200 dark:border-amber-900 text-sm text-stone-800 dark:text-stone-100"
    >
      {warnings.map((w, i) => (
        <div key={i} className="flex items-center gap-2">
          <WarningIcon className="size-5 shrink-0 text-amber-500" />
          <div className="min-w-0 break-words">{w}</div>
        </div>
      ))}
    </div>
  );
}

/** How many refused changes this page has told of; the worker's list only grows. */
let rejectionsToasted = 0;

/**
 * A change the server refused, told in a toast. Mounted once at the root, on every page: in the bar it missed a
 * refusal that came while a page without the bar showed, such as a refused new presentation's "not found". Not a text
 * whose part was gone: that stays in the strip until it is closed (`SyncWarnings`).
 */
export function RejectedChanges() {
  const toast = useToast();
  const list = useDbStatus()?.rejected.filter((r) => !r.of);
  const rejected = list?.length ?? 0;
  // A change refused because another device changed the same thing later (SYNC-R23) says so: it is not a fault.
  const newer = !!list?.slice(rejectionsToasted).some((r) => r.error === 'newer-change');
  useEffect(() => {
    if (rejected <= rejectionsToasted) return;
    rejectionsToasted = rejected;
    toast(newer ? t('status.newerChange') : t('status.rejected'), 'warning');
  }, [rejected, newer, toast]);
  return null;
}

/**
 * An error nothing caught: the current app's yellow bar at the bottom with Ladda
 * om (MainLayout.razor's blazor-error-ui). What went wrong is in the console and the server's log (clientErrors.ts).
 */
export function UnexpectedError() {
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    // An ErrorEvent without an error is the browser's own notice, such as ResizeObserver's loop limit.
    const on = (e: Event) => {
      if (e instanceof ErrorEvent && !e.error) return;
      setFailed(true);
      reportClientError(e instanceof ErrorEvent ? e.error : e instanceof PromiseRejectionEvent ? e.reason : e);
    };
    addEventListener('unhandledrejection', on);
    addEventListener('error', on);
    return () => {
      removeEventListener('unhandledrejection', on);
      removeEventListener('error', on);
    };
  }, []);
  if (!failed) return null;
  return (
    <div role="alert" className="fixed left-0 bottom-0 w-full z-[1000] p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] bg-yellow-50 dark:bg-yellow-950 text-stone-900 dark:text-stone-100">
      {t('layout.unexpectedError')}
      {/* A real reload: a link to "." was the page's own address, which the router took as a move to where it was. */}
      <AppButton variant="plain" className="bg-green-500 text-white mx-3 px-3 py-2 rounded-xl cursor-pointer" onClick={() => void leaveWhenSaved(() => location.reload())}>
        {t('layout.reload')}
      </AppButton>
    </div>
  );
}
