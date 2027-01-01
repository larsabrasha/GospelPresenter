import { useState, type ReactNode } from 'react';
import type { LiveSessionInfo } from '@gp/core';
import { t } from '../../i18n.ts';
import { useKioskHandOver } from '../../live/kioskHandOver.ts';
import type { LiveControl, LiveLink } from '../../live/remote.ts';
import { AppButton } from '../../ui/AppButton.tsx';
import { CodeBoxes } from '../../ui/CodeBoxes.tsx';
import { Dialog, DialogButtons } from '../../ui/Dialog.tsx';
import { SMALL_ACTION } from '../../ui/Group.tsx';
import { DesktopIcon } from '../../ui/icons.tsx';

/**
 * The organisation's kiosks among Utgångar in Visning (spec 04 LIVE-R62; Lars, 2026-12-15): a free one offers Visa på
 * kiosken, which asks for the six digits it shows and hands this window's presentation over to it; a presenting one
 * says what it shows, an offline one says so. Rows of the outputs' list; `otherwise` with no kiosk.
 */
export function KioskOutputRows({ link, live, sheet, otherwise }: { link: LiveLink; live: LiveControl; sheet?: boolean; otherwise?: ReactNode }) {
  const { kiosks, waiting, failed, handOver, clearFailed } = useKioskHandOver(link, live);
  const [asking, setAsking] = useState<LiveSessionInfo | null>(null);
  const close = () => {
    setAsking(null);
    clearFailed();
  };
  return (
    <>
      {!kiosks.length && otherwise}
      {kiosks.map((k) => {
        const free = k.ownerOnline && k.presentationId === null;
        // Not a ToggleRow: there is no switch, and a button inside its label would be named by the label.
        return (
          <li key={k.id} className={`flex items-center justify-between gap-2 py-1.5 ${sheet ? 'px-4 min-h-12' : 'px-3 min-h-11'}`}>
            <span className={`flex items-center min-w-0 ${sheet ? 'gap-3.5' : 'gap-2'}`}>
              <DesktopIcon off={!k.ownerOnline} className={`${sheet ? 'size-5' : 'size-4'} shrink-0 ${k.ownerOnline ? 'text-stone-500 dark:text-stone-400' : 'text-stone-300 dark:text-stone-500'}`} />
              <span className="min-w-0">
                <span className={`block truncate ${sheet ? 'text-[17px] text-stone-900 dark:text-stone-100' : 'text-sm text-stone-700 dark:text-stone-200'}`}>{k.deviceName}</span>
                {!free && <span className={`block truncate ${sheet ? 'text-[13px]' : 'text-[11px]'} text-stone-400 dark:text-stone-500`}>{k.ownerOnline ? t('kiosk.handOver.showing', { name: k.presentationName }) : t('screens.offline')}</span>}
              </span>
            </span>
            {free && (
              <AppButton variant="plain" onClick={() => setAsking(k)} className={SMALL_ACTION}>
                {t('kiosk.handOver.show')}
              </AppButton>
            )}
          </li>
        );
      })}
      {asking && <DigitsDialog kiosk={asking} working={waiting === asking.id} failed={failed} onSubmit={(digits) => handOver(asking, digits)} onClose={close} />}
    </>
  );
}

/** Asks for the six digits the kiosk shows under its QR code (LIVE-R61), and says when they did not open it. */
function DigitsDialog({ kiosk, working, failed, onSubmit, onClose }: { kiosk: LiveSessionInfo; working: boolean; failed: boolean; onSubmit: (digits: string) => void; onClose: () => void }) {
  const [digits, setDigits] = useState('');
  const ready = /^\d{6}$/.test(digits);
  return (
    <Dialog title={t('kiosk.handOver.title', { name: kiosk.deviceName })} onClose={onClose} maxWidthClass="max-w-sm">
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (ready && !working) onSubmit(digits);
        }}
      >
        <p className="text-sm text-stone-500 dark:text-stone-400 leading-relaxed">{t('kiosk.handOver.text')}</p>
        {/* In pairs, as the kiosk shows them (Lars, 2026-12-16); the sixth digit sends them. */}
        <CodeBoxes label={t('kiosk.admin.code')} wrong={failed ? 1 : 0} onDigits={setDigits} onComplete={(d) => !working && onSubmit(d)} />
        {failed && (
          <p className="text-sm text-red-500" role="alert">
            {t('kiosk.handOver.wrong')}
          </p>
        )}
        <DialogButtons>
          <AppButton variant="cancel" onClick={onClose}>
            {t('common.cancel')}
          </AppButton>
          <AppButton type="submit" disabled={!ready} loading={working}>
            {t('kiosk.handOver.show')}
          </AppButton>
        </DialogButtons>
      </form>
    </Dialog>
  );
}
