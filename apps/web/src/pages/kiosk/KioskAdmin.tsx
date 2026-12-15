import { useCallback, useEffect, useState } from 'react';
import { KIOSK_LIMITS, type KioskRow, type LiveSessionInfo } from '@gp/core';
import { api } from '../../auth/api.ts';
import { errorText } from '../../auth/errors.ts';
import { locale, t } from '../../i18n.ts';
import { AppButton } from '../../ui/AppButton.tsx';
import { Dialog, DialogButtons, useConfirm } from '../../ui/Dialog.tsx';
import { FloatingInput } from '../../ui/Floating.tsx';
import { DANGER_ROW, Group } from '../../ui/Group.tsx';
import { useToast } from '../../ui/Toast.tsx';

// The organisation's kiosks under Fasta utgångar (spec 01 AUTH-R20, AUTH-R22; docs/kiosk.md): adding one by the
// code it shows, and for each its state, Byt namn and Koppla från. Starta om waits (Lars, 2026-12-15: later, if at
// all); the server's route and the kiosk's side of it are there. Admins only (ManageRemoteDisplays).

const when = (ms: number) => new Date(ms).toLocaleString(locale(), { dateStyle: 'short', timeStyle: 'short' });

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

/** Adds a kiosk by the six digits it shows and a name (AUTH-R20); `qr` in place of the digits from its QR code. */
export function KioskAddForm({ qr, onAdded, onCancel }: { qr?: string; onAdded: (k: KioskRow) => void; onCancel: () => void }) {
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [working, setWorking] = useState(false);
  const ready = name.trim() !== '' && (qr !== undefined || /^\d{6}$/.test(code));
  const submit = async () => {
    if (!ready || working) return;
    setWorking(true);
    const r = await api<{ kiosk: KioskRow }>('POST', '/api/kiosks/claim', qr !== undefined ? { qr, name: name.trim() } : { code, name: name.trim() }).catch(() => null);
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
      <p className="text-sm text-stone-500 dark:text-stone-400 leading-relaxed">{qr !== undefined ? t('kiosk.admin.addFromQr') : t('kiosk.admin.addText')}</p>
      {qr === undefined && <FloatingInput label={t('kiosk.admin.code')} inputMode="numeric" autoComplete="one-time-code" maxChars={6} autoFocus value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} />}
      <FloatingInput label={t('kiosk.admin.name')} autoFocus={qr !== undefined} maxChars={KIOSK_LIMITS.name} value={name} onChange={(e) => setName(e.target.value)} />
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

/** A kiosk's dialog: its state and when it was last used, its name to change, and Koppla från. */
export function KioskDialog({ kiosk, sessions, onChanged, onClose }: { kiosk: KioskRow; sessions: LiveSessionInfo[]; onChanged: () => void; onClose: () => void }) {
  const toast = useToast();
  const { dialog, ask } = useConfirm();
  const [name, setName] = useState(kiosk.name);
  const online = kioskSessions(sessions, kiosk.id).length > 0;
  const rename = async () => {
    if (!name.trim() || name.trim() === kiosk.name) return;
    const r = await api('PATCH', `/api/kiosks/${encodeURIComponent(kiosk.id)}`, { name: name.trim() }).catch(() => null);
    if (r && !r.error) {
      onChanged();
      toast(t('kiosk.admin.renamed'));
    } else toast(r ? errorText(r) : t('auth.offline'), 'warning');
  };
  const disconnect = async () => {
    const ok = await ask({ title: t('kiosk.admin.disconnect'), text: t('kiosk.admin.disconnectText', { name: kiosk.name }), bold: kiosk.name, confirm: t('kiosk.admin.disconnect') });
    if (!ok) return;
    const r = await api('DELETE', `/api/kiosks/${encodeURIComponent(kiosk.id)}`).catch(() => null);
    if (r && !r.error) {
      onChanged();
      onClose();
    } else toast(r ? errorText(r) : t('auth.offline'), 'warning');
  };
  return (
    <Dialog title={kiosk.name} onClose={onClose} maxWidthClass="max-w-sm" showClose>
      {dialog}
      <p className="text-sm text-stone-500 dark:text-stone-400" data-testid="kiosk-status">
        {online ? t('screens.online') : t('screens.offline')} · {t('devices.lastSeen', { date: when(kiosk.lastUsedAt) })}
      </p>
      <form
        className="flex items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void rename();
        }}
      >
        <div className="flex-1">
          <FloatingInput label={t('kiosk.admin.name')} maxChars={KIOSK_LIMITS.name} value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <AppButton type="submit" variant="secondary" disabled={!name.trim() || name.trim() === kiosk.name}>
          {t('common.save')}
        </AppButton>
      </form>
      <Group>
        <AppButton variant="plain" className={DANGER_ROW} onClick={() => void disconnect()}>
          {t('kiosk.admin.disconnect')}
        </AppButton>
      </Group>
    </Dialog>
  );
}
