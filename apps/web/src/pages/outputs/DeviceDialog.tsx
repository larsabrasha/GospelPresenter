import { useState } from 'react';
import { FIELD_RULES, KIOSK_LIMITS, type KioskRow } from '@gp/core';
import { api } from '../../auth/api.ts';
import { errorText } from '../../auth/errors.ts';
import { useData, useDb } from '../../db/react.tsx';
import { locale, t } from '../../i18n.ts';
import { AppButton } from '../../ui/AppButton.tsx';
import { useTrySave } from '../../ui/AutoSave.tsx';
import { deleteAsk, Dialog, useConfirm } from '../../ui/Dialog.tsx';
import { FloatingInput } from '../../ui/Floating.tsx';
import { ACTION_ROW, DANGER_ROW, GROUP_ROW, Group, PopUp } from '../../ui/Group.tsx';
import { ScreenIcon } from '../../ui/icons.tsx';
import { usePrint } from '../../ui/print.tsx';
import { useServerBase } from '../../ui/serverBase.ts';
import { useToast } from '../../ui/Toast.tsx';
import { rooms as roomsQuery } from '../calendar/data.ts';
import { KioskPrint, kioskPrintLink } from './KioskPrint.tsx';

// A device under Fasta utgångar (spec 04 §7b, LIVE-R73): a saved screen, a row of the organisation's database, or a
// kiosk, the server's. Its page holds what its kind has, and no way to make one the other (LIVE-R70): a picture,
// Online or Offline, Namn; a kiosk the rows Kiosk, Lokal (LIVE-R64) and Skriv ut QR-kod (LIVE-R66), and Koppla från; a
// saved screen why it is no kiosk and Ta bort enhet.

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

/**
 * Lokal and Skriv ut QR-kod (spec 04 LIVE-R64, LIVE-R66): the kiosk's room, one of the church's rooms or none (for
 * members only), set on the server; and the A5 page to keep at the desk.
 */
function KioskRows({ kiosk, onChanged }: { kiosk: KioskRow; onChanged: () => void }) {
  const toast = useToast();
  const rooms = useData(roomsQuery, []);
  const base = useServerBase();
  const { print, printing } = usePrint();
  const [roomId, setRoomId] = useState(kiosk.roomId);
  const choose = async (value: string | null) => {
    const before = roomId;
    setRoomId(value); // at once; back if the server refuses
    const r = await api('PUT', `/api/kiosks/${encodeURIComponent(kiosk.id)}/room`, { roomId: value }).catch(() => null);
    if (r && !r.error) return onChanged();
    setRoomId(before);
    toast(r ? errorText(r) : t('auth.offline'), 'warning');
  };
  const printQr = () => {
    print(<KioskPrint name={kiosk.name} link={kioskPrintLink(base, kiosk.id)} />);
  };
  // A room deleted since is listed by its id's absence: the pop-up says Ingen, as the kiosk is then for members only.
  const known = rooms?.some((x) => x.id === roomId) ? roomId : null;
  return (
    <>
      {printing}
      <label className={GROUP_ROW}>
        <span>{t('kiosk.admin.room')}</span>
        <PopUp value={known ?? ''} disabled={rooms === undefined} onChange={(e) => void choose(e.target.value || null)} data-testid="kiosk-room">
          <option value="">{t('kiosk.admin.noRoom')}</option>
          {rooms?.map((x) => (
            <option key={x.id} value={x.id}>
              {x.name}
            </option>
          ))}
        </PopUp>
      </label>
      <AppButton variant="plain" className={ACTION_ROW} onClick={printQr}>
        {t('kiosk.admin.print')}
      </AppButton>
    </>
  );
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
        <Group footer={t('kiosk.admin.roomHint')}>
          <div className={`${GROUP_ROW} flex-col items-start! gap-0.5!`}>
            <span>{t('kiosk.admin.kind')}</span>
            <span className="text-sm text-stone-500 dark:text-stone-400">{t('outputs.kioskText')}</span>
          </div>
          <KioskRows kiosk={device.kiosk} onChanged={onChanged} />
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
