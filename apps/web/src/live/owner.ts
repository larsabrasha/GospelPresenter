import { useEffect, useRef } from 'react';
import { customPageText, fitTranslations, toCanvas, toPublicSlide, type LiveVideoState, type Canvas, type LiveOwnState, type LivePointer, type LiveSessionInfo, type PublicSlide } from '@gp/core';
import { deviceName } from '../auth/session.ts';
import { followItemOverlay } from '@gp/core/core';
import { listDisplays } from '../db/queries.ts';
import type { ReadDb } from '../db/share.ts';
import { itemOverlays, liveSlide, liveTargets, slideTranslations } from '../db/views.ts';
import type { LiveChannel } from './live.ts';
import type { Playback, PlaybackVideo } from './playback.ts';
import type { VideoControl } from './video.ts';
import { rememberOwned, remoteAllowed, type LiveLink } from './remote.ts';

/** Fired when "Tillåt fjärrstyrning" or the chosen outputs change in this window. */
export const REMOTE_CHANGED = 'gp:remote-changed';

export function setRemoteAllowed(on: boolean) {
  try {
    sessionStorage.setItem('gp.remote', on ? '1' : '0');
  } catch {
    // no storage: the toggle lasts for this page only
  }
  dispatchEvent(new Event(REMOTE_CHANGED));
}

// The public outputs this window sends to. Kept for the window, so the next
// presentation sends to the same ones (spec 04 "Saved output configuration").
let chosen: string[] = (() => {
  try {
    return JSON.parse(sessionStorage.getItem('gp.outputs') ?? '[]') as string[];
  } catch {
    return [];
  }
})();
/**
 * Outputs to take over from another session ("Ta över", LIVE-R23). Asked for
 * in every report until the server's list shows them as this session's, so
 * a report lost to a reconnect does not lose the choice.
 */
let takeOver: string[] = [];

export function pendingTakeOver(): string[] {
  return takeOver;
}

/** Forgets the takeovers the server has done: those outputs are this session's now. */
export function settleTakeOver(sessions: LiveSessionInfo[], sessionId: string) {
  const bound = new Set(sessions.find((s) => s.id === sessionId)?.outputs.map((o) => o.id) ?? []);
  takeOver = takeOver.filter((id) => !bound.has(id));
}

export function chosenOutputs(): string[] {
  return chosen;
}

/** Switches an output on or off for this window; `take` takes it from the session that sends to it now. */
export function setOutput(id: string, on: boolean, take = false) {
  chosen = on ? [...new Set([...chosen, id])] : chosen.filter((x) => x !== id);
  if (on && take) takeOver = [...new Set([...takeOver, id])];
  if (!on) takeOver = takeOver.filter((x) => x !== id);
  try {
    sessionStorage.setItem('gp.outputs', JSON.stringify(chosen));
  } catch {
    // no storage: the choice lasts for this page only
  }
  dispatchEvent(new Event(REMOTE_CHANGED));
}

/**
 * Screens this window saw online or paired, so a screen that is switched on
 * the moment it is paired is not taken for one that went away.
 */
const seen = new Set<string>();

/**
 * The chosen screens that went away: a saved screen whose page closed
 * (LIVE-A20), a temporary screen that is no longer paired. Only one seen
 * online or paired before, so a choice the server has not caught up with
 * yet stays.
 */
function goneScreens(link: Pick<LiveLink, 'online' | 'screens'>, savedScreens: Set<string>): string[] {
  const here = new Set([...link.online.filter((id) => savedScreens.has(id)), ...link.screens.map((x) => x.id)]);
  const gone = chosen.filter((id) => seen.has(id) && !here.has(id));
  for (const id of here) seen.add(id);
  for (const id of gone) seen.delete(id);
  return gone;
}

/** The chosen outputs another session sends to, which this one did not ask to take over. */
export function refusedOutputs(sessions: LiveSessionInfo[], sessionId: string): string[] {
  const elsewhere = new Set(sessions.filter((s) => s.id !== sessionId).flatMap((s) => s.outputs.map((o) => o.id)));
  return chosen.filter((id) => elsewhere.has(id) && !takeOver.includes(id));
}

/** What liveSlideView answers for a pointer. */
type Shown = Awaited<ReturnType<typeof liveSlide>>;

/**
 * What the outputs show, from the slide this window shows. A public output
 * (spec 04 §6) gets it as data, with its theme; null is the waiting screen:
 * black, or nothing selected and no overlay text (LIVE-R14). A paired screen
 * (spec 04 §5) gets the canvas the output window draws, overlay picture
 * included; null is black.
 */
function shownOnOutputs(p: LivePointer, shown: Shown, video: PlaybackVideo): { slide: PublicSlide | null; canvas: Canvas | null } {
  if (!p.presentationId || p.black) return { slide: null, canvas: null };
  const { slide, overlay, theme } = shown;
  const overlayText = (overlay && customPageText(overlay)) || null;
  if (!slide && !overlay?.elements.length) return { slide: null, canvas: null };
  return {
    // An overlay with nothing selected is shown on its own, as the projector shows it.
    slide: slide || overlayText ? toPublicSlide(slide ?? { kind: 'song', text: '', verses: null, image: null, credits: null }, theme, overlayText) : null,
    // A video slide carries where the video is, for the paired screens to follow; the public outputs get its still.
    canvas: toCanvas(slide, theme, overlay, slide?.video ? (video.live() ?? { ...slide.video, playing: false, position: 0, at: Date.now() }) : null),
  };
}

/**
 * The public slide with the song's text in the organisation's other languages (LIVE-R81); as it was where there are
 * none, or they cannot be read: a fault in them never holds the picture back.
 */
export async function withTranslations(db: ReadDb, slide: PublicSlide | null, shown: Shown['slide']): Promise<PublicSlide | null> {
  if (!slide || shown?.kind !== 'song' || shown.custom) return slide;
  try {
    const translations = fitTranslations(await slideTranslations(db, shown));
    return translations.length ? { ...slide, translations } : slide;
  } catch {
    return slide;
  }
}

/** The video as a controller sees it: the item, playing or not, where and how long. */
function videoState(video: VideoControl): LiveVideoState | null {
  const s = video.state();
  return s && { itemId: s.itemId, playing: s.playing, position: s.position, duration: s.duration };
}

/**
 * Makes this window the owner of its live session (ADR 0004): whatever the
 * window presents is reported to the server, whichever page is open, and a
 * controller's command is applied here, to this window's own LiveChannel,
 * if it still makes sense (LIVE-R49): this window is presenting, and the
 * item exists. Its own outputs follow the LiveChannel, never the server;
 * public outputs get the slide it reports. Its audio and video play in the
 * primary output, or here (`playback`), and are reported from wherever they play. A kiosk passes its name, and its
 * codes still good, hashed and joined by commas, with their digits (useKioskCodes). The codes are read through a ref:
 * their renewal, every 2 minutes, reports the free kiosk again without setting the whole owner up anew.
 */
export function useLiveOwner(live: LiveChannel, link: LiveLink, db: ReadDb, sessionId: string, playback: Playback, kioskName?: string, kioskCodes = '', kioskDigits = '') {
  const codes = useRef({ hashes: kioskCodes, digits: kioskDigits });
  useEffect(() => {
    codes.current = { hashes: kioskCodes, digits: kioskDigits };
    if (kioskName !== undefined && !live.pointer.presentationId) link.own(freeKiosk(sessionId, kioskName, codes.current));
  }, [live, link, sessionId, kioskName, kioskCodes, kioskDigits]);
  useEffect(() => {
    const { audio, video } = playback;
    let current = 0;
    const report = async (p: LivePointer) => {
      const mine = ++current;
      // A kiosk's session lives while it runs, free between presentations (LIVE-R53); a person's ends with presenting.
      if (!p.presentationId) return link.own(kioskName !== undefined ? freeKiosk(sessionId, kioskName, codes.current) : null);
      rememberOwned(sessionId);
      // The slide and its overlay only when an output is chosen to show them: the name always (liveSlideView).
      const outputs = chosen.length > 0;
      const shown = await liveSlide(db, { presentationId: p.presentationId, itemId: outputs ? p.itemId : null, partIndex: p.partIndex, overlayId: outputs ? p.overlayId : null });
      const { slide: original, canvas } = outputs ? shownOnOutputs(p, shown, video) : { slide: null, canvas: null };
      const slide = await withTranslations(db, original, shown.slide);
      if (mine !== current) return; // a newer pointer is on its way
      link.own({
        sessionId,
        presentationId: p.presentationId,
        presentationName: shown.name ?? '',
        deviceName: kioskName ?? deviceName(),
        // No one stands at a kiosk to switch it on: always, unless the organisation's policy is Aldrig (LIVE-R57).
        remote: kioskName !== undefined || remoteAllowed(),
        pointer: { itemId: p.itemId, partIndex: p.partIndex, black: p.black, overlayId: p.overlayId, rev: p.rev },
        outputs: chosen,
        takeOver,
        slide,
        canvas,
        audio: audio.state(),
        video: videoState(video),
        codes: [],
        digits: [],
      });
    };
    // The overlays the presenting presentation's items carry, for `live.set` (TODO.md "Overlays").
    let loading = 0;
    const loadOverlays = async (presentationId: string | null) => {
      const mine = ++loading;
      const overlays = presentationId ? await itemOverlays(db, presentationId) : new Map<string, string | null>();
      if (mine !== loading) return;
      const before = live.itemOverlays;
      live.itemOverlays = overlays;
      // The shown item's own overlay changed (its … or sheet): the outputs follow at once, unless a manual choice stands.
      const p = live.pointer;
      // `before` and `after` left out where the map has no entry: the item's overlay was not known (`followItemOverlay`).
      const known = (m: Map<string, string | null>, itemId: string) => (m.has(itemId) ? m.get(itemId)! : undefined);
      const next = p.itemId ? followItemOverlay(p, known(before, p.itemId), known(live.itemOverlays, p.itemId)) : null;
      if (next?.change) live.set({ overlayId: next.overlayId ?? null });
    };
    let presenting: string | null = null;
    const off = live.subscribe((p) => {
      if (p.presentationId !== presenting) void loadOverlays((presenting = p.presentationId));
      playback.follow(p);
      void report(p);
    });
    const again = () => void report(live.pointer);
    addEventListener(REMOTE_CHANGED, again);
    // An edit to what is showing, or a new theme, reaches the public outputs too.
    const offDb = db.onChange(() => {
      void loadOverlays(presenting);
      again(); // controllers mirror it
    });
    const offCommand = link.onCommand(async (target, change) => {
      const p = live.pointer;
      if (target !== sessionId || !p.presentationId) return;
      const there = await liveTargets(db, { presentationId: p.presentationId, itemId: change.itemId || null, overlayId: change.overlayId || null });
      if (!there.item || !there.overlay) return; // gone meanwhile (LIVE-R49)
      const sameOverlay = change.overlayId === undefined || change.overlayId === p.overlayId;
      if (p.itemId === change.itemId && p.partIndex === change.partIndex && p.black === change.black && sameOverlay) return;
      live.set(change);
    });
    const offSessions = link.subscribe(() => {
      settleTakeOver(link.sessions, sessionId);
      // Every snapshot (viewer counts too) lands here: read the outputs only when one is chosen, which could go.
      if (!chosen.length) return;
      void listDisplays(db).then((displays) => {
        const saved = new Set(displays.filter((d) => d.kind === 'screen').map((d) => d.id));
        for (const id of goneScreens(link, saved)) setOutput(id, false);
      });
    });
    // What the audio does reaches the controllers with the next report.
    const offAudio = audio.subscribe(again);
    // So does the video: the output windows and this window's picture follow it through the live channel, the paired screens through the report.
    const offVideo = video.subscribe(() => {
      live.setVideo({ video: video.live(), next: video.next() });
      again(); // controllers mirror it
    });
    const offAudioCommand = link.onAudioCommand((target, command) => {
      if (target === sessionId && live.pointer.presentationId) audio.command(command);
    });
    const offVideoCommand = link.onVideoCommand((target, command) => {
      if (target === sessionId && live.pointer.presentationId) video.command(command);
    });
    // An output another session sends to was not taken: unless we asked to take it over, stop asking for it.
    const offError = link.onError((e) => {
      if (e !== 'output-taken') return;
      for (const id of refusedOutputs(link.sessions, sessionId)) setOutput(id, false);
    });
    // Screens let go for idling (LIVE-R43) are switched off here too; the operator may switch them on again.
    const offReleased = link.onReleased((target, outputs) => {
      if (target === sessionId) for (const id of outputs) setOutput(id, false);
    });
    // Saved screens back from a break are this session's again (LIVE-R24): switched on here as well.
    const offRejoined = link.onRejoined((target, outputs) => {
      if (target === sessionId) for (const id of outputs) setOutput(id, true);
    });
    return () => {
      off();
      offDb();
      offCommand();
      offError();
      offReleased();
      offRejoined();
      offSessions();
      offAudio();
      offVideo();
      offAudioCommand();
      offVideoCommand();
      removeEventListener(REMOTE_CHANGED, again);
    };
  }, [live, link, db, sessionId, playback, kioskName]);
}

/** A free kiosk's report: its session, its name, no presentation (LIVE-R53), and its codes still good (LIVE-R54, R61). */
function freeKiosk(sessionId: string, name: string, codes: { hashes: string; digits: string }): LiveOwnState {
  return {
    sessionId,
    presentationId: null,
    presentationName: '',
    deviceName: name,
    remote: true,
    pointer: { itemId: null, partIndex: 0, black: false, overlayId: null, rev: 0 },
    outputs: [],
    takeOver: [],
    slide: null,
    canvas: null,
    audio: null,
    video: null,
    codes: codes.hashes ? codes.hashes.split(',') : [],
    digits: codes.digits ? codes.digits.split(',') : [],
  };
}
