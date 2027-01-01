import { Children, useState, type ReactNode } from 'react';
import { type Display, FIELD_RULES, type LiveSessionInfo } from '@gp/core';
import { useData, useDb } from '../db/react.tsx';
import { listDisplays } from '../db/queries.ts';
import { t } from '../i18n.ts';
import { loadingText } from '../ui/playful.ts';
import { newId } from '../ids.ts';
import { useLiveSessions, type LiveLink } from '../live/remote.ts';
import { useWaitedLong } from '../ui/syncState.ts';
import { AppButton } from '../ui/AppButton.tsx';
import { useTrySave } from '../ui/AutoSave.tsx';
import { CopyField } from '../ui/CopyField.tsx';
import { removeAsk, Dialog, DialogButtons, useConfirm } from '../ui/Dialog.tsx';
import { FloatingInput } from '../ui/Floating.tsx';
import { ACTION_ROW, DANGER_ROW, Group } from '../ui/Group.tsx';
import { AddButton } from '../ui/AddButton.tsx';
import { ArrowDownTrayIcon, PlusIcon, QrCodeIcon, ScreenIcon } from '../ui/icons.tsx';
import { OutputRow } from './OutputRow.tsx';
import { kioskSessions, useKiosks } from './kiosk/KioskAdmin.tsx';
import { AddDevice } from './outputs/AddDevice.tsx';
import { DeviceDialog, deviceName, type Device } from './outputs/DeviceDialog.tsx';
import { randomDisplayCode } from './outputs/displayCodes.ts';
import { PageContainer, PageHeader } from '../ui/PageContainer.tsx';
import { href } from '../ui/router.ts';
import { useToast } from '../ui/Toast.tsx';
import { downloadQr, QrCode } from '../ui/QrCode.tsx';
import { useServerBase } from '../ui/serverBase.ts';
import { copyText } from '../ui/copyText.ts';
import { serverOrigin } from '../server.ts';

/** Where anyone opens an output: the server's own address (spec 04 §7). */
function watchUrl(code: string, base = serverOrigin()): string {
  return `${base}${href({ page: 'watch', code })}`;
}

export function viewersText(n: number): string {
  return n === 1 ? t('displays.viewersOne') : t('displays.viewersMany', { n });
}

/** Skapa länk: a public output, named; its link and QR code are shown next (spec 04 §7). */
function CreateDialog({ onClose }: { onClose: (made: Display | null) => void }) {
  const db = useDb();
  const trySave = useTrySave();
  const [name, setName] = useState('');
  const submit = async () => {
    if (!name.trim()) return;
    const made = { id: newId(), name: name.trim(), code: randomDisplayCode(), kind: 'public' as const };
    if (!(await trySave(db.mutate('createDisplay', made)))) return;
    onClose({ ...made, createdAt: null });
  };
  return (
    <Dialog title={t('displays.create')} onClose={() => onClose(null)} maxWidthClass="max-w-lg">
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) void submit();
        }}
      >
        <p className="text-sm text-stone-500 dark:text-stone-400 leading-relaxed">{t('displays.addText')}</p>
        <FloatingInput label={t('displays.name')} hideLabel autoFocus maxChars={FIELD_RULES.name.max} value={name} onChange={(e) => setName(e.target.value)} />
        <DialogButtons>
          <AppButton variant="cancel" onClick={() => onClose(null)}>
            {t('common.cancel')}
          </AppButton>
          <AppButton type="submit" disabled={!name.trim()} title="Ctrl+Enter">
            {t('common.create')}
          </AppButton>
        </DialogButtons>
      </form>
    </Dialog>
  );
}

/** A public output's link as a QR code and as text to copy, "Ladda ner som bild", and under a line "Ny kod" (spec 04 §7). */
function LinkDialog({ title, url, download, renew, onRemove, onClose }: { title: string; url: string; download: string; renew: () => void; onRemove: () => void; onClose: () => void }) {
  const toast = useToast();
  return (
    <Dialog title={title} onClose={onClose} maxWidthClass="max-w-sm" showClose>
      <div className="space-y-2">
        <div className="flex justify-center">
          <div className="bg-white p-3 rounded-lg w-48 h-48 flex items-center justify-center [&>svg]:w-full [&>svg]:h-full [&_.qr]:m-0">
            <QrCode value={url} label={t('displays.qr')} />
          </div>
        </div>
        <p className="text-sm text-stone-500 dark:text-stone-400 text-center">{t('displays.scanHint')}</p>
      </div>
      <div className="flex justify-center">
        <AppButton variant="secondary" className="text-xs flex items-center gap-1.5" onClick={() => downloadQr(url, download)}>
          <ArrowDownTrayIcon className="size-4" strokeWidth={1.5} />
          {t('displays.download')}
        </AppButton>
      </div>
      <CopyField value={url} label={t('displays.link')} copyLabel={t('displays.copy')} onCopy={() => void copyLink(url, () => toast(t('displays.copied')))} />
      <div className="mt-8! pt-4 border-t border-separator space-y-3">
        <p className="text-xs text-stone-500 dark:text-stone-400 leading-relaxed">{t('displays.newCodeText')}</p>
        <AppButton variant="danger" className="text-xs" onClick={renew}>
          {t('displays.newCode')}
        </AppButton>
      </div>
      {/* Ta bort in a group of its own, as every page has it. */}
      <div className="mt-6!">
        <Group>
          <AppButton variant="plain" className={DANGER_ROW} onClick={onRemove}>
            {t('displays.delete')}
          </AppButton>
        </Group>
      </div>
    </Dialog>
  );
}

/** Copies a link and says so (copyText.ts: over plain http too). */
async function copyLink(url: string, done: () => void) {
  if (await copyText(url)) done();
}

/**
 * A group of outputs with its row that adds one; empty, the row alone, as iOS's Settings has it (Lars, 2026-11-07), or
 * under what `empty` says. An empty list is left out, else the group's hairline between its children drew one over the
 * row (Lars, 2026-12-13).
 */
function OutputGroup({ title, add, empty, footer, children }: { title: string; add: { text: string; onAdd: () => void }; empty?: [string, string]; footer?: string; children: ReactNode }) {
  const none = Children.count(children) === 0;
  return (
    <Group title={title} footer={footer}>
      {!none && (
        <ul aria-label={title} className="flex flex-col [&>li+li]:border-t-[0.5px] [&>li+li]:border-separator">
          {children}
        </ul>
      )}
      {none && empty && (
        <div className="px-4 pt-4 pb-3 text-center">
          <div className="font-semibold text-stone-500 dark:text-stone-400">{empty[0]}</div>
          <div className="text-sm text-stone-500 dark:text-stone-400">{empty[1]}</div>
        </div>
      )}
      <AppButton variant="plain" className={ACTION_ROW} onClick={add.onAdd}>
        <span className="flex items-center gap-2">
          <PlusIcon className="size-4" />
          {add.text}
        </span>
      </AppButton>
    </Group>
  );
}

/** What a device's row says under its name (LIVE-R69): a kiosk's kind and state, a screen what it shows or Offline. */
function deviceLine(d: Device, sessions: LiveSessionInfo[], on: boolean, known: boolean): string {
  if (d.kind === 'kiosk') {
    const shows = kioskSessions(sessions, d.kiosk.id).find((s) => s.presentationId)?.presentationName;
    if (!known) return t('kiosk.admin.kind');
    return t('outputs.kioskLine', { state: !on ? t('screens.offline') : shows ? t('kiosk.page.shows', { presentation: shows }) : t('outputs.free') });
  }
  if (!known) return '';
  return on ? (sessions.find((s) => s.outputs.some((o) => o.id === d.id))?.presentationName ?? '') : t('screens.offline');
}

/**
 * Utgångar (spec 04 §7) as iOS's Bluetooth and AirPlay (Lars, 2026-11-04): where the presentation shows, on one
 * page. Enheter (§7b), the saved screens and the kiosks in one list, each what it shows or Offline, added by the code
 * the device shows; and Följ med, the links and QR codes for phones, each what it sends and to how many. A tap opens a
 * device's page, or an output's link and QR code with Ta bort. Admins only.
 */
export function Displays({ link }: { link: LiveLink }) {
  const db = useDb();
  const trySave = useTrySave();
  const toast = useToast();
  const { dialog, ask } = useConfirm();
  const all = useData(listDisplays, []);
  const displays = all?.filter((d) => d.kind === 'public');
  const { sessions, online, connected } = useLiveSessions(link);
  // Until the socket is up who is online is unknown, not offline: no word, rather than Offline flashing by.
  const known = useWaitedLong(!connected) || connected;
  const base = useServerBase();
  const [creating, setCreating] = useState(false);
  const [showing, setShowing] = useState<Display | null>(null);
  // The kiosks are the server's, not the database's (spec 01 AUTH-R22): online while their session is (LIVE-R53).
  const { kiosks, reload } = useKiosks(sessions);
  const [adding, setAdding] = useState(false);
  // The open device by its id, read from the list, so a rename shows on its page once the list has it.
  const [openId, setOpenId] = useState<string | null>(null);

  // The saved screens and the kiosks, in the order they were added (LIVE-R69).
  const devices: (Device & { at: number })[] = [
    ...(all ?? []).filter((d) => d.kind === 'screen').map((d) => ({ kind: 'screen' as const, id: d.id, name: d.name, at: d.createdAt ?? 0 })),
    ...(kiosks ?? []).map((k) => ({ kind: 'kiosk' as const, kiosk: k, at: k.createdAt })),
  ].toSorted((a, b) => a.at - b.at);
  const idOf = (d: Device) => (d.kind === 'screen' ? d.id : d.kiosk.id);
  const isOnline = (d: Device) => (d.kind === 'screen' ? online.includes(d.id) : kioskSessions(sessions, d.kiosk.id).length > 0);
  const open = devices.find((d) => idOf(d) === openId);

  /** The session sending to a public output, if one is, and how many watch it. */
  const status = (d: Display) => {
    const s = sessions.find((x) => x.outputs.some((o) => o.id === d.id));
    return { sending: s?.presentationName ?? null, viewers: s?.outputs.find((o) => o.id === d.id)?.viewers ?? 0 };
  };

  // As Displays.razor's: the old code's dialog closes, since its link and QR code no longer work.
  const renew = async (d: Display) => {
    if (!(await ask({ title: t('displays.newCode'), text: t('displays.newCodeConfirm', { name: d.name }), confirm: t('displays.newCode') }))) return;
    if (!(await trySave(db.mutate('newDisplayCode', { id: d.id, code: randomDisplayCode() })))) return;
    setShowing(null);
    toast(t('displays.newCodeDone'));
  };

  const remove = async (d: Display) => {
    if (await ask(removeAsk(t('displays.deleteConfirm', { name: d.name }), d.name, () => trySave(db.mutate('deleteDisplay', { id: d.id }))))) setShowing(null);
  };

  return (
    <PageContainer>
      {dialog}
      <PageHeader title={t('nav.displays')}>
        <AddButton label={t('outputs.add')} onClick={() => setAdding(true)} />
      </PageHeader>
      {!all && <div className="loading-line px-7 py-4 text-stone-400">{loadingText()}</div>}
      {all && (
        <>
          {/* "Inga enheter än" only once the kiosks are known too: the screens are listed before. */}
          <OutputGroup title={t('outputs.devices')} add={{ text: t('outputs.add'), onAdd: () => setAdding(true) }} empty={kiosks && [t('outputs.empty'), t('outputs.emptyText')]}
            // What a kiosk is, under the group, as iOS's Settings explains a group (Lars, 2026-12-15: not everyone knows).
            footer={t('kiosk.admin.explain')}
          >
            {devices.map((d) => {
              const on = isOnline(d);
              return (
                <OutputRow
                  key={idOf(d)}
                  icon={<ScreenIcon className="size-5" offline={known && !on} />}
                  name={deviceName(d)}
                  line={deviceLine(d, sessions, on, known)}
                  live={on}
                  label={t('kiosk.admin.open', { name: deviceName(d) })}
                  onOpen={() => setOpenId(idOf(d))}
                />
              );
            })}
          </OutputGroup>
          <OutputGroup title={t('displays.public')} add={{ text: t('displays.create'), onAdd: () => setCreating(true) }}>
            {displays?.map((d) => {
              const { sending, viewers } = status(d);
              return (
                <OutputRow
                  key={d.id}
                  icon={<QrCodeIcon className="size-5" />}
                  name={d.name}
                  line={sending && t('displays.sending', { name: sending })}
                  status={viewersText(viewers)}
                  live={viewers > 0 || !!sending}
                  label={t('displays.showQrFor', { name: d.name })}
                  onOpen={() => setShowing(d)}
                />
              );
            })}
          </OutputGroup>
        </>
      )}
      {creating && (
        <CreateDialog
          onClose={(made) => {
            setCreating(false);
            setShowing(made); // the new one's link and QR code at once (spec 04 §7)
          }}
        />
      )}
      {adding && (
        <AddDevice
          onClose={(added) => {
            setAdding(false);
            if (!added) return;
            reload();
            toast(t('kiosk.admin.added', { name: deviceName(added) }));
          }}
        />
      )}
      {open && <DeviceDialog key={idOf(open)} device={open} online={isOnline(open)} onChanged={reload} onClose={() => setOpenId(null)} />}
      {showing && (
        <LinkDialog
          title={showing.name}
          url={watchUrl(showing.code, base)}
          download={`qr-${showing.code}.png`}
          renew={() => void renew(showing)}
          onRemove={() => void remove(showing)}
          onClose={() => setShowing(null)}
        />
      )}
    </PageContainer>
  );
}
