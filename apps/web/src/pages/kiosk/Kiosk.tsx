import { useEffect, useState } from 'react';
import type { KioskMe, Me } from '@gp/core';
import { api } from '../../auth/api.ts';
import { forgetSession, updateMe } from '../../auth/session.ts';
import { useDb, useDbStatus } from '../../db/react.tsx';
import { t } from '../../i18n.ts';
import { useKioskCodes, useKioskCommands, useTakeDigits } from '../../live/kiosk.ts';
import { useKioskUpdate } from '../../live/kioskUpdate.ts';
import type { LiveChannel } from '../../live/live.ts';
import { useLiveOwner } from '../../live/owner.ts';
import { usePresentedFiles } from '../../live/presentedFiles.ts';
import type { Playback } from '../../live/playback.ts';
import type { Player } from '../../live/player.ts';
import { useLiveSessions, type LiveLink } from '../../live/remote.ts';
import { useLivePointer } from '../../live/useLive.ts';
import { QrCode } from '../../ui/QrCode.tsx';
import { SlideView } from '../../ui/SlideView.tsx';
import { useWakeLock } from '../../ui/useWakeLock.ts';
import { Waiting } from '../Display.tsx';
import { PlayerTap, PlayingVideo, useOutputSlide } from '../Output.tsx';

// A kiosk added to its organisation (spec 04 §11): free, it shows the QR code a member's phone scans; presenting, the
// slide as an output window draws it, with the audio and video playing here, the only output. The cursor is hidden and
// nothing on the page answers a key (the desktop app swallows them, docs/kiosk.md "No way out in the app").

/** The page a member's phone opens from the QR code (LIVE-R54). */
function kioskUrl(kioskId: string, code: string): string {
  return `${location.origin}/kiosk/${encodeURIComponent(kioskId)}?${new URLSearchParams({ code })}`;
}

/** Six digits in three pairs, as every code is shown (12 34 56). */
const inPairs = (digits: string) => digits.replace(/(\d\d)(?=\d)/g, '$1 ');

/**
 * The slide, black included; never the QR code over it (LIVE-R54). Over it, small in a corner, the digits a guest
 * asked for to take over (LIVE-R66), black or not.
 */
function KioskSlide({ live, player, takeDigits }: { live: LiveChannel; player: Player; takeDigits: string | null }) {
  const { pointer, shown, overlay } = useOutputSlide(live);
  return (
    <div className="fixed inset-0 bg-black" data-testid="kiosk-slide">
      <SlideView slide={shown?.slide ?? null} theme={shown?.theme} label={false} overlay={overlay} black={pointer.black} video={<PlayingVideo player={player} />} />
      <PlayerTap player={player} />
      {takeDigits && (
        <div className="fixed bottom-[2vw] right-[2vw] rounded-lg bg-black/75 px-[1.2vw] py-[0.6vw] text-white text-[2.2vw] leading-none font-bold font-mono tracking-wider" data-testid="kiosk-take-digits">
          {inPairs(takeDigits)}
        </div>
      )}
    </div>
  );
}

/** Free: the QR code and "Skanna för att presentera", or under the policy Aldrig the line that says it is off (LIVE-R57). */
function KioskFree({ me, code, digits, remoteOff }: { me: Me; code: string | null; digits: string | null; remoteOff: boolean }) {
  return (
    <Waiting testId="kiosk-free">
      {remoteOff ? (
        <div className="text-stone-300 text-[3vw] text-center max-w-5xl leading-snug" data-testid="kiosk-remote-off">
          {t('kiosk.remoteOff')}
        </div>
      ) : (
        code && (
          <>
            <QrCode value={kioskUrl(me.userId, code)} label={t('kiosk.scan')} size={Math.round(Math.min(innerWidth, innerHeight) * 0.45)} />
            <div className="text-[3.5vw] font-semibold">{t('kiosk.scan')}</div>
            {/* The six digits for a hand-over typed under Visning (LIVE-R61, R62), smaller than the add screen's. */}
            {digits && (
              <div className="flex flex-col items-center gap-[0.5vw]">
                <div className="text-[4vw] leading-none font-bold tracking-[0.3em] font-mono" data-testid="kiosk-digits">
                  {digits}
                </div>
                <div className="text-stone-500 text-[1.6vw]">{t('kiosk.digits')}</div>
              </div>
            )}
          </>
        )
      )}
      <div className="text-stone-500 text-[2vw]" data-testid="kiosk-name">
        {me.name}
      </div>
    </Waiting>
  );
}

/** Koppla från (AUTH-R21): the token answers 401, and the kiosk goes back to Anslut till Gospel Presenter. */
function useDisconnected() {
  const status = useDbStatus();
  useEffect(() => {
    if (status?.authError !== 'unauthenticated') return;
    forgetSession();
    location.reload();
  }, [status?.authError]);
}

/** How often a free kiosk reads its name again, as an Admin may have renamed it under Enheter (spec 04 LIVE-R73). */
const NAME_CHECK_MS = 60_000;

/**
 * The kiosk's name: read once as it was added, and again every NAME_CHECK_MS while free, so a rename shows on its
 * screen and in the sessions it reports; kept in the stored session for the next start. A failed read changes nothing.
 */
function useKioskName(me: Me, free: boolean): string {
  const [name, setName] = useState(me.name);
  useEffect(() => {
    if (!free) return;
    const read = async () => {
      const r = await api<KioskMe>('GET', '/api/kiosk/me').catch(() => null);
      if (!r || r.error || r.body.name === name) return;
      updateMe({ ...me, name: r.body.name });
      setName(r.body.name);
    };
    const timer = setInterval(() => void read(), NAME_CHECK_MS);
    return () => clearInterval(timer);
  }, [me, free, name]);
  return name;
}

/** Starta om (LIVE-R59): the desktop app starts again; anywhere else the page loads again. */
function restartApp() {
  if (window.gpDesktop?.restartKiosk) window.gpDesktop.restartKiosk();
  else location.reload();
}

export function Kiosk({ me, live, link, sessionId, playback, player }: { me: Me; live: LiveChannel; link: LiveLink; sessionId: string; playback: Playback; player: Player }) {
  const db = useDb();
  const free = useLivePointer(live).presentationId === null;
  const { code, digits, shown, hashes, allDigits } = useKioskCodes(free);
  useKioskUpdate(free);
  const name = useKioskName(me, free);
  useLiveOwner(live, link, db, sessionId, playback, name, hashes, allDigits);
  const takeDigits = useTakeDigits(link, sessionId);
  // The presentation opened from a phone fetched whole here, as Starta presentation does: else its pictures stay thumbnails.
  usePresentedFiles(live, db);
  useKioskCommands(live, link, sessionId, shown, restartApp);
  useDisconnected();
  useWakeLock();
  // The kiosk's own session as the server sees it: remote off only under the policy Aldrig (LIVE-R57).
  const remoteOff = useLiveSessions(link).sessions.find((s) => s.id === sessionId)?.remote === false;
  return <div className="cursor-none">{free ? <KioskFree me={{ ...me, name }} code={code} digits={digits} remoteOff={remoteOff} /> : <KioskSlide live={live} player={player} takeDigits={takeDigits} />}</div>;
}
