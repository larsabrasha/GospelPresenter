import { useEffect, useState } from 'react';
import type { KioskMe, KioskStart, Me } from '@gp/core';
import { api } from '../../auth/api.ts';
import { saveSession } from '../../auth/session.ts';
import { useKioskUpdate } from '../../live/kioskUpdate.ts';
import { CodePairs } from '../../ui/CodeBoxes.tsx';
import { t } from '../../i18n.ts';
import { QrCode } from '../../ui/QrCode.tsx';
import { Waiting } from '../Display.tsx';

// A kiosk not added (spec 04 §11, spec 01 AUTH-R20): "Anslut till Gospel Presenter", a QR code and six digits. It asks the
// server every 2 s, with the id it keeps, until an Admin claims it; that ask brings its token, once. The token is kept
// before anything else, since it does not come again, and the kiosk's identity is then read with it.

const POLL_MS = 2000;
/** The kiosk's own id while it waits (a secret, AUTH-R20): kept, so a restart shows the same code while good. */
const WAIT_KEY = 'gp.kioskWait';
/** The token, kept the moment it came, until the kiosk's identity is read and the session saved. */
const TOKEN_KEY = 'gp.kioskToken';

/** The page an Admin's phone opens from the QR code, to claim this kiosk (step 4 of docs/kiosk.md). */
function kioskAddUrl(qr: string): string {
  return `${location.origin}/kiosks/add?${new URLSearchParams({ qr })}`;
}

/** The kiosk's identity as the app's session: its role `kiosk`, under its own id (PERM-R11). */
function kioskSession(token: string, k: KioskMe): { token: string; me: Me } {
  return {
    token,
    me: { userId: k.id, name: k.name, email: null, emailConfirmed: false, role: 'kiosk', superAdmin: false, superUntil: null, mcp: false, orgId: k.orgId, orgName: k.orgName, sessionId: k.id, newFeatures: k.newFeatures },
  };
}

/** Reads who the kiosk is with its token and starts the app as it; false when that could not be done now. */
async function enter(token: string): Promise<boolean> {
  const me = await api<KioskMe>('GET', '/api/kiosk/me', undefined, { token }).catch(() => null);
  if (!me || me.error) {
    // Disconnected meanwhile: back to a code.
    if (me?.status === 401) localStorage.removeItem(TOKEN_KEY);
    return false;
  }
  saveSession(kioskSession(token, me.body));
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(WAIT_KEY);
  location.reload();
  return true;
}

export function KioskAdd() {
  // Not yet added it presents nothing: a version downloaded meanwhile is installed as on a free kiosk.
  useKioskUpdate(true);
  const [shown, setShown] = useState<{ code: string; qr: string } | null>(null);
  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const ask = async () => {
      const kept = localStorage.getItem(TOKEN_KEY);
      if (kept && (await enter(kept))) return;
      const r = await api<KioskStart>('POST', '/api/kiosk/start', { id: localStorage.getItem(WAIT_KEY) }).catch(() => null);
      if (stopped) return;
      if (r && !r.error) {
        localStorage.setItem(WAIT_KEY, r.body.id);
        if ('token' in r.body) {
          localStorage.setItem(TOKEN_KEY, r.body.token);
          if (await enter(r.body.token)) return;
        } else setShown({ code: r.body.code, qr: r.body.qr });
      }
      timer = setTimeout(() => void ask(), POLL_MS);
    };
    void ask();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, []);
  return (
    <Waiting testId="kiosk-add">
      <div className="text-[3.5vw] font-semibold">{t('kiosk.connect')}</div>
      {shown && (
        <>
          <QrCode value={kioskAddUrl(shown.qr)} label={t('kiosk.connect')} size={Math.round(Math.min(innerWidth, innerHeight) * 0.35)} />
          <CodePairs code={shown.code} className="text-[7vw]" testId="kiosk-code" />
          <div className="text-stone-500 text-[2vw] text-center max-w-4xl leading-snug">{t('kiosk.connectText')}</div>
        </>
      )}
    </Waiting>
  );
}
