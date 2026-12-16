import { useState } from 'react';
import { FIELD_RULES, KIOSK_LIMITS, type KioskRow } from '@gp/core';
import { api } from '../../auth/api.ts';
import { errorText } from '../../auth/errors.ts';
import { useDb } from '../../db/react.tsx';
import { locale, t } from '../../i18n.ts';
import { AppButton } from '../../ui/AppButton.tsx';
import { useTrySave } from '../../ui/AutoSave.tsx';
import { deleteAsk, Dialog, useConfirm } from '../../ui/Dialog.tsx';
import { FloatingInput } from '../../ui/Floating.tsx';
import { DANGER_ROW, GROUP_ROW, Group } from '../../ui/Group.tsx';
import { ScreenIcon } from '../../ui/icons.tsx';
import { useToast } from '../../ui/Toast.tsx';

// A device under Fasta utgångar (spec 04 §7b, LIVE-R73): a saved screen, a row of the organisation's database, or a
// kiosk, the server's. Its page holds what its kind has, and no way to make one the other (LIVE-R70): a picture,
// Online or Offline, Namn; a kiosk the row Kiosk and Koppla från, a saved screen why it is no kiosk and Ta bort enhet.
// Lokal and Skriv ut QR-kod wait for the kiosk's guest mode (LIVE-R64, LIVE-R66).

export type Device = { kind: 'screen'; id: string; name: string } | { kind: 'kiosk'; kiosk: KioskRow };

export const deviceName = (d: Device) => (d.kind === 'screen' ? d.name : d.kiosk.name);

/** The most characters a device's name takes: a kiosk's is the server's limit, a screen's an output's. */
export const nameMax = (kind: Device['kind']) => (kind === 'kiosk' ? KIOSK_LIMITS.name : FIELD_RULES.name.max);

/** A device's picture: a screen, green while online. */
export function DevicePicture({ online }: { online: boolean }) {
  return <ScreenIcon className={`size-16 ${online ? 'text-green-500' : 'text-stone-300 dark:text-stone-600'}`} offline={!online} />;
}

/** Renames a device: a screen by a mutation, a kiosk on the server. True once done; a refusal is shown. */
function useRenameDevice(): (d: Device, name: string) => Promise<boolean> {
  const db = useDb();
  const trySave = useTrySave();
  const toast = useToast();
  return async (d, name) => {
    if (d.kind === 'screen') return trySave(db.mutate('renameDisplay', { id: d.id, name }));
    const r = await api('PATCH', `/api/kiosks/${encodeURIComponent(d.kiosk.id)}`, { name }).catch(() => null);
    if (r && !r.error) return true;
    toast(r ? errorText(r) : t('auth.offline'), 'warning');
    return false;
  };
}

const when = (ms: number) => new Date(ms).toLocaleString(locale(), { dateStyle: 'short', timeStyle: 'short' });

/** A device's page, opened from its row. `onChanged` after a kiosk is renamed or let go, as the server's list is read again. */
export function DeviceDialog({ device, online, onChanged, onClose }: { device: Device; online: boolean; onChanged: () => void; onClose: () => void }) {
  const db = useDb();
  const trySave = useTrySave();
  const toast = useToast();
  const { dialog, ask } = useConfirm();
  const rename = useRenameDevice();
  const current = deviceName(device);
  const [name, setName] = useState(current);
  const changed = name.trim() !== '' && name.trim() !== current;

  const save = async () => {
    if (!changed || !(await rename(device, name.trim()))) return;
    onChanged();
    toast(t('kiosk.admin.renamed'));
  };

  // Koppla från (AUTH-R22): the kiosk is let go, and must be added again with a new code.
  const disconnect = async (k: KioskRow) => {
    if (!(await ask({ title: t('kiosk.admin.disconnect'), text: t('kiosk.admin.disconnectText', { name: k.name }), bold: k.name, confirm: t('kiosk.admin.disconnect') }))) return;
    const r = await api('DELETE', `/api/kiosks/${encodeURIComponent(k.id)}`).catch(() => null);
    if (r && !r.error) {
      onChanged();
      onClose();
    } else toast(r ? errorText(r) : t('auth.offline'), 'warning');
  };

  // Ta bort enhet (§7): no trash; its TV shows a code again (Display.tsx).
  const remove = async (id: string) => {
    if (await ask(deleteAsk(t('displays.deleteConfirm', { name: current }), current, () => trySave(db.mutate('deleteDisplay', { id }))))) onClose();
  };

  return (
    <Dialog title={current} onClose={onClose} maxWidthClass="max-w-sm" showClose>
      {dialog}
      <div className="flex flex-col items-center gap-1">
        <DevicePicture online={online} />
        <p className="text-sm text-stone-500 dark:text-stone-400" data-testid="device-status">
          {online ? t('screens.online') : t('screens.offline')}
          {device.kind === 'kiosk' && ` · ${t('devices.lastSeen', { date: when(device.kiosk.lastUsedAt) })}`}
        </p>
      </div>
      <form
        className="flex items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <div className="flex-1">
          <FloatingInput label={t('displays.name')} maxChars={nameMax(device.kind)} value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <AppButton type="submit" variant="secondary" disabled={!changed}>
          {t('common.save')}
        </AppButton>
      </form>
      {device.kind === 'kiosk' ? (
        <Group>
          <div className={`${GROUP_ROW} flex-col items-start! gap-0.5!`}>
            <span>{t('kiosk.admin.kind')}</span>
            <span className="text-sm text-stone-500 dark:text-stone-400">{t('outputs.kioskText')}</span>
          </div>
        </Group>
      ) : (
        <p className="text-sm text-stone-500 dark:text-stone-400 leading-relaxed">{t('outputs.kioskNeeded')}</p>
      )}
      <Group>
        <AppButton variant="plain" className={DANGER_ROW} onClick={() => void (device.kind === 'kiosk' ? disconnect(device.kiosk) : remove(device.id))}>
          {device.kind === 'kiosk' ? t('kiosk.admin.disconnect') : t('outputs.remove')}
        </AppButton>
      </Group>
    </Dialog>
  );
}
