import { useEffect, useState, type ReactNode } from 'react';
import type { GuestEntry, GuestKiosk as GuestKioskState, GuestPlanned } from '@gp/core';
import { api, type ApiResult } from '../../auth/api.ts';
import { t } from '../../i18n.ts';
import { AppButton } from '../../ui/AppButton.tsx';
import { CodeBoxes } from '../../ui/CodeBoxes.tsx';
import { PageContainer, PageHeader } from '../../ui/PageContainer.tsx';
import { loadingText } from '../../ui/playful.ts';

// A kiosk's page for a phone with no account (spec 04 §13; docs/kiosk.md "Without an account"): what is planned in
// the kiosk's room now, one large button from the free kiosk's QR code, or the digits on its screen from the printed
// QR code; nothing planned, or the kiosk for members only, and it offers the sign-in. It opens no database: once in,
// the guest's controller does (GuestBoot.tsx).

/** What the page shows: the kiosk as the server answered, or why there is no answer. */
type Found = GuestKioskState | 'gone' | 'failed';

function useGuestKiosk(id: string): Found | null {
  const [found, setFound] = useState<Found | null>(null);
  useEffect(() => {
    void api<GuestKioskState>('GET', `/api/guest/${encodeURIComponent(id)}`).then(
      (r) => setFound(r.status === 404 ? 'gone' : r.error ? 'failed' : r.body),
      () => setFound('failed'),
    );
  }, [id]);
  return found;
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
  const found = useGuestKiosk(id);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [wrong, setWrong] = useState(0); // a new key empties the boxes after a wrong code
  const presenting = typeof found === 'object' && found?.state === 'presenting' && !!found.planned;

  // At a presenting kiosk the printed QR code's page asks it for digits (LIVE-R66): the kiosk shows them for a minute.
  const askDigits = () => {
    setError(null);
    void api('POST', `/api/guest/${encodeURIComponent(id)}/digits`).then(
      (r) => r.error && setError(refusal(r, true)),
      () => setError(t('kiosk.page.failed')),
    );
  };
  useEffect(() => {
    if (presenting && ask) askDigits();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, as the kiosk is known to present; `askDigits` is drawn anew each time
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

  const page = (title: string, body: ReactNode) => (
    <PageContainer maxWidthClass="max-w-md">
      <PageHeader title={title} />
      <div className="space-y-5" data-testid="guest-page">
        {body}
      </div>
    </PageContainer>
  );
  const line = (text: string) => (
    <p className="text-[17px] text-center text-stone-600 dark:text-stone-300 pt-10 pb-2 text-balance" data-testid="guest-state">
      {text}
    </p>
  );
  const signIn = (
    <AppButton variant="secondary" className="w-full" onClick={onSignIn}>
      {t('auth.signIn')}
    </AppButton>
  );
  const shownError = error && (
    <p className="text-sm text-center text-red-500" data-testid="guest-error">
      {error}
    </p>
  );

  if (found === null) return page(t('kiosk.page.title'), <div className="loading-line px-4 py-4 text-stone-400">{loadingText()}</div>);
  if (found === 'gone') return page(t('kiosk.page.title'), line(t('kiosk.page.gone')));
  if (found === 'failed') return page(t('kiosk.page.title'), line(t('kiosk.page.failed')));
  // For members only: Styrning utan konto off, Aldrig, or no room (LIVE-R63).
  if (found.state === 'off') return page(t('kiosk.page.title'), <>{line(t('guest.signInToPresent'))}{signIn}</>);
  if (found.state === 'offline') return page(found.name, line(t('kiosk.page.offline', { name: found.name })));
  if (!found.planned) return page(found.name, <>{line(t('guest.nothing'))}{signIn}</>);
  // The free kiosk's QR code: one large button, the event's name and time (LIVE-R65).
  if (found.state === 'free' && code) {
    return page(
      found.name,
      <>
        <PlannedButton planned={found.planned} busy={busy} onClick={() => void enter('open', { code, presentationId: found.planned!.presentationId }, false)} />
        {shownError}
      </>,
    );
  }
  // The printed QR code: the digits on the screen, under a free kiosk's QR code or in a presenting one's corner.
  return page(
    found.name,
    <>
      {line(t('guest.typeCode'))}
      <CodeBoxes key={wrong} lengths={[6]} label={t('guest.code')} onComplete={(digits) => void enter('claim', { digits }, true)} />
      {shownError}
      {found.state === 'presenting' && (
        <AppButton variant="secondary" className="w-full" onClick={askDigits}>
          {t('guest.newCode')}
        </AppButton>
      )}
    </>,
  );
}

/** The planned presentation's button: the event's name, and its time if it has one. */
function PlannedButton({ planned, busy, onClick }: { planned: GuestPlanned; busy: boolean; onClick: () => void }) {
  return (
    <AppButton variant="primary" filled className="w-full py-5! justify-center" loading={busy} onClick={onClick} data-testid="guest-open">
      <span className="flex flex-col items-center gap-1">
        <span className="text-[19px] font-semibold">{planned.title || planned.presentationName}</span>
        {planned.time && <span className="text-[15px] opacity-80">{t('guest.at', { time: planned.time })}</span>}
      </span>
    </AppButton>
  );
}
