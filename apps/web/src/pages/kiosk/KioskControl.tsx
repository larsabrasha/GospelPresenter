import { useEffect, useState, type ReactNode } from 'react';
import { kioskCodeListed, type GuestKiosk, type LiveSessionInfo, type Presentation } from '@gp/core';
import { api } from '../../auth/api.ts';
import { beGuestHere } from '../../auth/guest.ts';
import { t } from '../../i18n.ts';
import { kioskCodeHash } from '../../live/kiosk.ts';
import { useLiveSessions, type LiveLink } from '../../live/remote.ts';
import { AppButton } from '../../ui/AppButton.tsx';
import { CodeBoxes } from '../../ui/CodeBoxes.tsx';
import { useConfirm } from '../../ui/Dialog.tsx';
import { PageContainer, PageHeader } from '../../ui/PageContainer.tsx';
import { loadingText } from '../../ui/playful.ts';
import { navigate } from '../../ui/router.ts';
import { signInAgain } from '../../Shell.tsx';
import { KioskChoice } from './KioskChoice.tsx';

// A kiosk's page, its QR code's link (spec 04 §12; docs/kiosk.md "The phone"): a member chooses what the kiosk
// presents, and lands on the controller's live page (spec 04 §2); a kiosk already presenting offers Ta kontroll, Byt
// presentation and Avsluta. Only a member gets here: signed out, the sign-in comes first (main.tsx).

/** How long the page waits for the kiosk to show what was chosen before saying to scan again. */
const OPEN_WAIT_MS = 5000;
/**
 * The code sent with `open` when the link had none: a presenting kiosk takes an `open` from any controller
 * (LIVE-R55), but the message must still carry a code written as one.
 */
const NO_CODE = 'A'.repeat(22);

/**
 * The kiosk's name, read as a member: `{ name }`, or why not: `other` (403, another organisation's kiosk: not a
 * member), `gone` (404, removed or never there), `failed` (no network, or another refusal). Null while it is asked.
 */
type KioskName = { name: string } | 'other' | 'gone' | 'failed';
function useKioskName(id: string): KioskName | null {
  const [name, setName] = useState<KioskName | null>(null);
  useEffect(() => {
    void api<{ name: string }>('GET', `/api/kiosks/${encodeURIComponent(id)}`).then(
      // A session the server has ended, though this device still keeps it: signed in again, back here.
      (r) => (r.error === 'unauthenticated' ? signInAgain() : r.status === 403 ? void asGuest(id, () => setName('other')) : setName(r.status === 404 ? 'gone' : r.error ? 'failed' : { name: r.body.name })),
      () => setName('failed'),
    );
  }, [id]);
  return name;
}

/**
 * Another organisation's kiosk: where it takes guests (LIVE-R63), the page again as a guest's (`guestHere`, main.tsx);
 * otherwise `other`.
 */
async function asGuest(id: string, other: () => void) {
  const r = await api<GuestKiosk>('GET', `/api/guest/${encodeURIComponent(id)}`).catch(() => null);
  if (!r || r.error || r.body.state === 'off') return other();
  beGuestHere(id);
  location.reload();
}

/** Whether the link's code is still one the kiosk takes (LIVE-R54, `kioskCodeListed`); null while it is worked out. */
function useCodeGood(code: string | null, session: LiveSessionInfo | undefined): boolean | null {
  const [hash, setHash] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    if (code) void kioskCodeHash(code).then(setHash);
  }, [code]);
  if (!code) return false;
  if (hash === undefined) return null;
  return kioskCodeListed(hash, session?.codes);
}

export function KioskControl({ id, code, link }: { id: string; code: string | null; link: LiveLink }) {
  const found = useKioskName(id);
  const { sessions, connected } = useLiveSessions(link);
  const { dialog, ask } = useConfirm();
  // After a restart its older session may linger, frozen, until the hub ends it: the one online is the kiosk.
  const session = sessions.find((s) => s.kiosk === id && s.ownerOnline);
  // The printed QR code carries no code (LIVE-R66): a member types the six digits under a free kiosk's QR code, which
  // the kiosk checks itself as any code it is sent (LIVE-R61).
  const [typed, setTyped] = useState<string | null>(null);
  const linkGood = useCodeGood(code, session);
  const codeGood = typed ? true : linkGood;
  const [opening, setOpening] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [changing, setChanging] = useState(false);

  // Once the kiosk shows what was chosen, the phone drives it from the controller's live page. The wait hangs on the
  // session's id and what it shows, not on its object, which every snapshot of the sessions makes anew.
  const sessionId = session?.id;
  const showing = session?.presentationId;
  useEffect(() => {
    if (!opening || !sessionId) return;
    if (showing === opening) return navigate({ page: 'presentation', id: opening, remote: true, session: sessionId });
    const timer = setTimeout(() => {
      setOpening(null);
      setFailed(true);
    }, OPEN_WAIT_MS);
    return () => clearTimeout(timer);
  }, [opening, sessionId, showing]);

  const choose = (p: Presentation) => {
    if (!session) return;
    setFailed(false);
    setOpening(p.id);
    link.open(session.id, p.id, code ?? typed ?? NO_CODE);
  };
  const end = async (s: LiveSessionInfo, kiosk: string) => {
    if (await ask({ title: t('kiosk.page.end'), text: t('kiosk.page.endText', { name: kiosk, presentation: s.presentationName }), confirm: t('kiosk.page.end'), compact: true })) link.end(s.id);
  };

  const page = (title: string, body: ReactNode) => (
    <PageContainer maxWidthClass="max-w-md">
      {dialog}
      <PageHeader title={title} />
      <div data-testid="kiosk-page">{body}</div>
    </PageContainer>
  );
  const line = (text: string) => (
    <p className="text-[17px] text-center text-stone-600 dark:text-stone-300 py-10 text-balance" data-testid="kiosk-page-state">
      {text}
    </p>
  );

  if (found === 'other') return page(t('kiosk.page.title'), line(t('kiosk.page.notMember')));
  if (found === 'gone') return page(t('kiosk.page.title'), line(t('kiosk.page.gone')));
  if (found === 'failed') return page(t('kiosk.page.title'), line(t('kiosk.page.failed')));
  if (found === null || !connected) return page(t('kiosk.page.title'), <div className="loading-line px-4 py-4 text-stone-400">{loadingText()}</div>);
  return controls(found.name);

  function controls(name: string) {
    if (!session) return page(name, line(t('kiosk.page.offline', { name })));
    if (!session.remote) return page(name, line(t('kiosk.remoteOff')));
    if (opening) return page(name, line(t('kiosk.page.opening', { name })));
    const free = session.presentationId === null;
    // The boxes again after the kiosk refused the digits typed, empty, with what went wrong.
    if (free && !code && (!typed || failed)) {
      const retype = (digits: string) => {
        setFailed(false);
        setTyped(digits);
      };
      return page(name, <div className="space-y-5">{line(t(failed ? 'guest.wrongCode' : 'guest.typeCode'))}<CodeBoxes label={t('guest.code')} wrong={failed ? 1 : 0} onComplete={retype} /></div>);
    }
    if (free && (codeGood === false || failed)) return page(name, line(t('kiosk.page.scanAgain')));
    if (free && codeGood === null) return page(name, <div className="loading-line px-4 py-4 text-stone-400">{loadingText()}</div>);
    if (free || changing) {
      return page(
        name,
        <>
          {failed && <p className="text-sm text-center text-red-500 mb-4">{t('kiosk.page.scanAgain')}</p>}
          <KioskChoice onChoose={choose} />
        </>,
      );
    }
    return page(
      name,
      <div className="space-y-4">
        {line(t('kiosk.page.shows', { presentation: session.presentationName }))}
        <AppButton variant="primary" filled className="w-full" onClick={() => navigate({ page: 'presentation', id: session.presentationId!, remote: true, session: session.id })}>
          {t('remote.takeControl')}
        </AppButton>
        <AppButton variant="secondary" className="w-full" onClick={() => setChanging(true)}>
          {t('kiosk.page.change')}
        </AppButton>
        <AppButton variant="danger" className="w-full" onClick={() => void end(session, name)}>
          {t('kiosk.page.end')}
        </AppButton>
      </div>,
    );
  }
}
