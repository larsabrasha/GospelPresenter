import { useRef, useState } from 'react';
import type { KioskRow } from '@gp/core';
import { api } from '../../auth/api.ts';
import { errorText } from '../../auth/errors.ts';
import { useDb } from '../../db/react.tsx';
import { newId } from '../../ids.ts';
import { t } from '../../i18n.ts';
import { AppButton } from '../../ui/AppButton.tsx';
import { useTrySave } from '../../ui/AutoSave.tsx';
import { CodeBoxes } from '../../ui/CodeBoxes.tsx';
import { Dialog, DialogButtons } from '../../ui/Dialog.tsx';
import { FloatingInput } from '../../ui/Floating.tsx';
import { useServerBase } from '../../ui/serverBase.ts';
import { useToast } from '../../ui/Toast.tsx';
import { DevicePicture, nameMax, type Device } from './DeviceDialog.tsx';
import { randomDisplayCode } from './displayCodes.ts';

// Lägg till enhet (spec 04 §7b, LIVE-R70): the code the device shows, then its name. What it becomes follows the code,
// never a choice: six digits are a kiosk's (spec 01 AUTH-R20), four a TV's at /display, which becomes a saved screen.
// Each is made once it is named (Klar), so the device shows that name from the start: a kiosk reads its name once,
// as it collects its token, and a TV as it opens. A kiosk's digits are checked first, so a wrong code is said at once.
// Esc or ✕ cancel where one stands (Lars, 2026-12-16): before Klar nothing is added, and a TV held for the dialog is
// let go to show a new code; after Klar, on its way, the device is made all the same.

/** The code typed: a kiosk's digits, claimed by Klar, or the output code a TV was told to wait for. */
type Added = { kind: 'kiosk'; digits: string } | { kind: 'screen'; output: string };

const NEW_NAME = () => t('outputs.newName');

export function AddDevice({ onClose }: { onClose: (added: Device | null) => void }) {
  const db = useDb();
  const trySave = useTrySave();
  const base = useServerBase();
  const [code, setCode] = useState('');
  const [wrong, setWrong] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [added, setAdded] = useState<Added | null>(null);
  const [name, setName] = useState(NEW_NAME);
  // One finish at a time: Klar twice, or Klar then Esc, would make the output twice.
  const finishing = useRef(false);
  // Closed: what goes wrong after is a toast, as the dialog is gone.
  const closed = useRef(false);
  const toast = useToast();

  /** Wrong or expired: the boxes emptied (LIVE-A68), new boxes, focused again. */
  const wrongCode = () => {
    setAdded(null);
    setWrong((n) => n + 1);
    setCode('');
  };

  const submit = async (typed: string) => {
    if (busy) return;
    setError(null);
    setBusy(true);
    // Six digits: a kiosk's, checked by the server and claimed once named. Four: the TV waits for the output this
    // dialog makes, and is then told its code (LIVE-R70).
    const kiosk = typed.length === 6;
    const output = randomDisplayCode();
    const r = await (kiosk ? api('POST', '/api/kiosks/check', { code: typed }) : api('POST', '/api/live/screens/save', { pin: typed, code: output })).catch(() => null);
    setBusy(false);
    // Closed while the four digits were on their way: the TV held for nothing is let go.
    if (closed.current) {
      if (!kiosk && r && !r.error) release(output);
      return;
    }
    if (!r) setError(t('auth.offline'));
    else if (r.error === 'pin-invalid' || r.error === 'pair-code-invalid') wrongCode();
    else if (r.error) setError(errorText(r));
    else setAdded(kiosk ? { kind: 'kiosk', digits: typed } : { kind: 'screen', output });
  };

  /** The kiosk claimed under its name (AUTH-R20); null when it was refused, which is shown, in the dialog while it is open. */
  const claimKiosk = async (digits: string, named: string): Promise<Device | null> => {
    const r = await api<{ kiosk: KioskRow }>('POST', '/api/kiosks/claim', { code: digits, name: named }).catch(() => null);
    if (r && !r.error) return { kind: 'kiosk', kiosk: r.body.kiosk };
    const said = r ? errorText(r) : t('auth.offline');
    if (closed.current) toast(said, 'warning');
    else if (r?.error === 'pair-code-invalid') wrongCode();
    else setError(said);
    return null;
  };

  /** The output made for the TV under its name; null when the save was refused, which useTrySave shows. */
  const makeScreen = async (output: string, named: string): Promise<Device | null> => {
    const id = newId();
    return (await trySave(db.mutate('createDisplay', { id, name: named, code: output, kind: 'screen' }))) ? { kind: 'screen', id, name: named } : null;
  };

  /** A TV held for `output` let go: it shows a new code at its next ask. Not reached, it gets one after 10 minutes. */
  const release = (output: string) => void api('POST', '/api/live/screens/save/cancel', { code: output }).catch(() => undefined);

  /** Klar: the device made under `named`, and the dialog closes once it is; a refusal keeps it open, to try again. */
  const finish = async (a: Added, named: string) => {
    if (finishing.current) return;
    finishing.current = true;
    setError(null);
    const made = a.kind === 'kiosk' ? await claimKiosk(a.digits, named) : await makeScreen(a.output, named);
    finishing.current = false;
    if (made) onClose(made);
  };

  /** Esc or ✕: nothing added, the dialog gone at once. Klar on its way hands its device over itself, as `onClose` hears. */
  const cancel = () => {
    closed.current = true;
    onClose(null);
    if (!finishing.current && added?.kind === 'screen') release(added.output);
  };

  return (
    <Dialog title={t('outputs.add')} onClose={cancel} maxWidthClass="max-w-md">
      {added ? (
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (name.trim()) void finish(added, name.trim());
          }}
        >
          <div className="flex flex-col items-center text-center gap-1" role="status">
            <DevicePicture online />
            {/* A TV is held for this dialog, a kiosk's code checked: either is connected, and made by Klar. */}
            <div className="font-semibold text-lg">{t('outputs.connected')}</div>
            <p className="text-sm text-stone-500 dark:text-stone-400">{added.kind === 'screen' ? t('outputs.mirrors') : t('outputs.kioskText')}</p>
          </div>
          <FloatingInput label={t('displays.name')} autoFocus onFocus={(e) => e.target.select()} maxChars={nameMax(added.kind)} value={name} onChange={(e) => setName(e.target.value)} />
          {added.kind === 'screen' && <p className="text-sm text-stone-500 dark:text-stone-400 leading-relaxed">{t('outputs.kioskNeeded')}</p>}
          {error && (
            <p className="text-sm text-red-500 dark:text-red-400" role="alert">
              {error}
            </p>
          )}
          <DialogButtons>
            <AppButton type="submit" disabled={!name.trim()}>
              {t('outputs.done')}
            </AppButton>
          </DialogButtons>
        </form>
      ) : (
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            if ([4, 6].includes(code.length)) void submit(code);
          }}
        >
          <p className="text-center font-semibold">{t('outputs.code')}</p>
          <CodeBoxes key={wrong} lengths={[4, 6]} label={t('outputs.code')} onDigits={setCode} onComplete={(c) => void submit(c)} />
          {(wrong > 0 || error) && (
            <p className="text-sm text-center text-red-500 dark:text-red-400" role="alert">
              {error ?? t('pairScreen.wrong')}
            </p>
          )}
          <p className="text-sm text-center text-stone-500 dark:text-stone-400 leading-relaxed">{t('outputs.codeHint', { server: base.replace(/^https?:\/\//, '') })}</p>
          <DialogButtons>
            <AppButton variant="cancel" onClick={cancel}>
              {t('common.cancel')}
            </AppButton>
            <AppButton type="submit" disabled={![4, 6].includes(code.length)} loading={busy}>
              {t('screens.add')}
            </AppButton>
          </DialogButtons>
        </form>
      )}
    </Dialog>
  );
}

