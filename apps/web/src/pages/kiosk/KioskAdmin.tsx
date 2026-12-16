import { useCallback, useEffect, useState } from 'react';
import { KIOSK_LIMITS, type KioskRow, type LiveSessionInfo } from '@gp/core';
import { api } from '../../auth/api.ts';
import { errorText } from '../../auth/errors.ts';
import { t } from '../../i18n.ts';
import { AppButton } from '../../ui/AppButton.tsx';
import { DialogButtons } from '../../ui/Dialog.tsx';
import { FloatingInput } from '../../ui/Floating.tsx';

// The organisation's kiosks under Fasta utgångar (spec 01 AUTH-R20, AUTH-R22; docs/kiosk.md): the list, and adding
// one from its QR code. A kiosk's page is a device's (outputs/DeviceDialog.tsx). Starta om waits (Lars, 2026-12-15:
// later, if at all); the server's route and the kiosk's side of it are there. Admins only (ManageRemoteDisplays).

/**
 * The organisation's kiosks, loaded again after a change (`reload`) and when a kiosk's session comes or goes: one
 * just claimed is listed only once it has collected its token, which its first session follows. Undefined until the
 * first answer.
 */
export function useKiosks(sessions: LiveSessionInfo[]): { kiosks: KioskRow[] | undefined; reload: () => void } {
  const [kiosks, setKiosks] = useState<KioskRow[] | undefined>(undefined);
  const reload = useCallback(() => {
    void api<KioskRow[]>('GET', '/api/kiosks').then(
      (r) => !r.error && setKiosks(r.body),
      () => undefined, // offline: what was listed stays
    );
  }, []);
  const online = sessions
    .filter((s) => s.kiosk && s.ownerOnline)
    .map((s) => s.kiosk)
    .join();
  useEffect(reload, [reload, online]);
  return { kiosks, reload };
}

/** The kiosk's sessions online: one while it runs, and after a restart a new one under a new id (LIVE-R53). */
export const kioskSessions = (sessions: LiveSessionInfo[], id: string) => sessions.filter((s) => s.kiosk === id && s.ownerOnline);

/** Adds a kiosk by its QR code (`qr`, AUTH-R20) and a name; its six digits go under Lägg till enhet (outputs/AddDevice.tsx). */
export function KioskAddForm({ qr, onAdded, onCancel }: { qr: string; onAdded: (k: KioskRow) => void; onCancel: () => void }) {
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [working, setWorking] = useState(false);
  const ready = name.trim() !== '';
  const submit = async () => {
    if (!ready || working) return;
    setWorking(true);
    const r = await api<{ kiosk: KioskRow }>('POST', '/api/kiosks/claim', { qr, name: name.trim() }).catch(() => null);
    setWorking(false);
    if (!r) return setError(t('auth.offline'));
    if (r.error) return setError(errorText(r));
    onAdded(r.body.kiosk);
  };
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <p className="text-sm text-stone-500 dark:text-stone-400 leading-relaxed">{t('kiosk.admin.addFromQr')}</p>
      <FloatingInput label={t('kiosk.admin.name')} autoFocus maxChars={KIOSK_LIMITS.name} value={name} onChange={(e) => setName(e.target.value)} />
      {error && (
        <p className="text-sm text-red-500" role="alert">
          {error}
        </p>
      )}
      <DialogButtons>
        <AppButton variant="cancel" onClick={onCancel}>
          {t('common.cancel')}
        </AppButton>
        <AppButton type="submit" disabled={!ready} loading={working}>
          {t('kiosk.admin.add')}
        </AppButton>
      </DialogButtons>
    </form>
  );
}
