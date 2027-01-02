import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App, OutputApp } from './App.tsx';
import { SIGN_IN_RETURN, storedSession, workerSession } from './auth/session.ts';
import { Boot, REPAIR_KEY } from './Boot.tsx';
import { CrashGuard, errorMessage, Stopped } from './Stopped.tsx';
import { Starting } from './pages/AuthCard.tsx';
import { reportClientError } from './clientErrors.ts';
import { sendKeptOnContact } from './errorQueue.ts';
import { watchSync } from './syncWatch.ts';
import { keepApp } from './keepApp.ts';
import { installLeaving, saveNow } from './leaving.ts';
import { installNewBuild } from './newBuild.ts';
import { holdNewFeatures, holdWhilePresenting, installNewFeatures, newFeaturesOf } from './newFeatures.ts';
import { installAppUpdate } from './appUpdate.ts';
import { isHostWindow } from './hostWindow.ts';
import { Db } from './db/db.ts';
import { DbProvider, ReaderProvider } from './db/react.tsx';
import { SharedReader, shareChannelName } from './db/share.ts';
import { playVideosOf } from './db/videoFolders.ts';
import { socketProtocols } from '@gp/sync/client';
import { LiveChannel } from './live/live.ts';
import { OutputPlayback, Playback, playedFromVideo } from './live/playback.ts';
import { Player } from './live/player.ts';
import { LiveLink } from './live/remote.ts';
import { windowSessionId } from './live/sessionIds.ts';
import { Display } from './pages/Display.tsx';
import { startKiosk } from './pages/kiosk/KioskBoot.tsx';
import { startGuest } from './pages/kiosk/GuestBoot.tsx';
import { guestHere } from './auth/guest.ts';
import { Watch } from './pages/Watch.tsx';
import { ConfirmEmail } from './pages/ConfirmEmail.tsx';
import { OTHER_SERVER } from './pages/DesktopStart.tsx';
import { OAuthAllow } from './pages/OAuthAllow.tsx';
import { browserLanguage, deviceLanguage, installLanguage } from './i18n.ts';
import { DEMO, demoNeedsContent, demoRoute, demoStored, dropOldDemos } from './demo/demo.ts';
import { currentRoute, installLinkHandler, NAVIGATED } from './ui/router.ts';
import { installTrail } from './report/trail.ts';
import { installFocusFrom } from './ui/focusFrom.ts';
import { installTheme } from './ui/theme.ts';
import { installTooltips } from './ui/tooltips.ts';
import './fonts.css';
import './app.css';

installTheme();
// The app's own tooltips in place of the browser's, from every element's `title` (ui/tooltips.ts).
installTooltips();
// Whether Tab or a press moved the focus, for the ring on a slide and what ↵ shows (ui/focusFrom.ts).
installFocusFrom();
// The desktop app on a Mac: the page's bar is the window's title bar (app.css `.mac-frame`).
if (window.gpDesktop?.macFrame) document.documentElement.classList.add('mac-frame');
// The desktop app behaves as a native app: nothing selects but what a native app lets you select (app.css `.native`).
if (window.gpDesktop) document.documentElement.classList.add('native');
// iOS zooms into a field whose text is under 16 px when it gets focus, and the page stays zoomed. A largest scale of 1
// stops that; Safari still lets a pinch zoom. Only on iOS: Android never zooms on focus, and there it would stop the pinch.
// An iPad says Macintosh, but has a touch screen.
if (/iPhone|iPad/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)) {
  const viewport = document.querySelector('meta[name=viewport]');
  viewport?.setAttribute('content', `${viewport.getAttribute('content')}, maximum-scale=1`);
}
// The keyboard makes the page shorter (the phone app, docs/phone-app.md; Android's browser): the field being typed in
// comes back into view in the box that scrolls it, rather than staying under the keyboard.
addEventListener('resize', () => {
  const field = document.activeElement;
  if (field instanceof HTMLElement && field.matches('input, textarea, select, [contenteditable]')) field.scrollIntoView({ block: 'nearest' });
});
// How wide a scrollbar is beside the content, for a column that keeps the same margin whatever it is (app.css
// `--beside-scrollbar`).
const probe = document.createElement('div');
probe.style.cssText = 'position:absolute;top:-100px;width:50px;height:50px;overflow:scroll';
document.body.append(probe);
document.documentElement.style.setProperty('--scrollbar', `${probe.offsetWidth - probe.clientWidth}px`);
probe.remove();
const root = createRoot(document.getElementById('root')!);
installLinkHandler();
// The demo (docs/demo.md) opens the app's pages only, signed in as its own visitor, in the language they chose there or
// their browser's.
if (DEMO) installLanguage(deviceLanguage());
const route = DEMO ? demoRoute() : currentRoute();
// A public output's viewer and a screen choose nothing: they follow their browser's language.
if (!DEMO) installLanguage(route.page === 'watch' || route.page === 'display' ? browserLanguage() : undefined);
const stored = DEMO ? demoStored() : storedSession();
// Which new features are on here, before anything is drawn (newFeatures.ts). The demo has no server to ask.
if (!DEMO) installNewFeatures(newFeaturesOf(route, stored, route.page === 'kiosk' && guestHere(route.id)));
// A server's "Annan server…" asks for the address on this computer's start, also when its own window never signed out.
const otherServer = isHostWindow() && location.hash === OTHER_SERVER;
// A public output's viewer is anyone's phone, and a screen is a TV: neither gets a copy of the app. Nor does the demo,
// whose service worker would be the website's.
if (route.page !== 'watch' && route.page !== 'display' && !DEMO) keepApp();

// The desktop app in kiosk mode (docs/kiosk.md): one screen, whatever the address.
if (window.gpDesktop?.kiosk) await startKiosk(root, stored);
else if (route.page === 'watch') {
  // A public output (spec 04 §6): anyone with the code, signed in or not; no database.
  root.render(
    <StrictMode>
      <Watch code={route.code} />
    </StrictMode>,
  );
} else if (route.page === 'display') {
  // A paired screen (spec 04 §5): anonymous, no database.
  root.render(
    <StrictMode>
      <Display id={route.id} name={route.name} token={route.token} />
    </StrictMode>,
  );
} else if (route.page === 'confirmEmail') {
  // A link that confirms an address: it works signed in or not, on any device, and opens no database.
  root.render(
    <StrictMode>
      <ConfirmEmail token={route.token} />
    </StrictMode>,
  );
} else if (route.page === 'oauthAllow' && stored) {
  // An assistant asks to use the app through MCP: signed in, the question; it opens no database.
  root.render(
    <StrictMode>
      <OAuthAllow query={route.query} />
    </StrictMode>,
  );
} else if (route.page === 'output') {
  // The output opens no database: it reads the operator window's, which works
  // whether that one is on OPFS or only in memory. Signed out, it stays black.
  if (stored) {
    const session = workerSession(stored);
    const live = new LiveChannel(session.orgId, 'output');
    holdWhilePresenting(live);
    const reader = new SharedReader(shareChannelName(session));
    playVideosOf(session);
    // Made before anything renders, so the presenting window's answer to the hello finds it listening.
    const player = new Player(reader);
    const playback = new OutputPlayback(live, live.id, player, live);
    root.render(
      <StrictMode>
        <ReaderProvider reader={reader}>
          <OutputApp live={live} playback={playback} player={player} />
        </ReaderProvider>
      </StrictMode>,
    );
  } else root.render(<div className="fixed inset-0 bg-black cursor-none" data-testid="output" />);
} else if (stored && route.page === 'kiosk' && guestHere(route.id)) {
  // A member of another organisation at a kiosk that takes guests (KioskControl.tsx): a guest; Logga in is their own app.
  startGuest(root, route.id, route.code, () => location.assign('/'));
} else if (stored && !otherServer && route.page !== 'invite' && route.page !== 'signedIn' && !sessionStorage.getItem(REPAIR_KEY)) {
  // Signed in: straight into the local database, with or without a network. A start that fails, or waits on the
  // database for long, says so with a way out rather than staying blank: a reload can wait some seconds for the
  // page before to let go of the database file.
  const session = workerSession(stored);
  // Until the live channel says whether this window was presenting when it was loaded again.
  const opened = holdNewFeatures();
  // The steps a bug report carries (docs/bug-reports.md), from the start.
  installTrail(NAVIGATED);
  const db = new Db();
  const waiting = setTimeout(() => root.render(<Starting />), 1000);
  const slow = setTimeout(() => root.render(<Stopped why={{ kind: 'slow' }} />), 10_000);
  const contact = sendKeptOnContact();
  db.onStatus((s) => contact(s.connected));
  try {
    if (DEMO) await dropOldDemos();
    await db.open(session);
    if (!DEMO) watchSync(() => db.status());
    if (DEMO) {
      // A database in memory (no OPFS, as in Safari's private browsing) starts empty each time: its content again too.
      const kept = (await db.status()).storage === 'opfs';
      if (!kept || demoNeedsContent()) await (await import('./demo/demoContent.ts')).addDemoContent(db, kept);
    }
    // One live channel per window, for the window's lifetime.
    const live = new LiveChannel(session.orgId, 'operator');
    holdWhilePresenting(live);
    opened();
    // The session's audio and video, wherever they play, for the window's lifetime (playback.ts).
    const playback = new Playback(live, new Player(db), live.restoredVideo && playedFromVideo(live.restoredVideo));
    // The organisation's live sessions, and this window's own (spec 04 §2); the demo's own only.
    const link = new LiveLink(DEMO ? null : socketProtocols({ token: session.token, device: session.device }));
    // A newer build on the server is taken after the next move to another page, unless this machine presents. The
    // demo's reload takes it: it has no service worker keeping the old one.
    if (!DEMO) installNewBuild(() => live.pointer.presentationId !== null, async () => (await saveNow()) && db.settled());
    installLeaving(db);
    // A newer desktop app the same: never offered while this window presents, nor on the host while any device does,
    // as the host's restart closes their connections (its main process asks every organisation again).
    installAppUpdate(
      () => live.pointer.presentationId !== null || (isHostWindow() && link.sessions.length > 0),
      (fn) => {
        const offs = [live.subscribe(fn), link.subscribe(fn)];
        return () => offs.forEach((off) => off());
      },
    );
    root.render(
      <StrictMode>
        <CrashGuard>
          <DbProvider db={db}>
            <App me={stored.me} live={live} link={link} sessionId={windowSessionId()} playback={playback} />
          </DbProvider>
        </CrashGuard>
      </StrictMode>,
    );
  } catch (e) {
    reportClientError(e); // a database that would not open, most often: seen from the server too (docs/cloudflare.md, "Logs")
    root.render(<Stopped why={{ kind: 'failed', error: errorMessage(e) }} />);
  } finally {
    clearTimeout(waiting);
    clearTimeout(slow);
  }
} else {
  // An assistant's question, or a kiosk's QR code, to someone signed out: they sign in, and Boot comes back to it.
  const signIn = () => {
    if (route.page === 'oauthAllow' || route.page === 'kiosk' || route.page === 'kioskAdd') sessionStorage.setItem(SIGN_IN_RETURN, location.pathname + location.search);
    root.render(
      <StrictMode>
        <Boot boot={otherServer ? { otherServer } : route.page === 'invite' ? { invite: route.token } : route.page === 'signedIn' ? { signedIn: true } : { error: route.page === 'signIn' ? route.error : null }} />
      </StrictMode>,
    );
  };
  // A kiosk's QR code to a phone with no account: what is planned there now, or the sign-in (spec 04 §13).
  if (route.page === 'kiosk' && !sessionStorage.getItem(REPAIR_KEY)) startGuest(root, route.id, route.code, signIn);
  else signIn();
}
