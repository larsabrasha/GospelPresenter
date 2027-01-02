import { useEffect, useRef, useState } from 'react';
import { can, type Me } from '@gp/core';
import { isHostWindow } from '../hostWindow.ts';
import { t } from '../i18n.ts';
import { endPresentation } from '../live/endPresentation.ts';
import type { LiveChannel } from '../live/live.ts';
import { okToLeave } from '../leaving.ts';
import { AppButton } from '../ui/AppButton.tsx';
import { runCommand, useAppCommand } from '../ui/appKeys.ts';
import { Dialog, DialogButtons } from '../ui/Dialog.tsx';
import { GREY_TINT } from '../ui/glass.ts';
import { DesktopIcon } from '../ui/icons.tsx';
import { FormError } from './AuthCard.tsx';
import { useOrgExport } from './useOrgExport.ts';
import { useServerChange } from './useServerChange.ts';

// The computer used without an account says so, and shows the way to one (issue 153; Lars, 2027-01-02; spec 06
// DESK-R19): the button on the start page, the rows in the picture's menu (TopBar.tsx) and the dialog both open. Only in
// the computer's own window: a client of a server, a browser, a kiosk and an output have none of it.

/** "Bara på den här datorn", calm and grey: it says how it stands, and opens the dialog. 44 px high to a press, drawn smaller. */
export function HereOnlyButton() {
  return (
    <AppButton
      variant="plain"
      title={t('hereOnly.text')}
      className={`relative before:absolute before:inset-x-0 before:-inset-y-2 touch:before:-inset-y-1 shrink-0 inline-flex items-center gap-1.5 h-7 touch:h-9 pl-2.5 pr-3 rounded-full text-[13px] font-medium whitespace-nowrap cursor-pointer text-stone-700 dark:text-stone-200 ${GREY_TINT}`}
      onClick={() => runCommand('account')}
    >
      <DesktopIcon className="size-4 shrink-0 text-stone-500 dark:text-stone-400" />
      {t('hereOnly.label')}
    </AppButton>
  );
}

/** The dialog, wherever it is asked for; mounted once, in the signed-in app. */
export function UseAccountHost({ me, live }: { me: Me; live: LiveChannel }) {
  const [open, setOpen] = useState(false);
  useAppCommand('account', () => isHostWindow() && setOpen(true));
  return open && <UseAccountDialog me={me} live={live} onClose={() => setOpen(false)} />;
}

const TEXT = 'text-sm text-stone-600 dark:text-stone-300';
const HEADING = 'text-sm font-semibold';

/**
 * What an account gives, and what becomes of what is on the computer: it stays, and is not moved, so an admin may save
 * a copy to import there. Logga in goes to our cloud's sign-in, once it answers; nothing has happened until then.
 */
function UseAccountDialog({ me, live, onClose }: { me: Me; live: LiveChannel; onClose: () => void }) {
  const desktop = window.gpDesktop!;
  const copy = useOrgExport(me.orgName);
  const { dialog, change } = useServerChange();
  const [devices, setDevices] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => void desktop.lan?.().then(setDevices), [desktop]);
  // A button that cannot be pressed loses the focus: back once it can, so ↵ tries again and Escape closes.
  const signInButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!busy) signInButton.current?.focus();
  }, [busy]);

  const signIn = async () => {
    setBusy(true);
    setError(null);
    try {
      // Saved, or asked about, once: nothing more is typed while the dialog stands. On 'ok' the window is already on
      // its way to the server; null for one who stays.
      const r = (await okToLeave()) ? await change((end) => desktop.connectServer!(desktop.cloud!, end), t('desktop.endAndSignIn'), () => endPresentation(live)) : null;
      if (r && r !== 'ok') setError(t('auth.offline'));
    } catch {
      setError(t('auth.offline'));
    }
    setBusy(false);
  };

  return (
    // Not closed on the way to the server, by Avbryt, Escape or a press beside it: the window would still go there once
    // it answers, from under whatever the person went back to (as DesktopStart's Avbryt).
    <Dialog title={t('useAccount.title')} onClose={() => !busy && onClose()}>
      <p className={TEXT}>{t('useAccount.text')}</p>
      <div className="space-y-2">
        <h3 className={HEADING}>{t('useAccount.hereTitle')}</h3>
        <p className={TEXT}>{t('useAccount.hereText')}</p>
        <p className={TEXT}>{t('useAccount.hereBack')}</p>
        {devices && <p className={TEXT}>{t('useAccount.devices')}</p>}
      </div>
      {/* As the import there, which only an admin may do. */}
      {can(me.role, 'ManageOrganizationSettings') && (
        <div className="p-4 rounded-xl bg-raised space-y-2">
          <h3 className={HEADING}>{t('useAccount.bringTitle')}</h3>
          <p className={TEXT}>{t('useAccount.bringText')}</p>
          {copy.text && (
            <p role="status" className={`text-sm break-words ${copy.at === 'failed' ? 'text-red-600 dark:text-red-400' : ''}`}>
              {copy.text}
            </p>
          )}
          <AppButton variant="secondary" loading={copy.at === 'running'} disabled={busy} onClick={() => void copy.run()}>
            {t('useAccount.copy')}
          </AppButton>
        </div>
      )}
      <FormError text={error} />
      <DialogButtons>
        <AppButton variant="cancel" disabled={busy} onClick={onClose}>
          {t('common.cancel')}
        </AppButton>
        {/* Not while the copy is made: leaving the page would end it. */}
        <AppButton ref={signInButton} data-locked={busy || undefined} loading={busy} disabled={copy.at === 'running'} onClick={() => void signIn()} data-default>
          {t('desktop.signInCloud')}
        </AppButton>
      </DialogButtons>
      {dialog}
    </Dialog>
  );
}
