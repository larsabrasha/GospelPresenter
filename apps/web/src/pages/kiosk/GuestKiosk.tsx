import { useEffect, useState, type ReactNode } from 'react';
import type { GuestEntry, GuestKiosk as GuestKioskState, GuestPlanned } from '@gp/core';
import { api, type ApiResult } from '../../auth/api.ts';
import { t } from '../../i18n.ts';
import { AppButton } from '../../ui/AppButton.tsx';
import { CodeBoxes } from '../../ui/CodeBoxes.tsx';
import { ScreenIcon } from '../../ui/icons.tsx';
import { loadingText } from '../../ui/playful.ts';

// A kiosk's page for a phone with no account (spec 04 §13; docs/kiosk.md "Without an account"): what is planned in
// the kiosk's room now, one large button from the free kiosk's QR code, or the digits on its screen from the printed
// QR code; nothing planned, or the kiosk for members only, and it offers the sign-in. It opens no database: once in,
// the guest's controller does (GuestBoot.tsx).

/** What the page shows: the kiosk as the server answered, or why there is no answer. */
type Found = GuestKioskState | 'gone' | 'failed';

/** The kiosk as read once, and when: what is planned "starts soon" against that time, not a clock read in render. */
function useGuestKiosk(id: string): { found: Found | null; at: number } {
  const [read, setRead] = useState<{ found: Found | null; at: number }>({ found: null, at: 0 });
  useEffect(() => {
    void api<GuestKioskState>('GET', `/api/guest/${encodeURIComponent(id)}`).then(
      (r) => setRead({ found: r.status === 404 ? 'gone' : r.error ? 'failed' : r.body, at: Date.now() }),
      () => setRead({ found: 'failed', at: Date.now() }),
    );
  }, [id]);
  return read;
}

/** The line a refusal shows: too many tries (LIVE-R67), a wrong code (LIVE-R66), or scan again. */
function refusal(r: ApiResult<unknown>, digits: boolean): string {
  if (r.error === 'too-many-attempts') return t('guest.tooMany');
  if (r.error === 'code-invalid') return digits ? t('guest.wrongCode') : t('kiosk.page.scanAgain');
  if (r.error === 'nothing-planned') return t('guest.nothing');
  return t('kiosk.page.failed');
}

/**
 * `ask`: at a presenting kiosk, ask it for digits at once, as a scan of the printed QR code does; not when the phone
 * came back here having lost its key, when Visa en ny kod does.
 */
export function GuestKiosk({ id, code, ask, onEnter, onSignIn }: { id: string; code: string | null; ask: boolean; onEnter: (entry: GuestEntry) => void; onSignIn: () => void }) {
  const { found, at } = useGuestKiosk(id);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [wrong, setWrong] = useState(0); // a new key empties the boxes after a wrong code
  const presenting = typeof found === 'object' && found?.state === 'presenting' && !!found.planned;

  // At a presenting kiosk the printed QR code's page asks it for digits (LIVE-R66): the kiosk shows them for a minute.
  const requestDigits = () =>
    void api('POST', `/api/guest/${encodeURIComponent(id)}/digits`).then(
      (r) => r.error && setError(refusal(r, true)),
      () => setError(t('kiosk.page.failed')),
    );
  // Ser du inga siffror? clears the last refusal first; the first ask has none to clear.
  const askDigits = () => {
    setError(null);
    requestDigits();
  };
  useEffect(() => {
    if (presenting && ask) requestDigits();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, as the kiosk is known to present; `requestDigits` is drawn anew each time
  }, [presenting, ask]);

  const enter = async (path: string, body: unknown, digits: boolean) => {
    setBusy(true);
    setError(null);
    const r = await api<GuestEntry>('POST', `/api/guest/${encodeURIComponent(id)}/${path}`, body).catch(() => null);
    setBusy(false);
    if (r && !r.error) return onEnter(r.body);
    setError(r ? refusal(r, digits) : t('kiosk.page.failed'));
    if (digits) setWrong((n) => n + 1);
  };

  const signIn = { label: t('auth.signIn'), onClick: onSignIn };
  const shownError = error && (
    <p className="text-sm text-center text-red-500 mt-3" data-testid="guest-error">
      {error}
    </p>
  );

  if (found === null) return <div className="loading-line px-4 py-4 text-stone-400">{loadingText()}</div>;
  if (found === 'gone') return <GuestSheet name={t('kiosk.page.title')} say={t('kiosk.page.gone')} />;
  if (found === 'failed') return <GuestSheet name={t('kiosk.page.title')} say={t('kiosk.page.failed')} />;
  // For members only: Styrning utan konto off, Aldrig, or no room (LIVE-R63); signing in is all there is.
  if (found.state === 'off') return <GuestSheet name={t('kiosk.page.title')} say={t('guest.membersOnly')} foot={<SignInFoot onClick={onSignIn} />} />;
  if (found.state === 'offline') return <GuestSheet name={found.name} pill={{ text: t('guest.offline'), tone: 'idle' }} say={t('kiosk.page.offline', { name: found.name })} signIn={signIn} />;
  if (!found.planned) return <GuestSheet name={found.name} pill={{ text: t('guest.idle'), tone: 'idle' }} say={t('guest.nothing')} foot={<SignInFoot onClick={onSignIn} more />} />;
  const planned = found.planned;
  const pill: Pill =
    found.state === 'presenting' ? { text: t('guest.shown'), tone: 'shown' } : planned.startsAt > at ? { text: t('guest.soon'), tone: 'shown' } : { text: t('guest.on'), tone: 'on' };
  // The free kiosk's QR code: one large button at the foot, the event above it (LIVE-R65).
  if (found.state === 'free' && code) {
    return (
      <GuestSheet
        name={found.name}
        pill={pill}
        planned={planned}
        say={t('guest.opens', { name: found.name })}
        signIn={signIn}
        foot={
          <>
            {shownError}
            <AppButton variant="primary" className={BIG} loading={busy} onClick={() => void enter('open', { code, presentationId: planned.presentationId }, false)} data-testid="guest-open">
              {t('guest.control')}
            </AppButton>
          </>
        }
      />
    );
  }
  // The printed QR code: the digits on the screen, under a free kiosk's QR code or in a presenting one's corner.
  return (
    <GuestSheet
      name={found.name}
      pill={pill}
      planned={planned}
      say={t('guest.typeDigits', { name: found.name })}
      signIn={signIn}
      foot={
        found.state === 'presenting' && (
          <AppButton variant="plain" className={LINK} onClick={askDigits}>
            {t('guest.newCode')}
          </AppButton>
        )
      }
    >
      <div className="mt-5">
        <CodeBoxes key={wrong} label={t('guest.code')} wrong={wrong} onComplete={(digits) => void enter('claim', { digits }, true)} />
      </div>
      {shownError}
    </GuestSheet>
  );
}

const BIG = 'w-full h-13! touch:h-13! rounded-2xl! text-[17px] font-semibold';
const LINK = 'w-full text-center text-[15px] text-sky-600 dark:text-sky-400 cursor-pointer py-2';

/**
 * The guest page as iOS's sheets for pairing a device are (Lars, 2026-12-16): the kiosk's icon, its name and what it
 * does now; the event in a card; one sentence; and at the foot the one thing to do. Logga in waits in the top corner,
 * out of a stranger's way, where it is not the page's only way on.
 */
function GuestSheet({ name, pill, planned, say, signIn, foot, children }: { name: string; pill?: Pill; planned?: GuestPlanned; say: string; signIn?: { label: string; onClick: () => void }; foot?: ReactNode; children?: ReactNode }) {
  const live = !!pill && pill.tone !== 'idle';
  return (
    <div className="p-safe min-h-dvh flex">
      <div className="flex-1 flex flex-col w-full max-w-md mx-auto px-5 pt-2 pb-6" data-testid="guest-page">
        <div className="h-11 flex items-center justify-end">
          {signIn && (
            <AppButton variant="plain" className="text-[17px] text-sky-600 dark:text-sky-400 cursor-pointer px-1" onClick={signIn.onClick}>
              {signIn.label}
            </AppButton>
          )}
        </div>
        <div className="flex flex-col items-center text-center mt-4">
          <div className={`size-18 rounded-[18px] flex items-center justify-center ${live ? 'bg-sky-500/12 text-sky-600 dark:bg-sky-400/15 dark:text-sky-300' : 'bg-stone-200 text-stone-500 dark:bg-stone-700 dark:text-stone-300'}`}>
            <ScreenIcon className="size-10" />
          </div>
          <h1 className="text-[26px] font-semibold mt-3 leading-tight">{name}</h1>
          {pill && <PillLabel pill={pill} />}
        </div>
        {planned && <PlannedCard planned={planned} />}
        <p className="text-[15px] leading-snug text-center text-stone-600 dark:text-stone-300 mt-4 text-balance" data-testid="guest-state">
          {say}
        </p>
        {children}
        <div className="flex-1 min-h-8" />
        {foot}
      </div>
    </div>
  );
}

/** What the kiosk does now, under its name: on (green), shown or soon (sky), or nothing (grey). */
interface Pill {
  text: string;
  tone: 'on' | 'shown' | 'idle';
}

const PILL_TONE: Record<Pill['tone'], string> = {
  on: 'bg-green-500/15 text-green-700 dark:text-green-300',
  shown: 'bg-sky-500/12 text-sky-700 dark:bg-sky-400/15 dark:text-sky-300',
  idle: 'bg-stone-200 text-stone-600 dark:bg-stone-700 dark:text-stone-300',
};

function PillLabel({ pill }: { pill: Pill }) {
  return <span className={`mt-1.5 px-2.5 py-0.5 rounded-full text-[13px] font-semibold ${PILL_TONE[pill.tone]}`} data-testid="guest-pill">{pill.text}</span>;
}

/** The event planned here: its name, and its time, with the end when it has one. */
function PlannedCard({ planned }: { planned: GuestPlanned }) {
  const time = planned.time && (planned.endTime ? `${planned.time.slice(0, 5)}–${planned.endTime.slice(0, 5)}` : planned.time.slice(0, 5));
  return (
    <div className="bg-sheet-cell rounded-2xl px-4 py-4 mt-6 text-center">
      <div className="text-[19px] font-semibold leading-snug">{planned.title || planned.presentationName}</div>
      {time && <div className="text-[15px] text-stone-500 dark:text-stone-400 tabular-nums">{time}</div>}
    </div>
  );
}

/** Logga in where it is all there is: the foot's button, and with `more` what an account gives. */
function SignInFoot({ onClick, more }: { onClick: () => void; more?: boolean }) {
  return (
    <>
      <AppButton variant="secondary" className={BIG} onClick={onClick}>
        {t('auth.signIn')}
      </AppButton>
      {more && <p className="text-sm text-center text-stone-500 dark:text-stone-400 mt-3">{t('guest.signInMore')}</p>}
    </>
  );
}
