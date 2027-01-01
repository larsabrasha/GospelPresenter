import { useEffect, useState } from 'react';
import {
  LIVE_AWAY_MAX_MS, LIVE_PING, liveReconnectDelay,
  type AudioCommand,
  type KioskOpenAt,
  type VideoCommand,
  type LiveChange,
  type LiveOwnState,
  type LivePointer,
  type LivePointerChange,
  type LiveScreen,
  type LiveServerMessage,
  type LiveSessionInfo,
} from '@gp/core';
import { newId } from '../ids.ts';
import { socketUrl } from '../server.ts';

// Remote control on the client (spec 04 §2, ADR 0004). One socket per
// operator window to `/api/live/socket`: the window reports the session it
// owns, every member sees the organisation's sessions, and a controller's
// commands reach the owner through the server. The owner's outputs never
// wait for the network: they follow its own LiveChannel.

/** What the live page drives: the window's own LiveChannel, or a session elsewhere. */
export interface LiveControl {
  readonly pointer: LivePointer;
  set(change: LivePointerChange): void;
  subscribe(fn: (p: LivePointer) => void): () => void;
}

/** This window's session id: kept for the tab's life, so a reload resumes the same session (spec 04). */
export function windowSessionId(): string {
  const key = 'gp.liveSession';
  try {
    const known = sessionStorage.getItem(key);
    if (known) return known;
    const made = newId();
    sessionStorage.setItem(key, made);
    return made;
  } catch {
    return newId();
  }
}

/** Makes `id` this window's session id, for the reload that resumes it (LIVE-R50, ResumeOffer). */
export function adoptWindowSession(id: string) {
  try {
    sessionStorage.setItem('gp.liveSession', id);
  } catch {
    // no storage: the reload starts a session of its own
  }
}

/**
 * The session this device presented last, kept past the window (LIVE-R50): the one a restarted app may go on with. And
 * every session its windows presented, as each tab has its own: those Avsluta ends with it (`LiveLink.own`).
 */
export function rememberOwned(id: string) {
  try {
    if (localStorage.getItem(OWNED) !== id) localStorage.setItem(OWNED, id);
    // A key for each, as two tabs that add to one list at the same moment lose one of them.
    if (presentedHere(id)) return;
    const old = (key: string) => key.startsWith(DEVICE_SESSION) && Date.now() - Number(localStorage.getItem(key)) > DEVICE_SESSION_MS;
    for (const key of Object.keys(localStorage).filter(old)) localStorage.removeItem(key);
    localStorage.setItem(DEVICE_SESSION + id, String(Date.now()));
  } catch {
    // no storage: a restart offers nothing, and a closed tab's session stays until someone ends it
  }
}

/** Whether a window of this device presented the session. */
function presentedHere(id: string): boolean {
  try {
    return localStorage.getItem(DEVICE_SESSION + id) !== null;
  } catch {
    return false;
  }
}

export function lastOwned(): string | null {
  try {
    return localStorage.getItem(OWNED);
  } catch {
    return null;
  }
}

export function forgetOwned() {
  try {
    localStorage.removeItem(OWNED);
  } catch {
    // no storage: nothing kept
  }
}

const OWNED = 'gp.ownedSession';
/** Before a session's id: when this device first presented it. */
const DEVICE_SESSION = 'gp.deviceSession:';
/** How long that is kept: far past the two hours the server keeps a session whose window is gone. A window still open adds its own again. */
const DEVICE_SESSION_MS = 7 * 24 * 60 * 60_000;

/** "Tillåt fjärrstyrning", per window: it stays on from one presentation to the next (LIVE-R39). */
export function remoteAllowed(): boolean {
  try {
    return sessionStorage.getItem('gp.remote') === '1';
  } catch {
    return false;
  }
}

/**
 * How often an open live socket pings the server. One that heard nothing (no answer, no message) for longer than a ping
 * and its answer's time (`LIVE_PONG_MS`) is taken for dead and opened again: one behind a router that lost its state
 * never closes, and would show "connected" while nothing arrives (the review, 2026-11-09).
 */
export const LIVE_PING_MS = 20_000;
const LIVE_PONG_MS = 10_000;
/** How often a controller's page that shows asks the server for a sign of life, or tries it again (issue 73, LIVE-R51). */
const WATCH_MS = 5_000;
/** How long the server may be silent after a controller asked before the contact counts as lost: a slow network answers within it. */
const HEARD_MS = 4_000;

/** The server's messages to a kiosk alone. */
export type KioskMessage = Extract<LiveServerMessage, { type: 'open-command' | 'free' | 'restart' | 'take-digits' }>;

export class LiveLink {
  sessions: LiveSessionInfo[] = [];
  /** The outputs with a page open on them (a saved screen can be switched on only then). */
  online: string[] = [];
  /** The temporary screens paired with the organisation (spec 04 §5). */
  screens: LiveScreen[] = [];
  connected = false;
  private ws: WebSocket | null = null;
  private attempt = 0;
  private pinging: ReturnType<typeof setInterval> | null = null;
  /** When the socket last heard anything. */
  private heard = 0;
  /** A ping is out: the next message answers it. */
  private pinged = false;
  /** Nothing heard since a controller asked, on a socket that has not closed (`ask`). */
  private quiet = false;
  /** Runs from a controller's first question that nothing was heard after. */
  private unheard: ReturnType<typeof setTimeout> | null = null;
  /** The next try to reach the server. */
  private trying: ReturnType<typeof setTimeout> | undefined;
  private owned: LiveOwnState | null = null;
  /**
   * The session this window stopped, and those of this device's other tabs with the same presentation, each with the
   * `rev` the server last had from it, until the server has ended it (LIVE-R50, `endStopped`).
   */
  private stopped: { id: string; rev: number; endSentOn: WebSocket | null }[] = [];
  /** The session this window presented as the server was lost, and since when: told with the first report after, for the server's log. */
  private away: { sessionId: string; at: number } | null = null;
  private lastSent = '';
  private closed = false;
  private listeners = new Set<() => void>();
  private commandListeners = new Set<(sessionId: string, change: LiveChange) => void>();
  private audioListeners = new Set<(sessionId: string, command: AudioCommand) => void>();
  private videoListeners = new Set<(sessionId: string, command: VideoCommand) => void>();
  private errorListeners = new Set<(error: string) => void>();
  private releasedListeners = new Set<(sessionId: string, outputs: string[]) => void>();
  private rejoinedListeners = new Set<(sessionId: string, outputs: string[]) => void>();
  private kioskListeners = new Set<(m: KioskMessage) => void>();
  /** The first sessions list this socket heard after the window started, and who waits for it. */
  private first: LiveSessionInfo[] | null = null;
  private firstListeners = new Set<(sessions: LiveSessionInfo[]) => void>();

  /** `protocols` null for the demo (docs/demo.md): no server, so no socket; this window's sessions stay its own. */
  constructor(private protocols: string[] | null) {
    this.connect();
  }

  private connect() {
    clearTimeout(this.trying);
    if (this.closed || !this.protocols) return;
    const ws = new WebSocket(socketUrl('/api/live/socket'), this.protocols);
    this.ws = ws;
    let opened = false;
    ws.addEventListener('open', () => {
      opened = true;
      this.attempt = 0;
      this.connected = true;
      this.stopPinging();
      this.hear();
      this.heard = Date.now();
      this.pinging = setInterval(() => {
        if (this.ws !== ws) return;
        if (this.silent()) return ws.close();
        this.ping();
      }, LIVE_PING_MS);
      // The whole state again on every reconnect (LIVE-R47).
      this.lastSent = '';
      if (this.owned) this.sendOwned();
      this.notify();
    });
    ws.addEventListener('message', (e) => {
      const answered = this.pinged;
      this.pinged = false;
      this.heard = Date.now();
      if (this.hear()) this.notify();
      let m: LiveServerMessage;
      try {
        m = JSON.parse(String(e.data)) as LiveServerMessage;
      } catch {
        return;
      }
      if (m.type === 'sessions') {
        if (!this.first) {
          this.first = m.sessions;
          for (const fn of this.firstListeners) fn(m.sessions);
          this.firstListeners.clear();
        }
        this.endStopped(m.sessions);
        this.sessions = m.sessions;
        this.online = m.online;
        this.screens = m.screens;
        this.notify();
      } else if (m.type === 'command') for (const fn of this.commandListeners) fn(m.sessionId, m.change);
      else if (m.type === 'audio-command') for (const fn of this.audioListeners) fn(m.sessionId, m.command);
      else if (m.type === 'video-command') for (const fn of this.videoListeners) fn(m.sessionId, m.command);
      else if (m.type === 'released') for (const fn of this.releasedListeners) fn(m.sessionId, m.outputs);
      else if (m.type === 'rejoined') {
        // The server waits for a report with the screen: send the next one even if it is the same (issue 124).
        this.lastSent = '';
        for (const fn of this.rejoinedListeners) fn(m.sessionId, m.outputs);
      } else if (m.type === 'pong') return;
      // A kiosk's own messages (LIVE-R55, R56, R59, R66): never sent to a person's window, so only a kiosk listens.
      else if (m.type === 'open-command' || m.type === 'free' || m.type === 'restart' || m.type === 'take-digits') for (const fn of this.kioskListeners) fn(m);
      // An older server knows no ping and refuses it: that answer is a pong as well, and no error to show.
      else if (answered && m.error === 'invalid-message') return;
      else {
        // A refused report is not what the server holds: send the next one even if it is the same.
        this.lastSent = '';
        for (const fn of this.errorListeners) fn(m.error);
      }
    });
    ws.addEventListener('close', () => {
      if (this.ws !== ws) return;
      this.stopPinging();
      this.hear(); // nothing more to wait for on this one
      this.connected = false;
      // Lost here only if this one was open: a try that never opened moves nothing, nor does it lose a session begun since.
      // A computer that slept learns of it as it wakes, so one that had heard nothing for long was lost since then.
      if (opened && this.owned?.presentationId) this.away = { sessionId: this.owned.sessionId, at: this.silent() ? this.heard : Date.now() };
      this.notify();
      this.trying = setTimeout(() => this.connect(), liveReconnectDelay(this.attempt++)); // LIVE-R51
    });
  }

  /** Nothing heard for longer than a ping and its answer take. */
  private silent(): boolean {
    return Date.now() - this.heard > LIVE_PING_MS + LIVE_PONG_MS;
  }

  private stopPinging() {
    if (this.pinging) clearInterval(this.pinging);
    this.pinging = null;
  }

  /** Asks the server for a sign of life, in the very text the Worker's runtime answers by itself; false on a socket that is not open. */
  private ping(): boolean {
    if (this.ws?.readyState !== WebSocket.OPEN) return false;
    this.ws.send(LIVE_PING);
    this.pinged = true;
    return true;
  }

  /** Whether it was handed to an open socket. */
  private send(m: unknown): boolean {
    if (this.ws?.readyState !== WebSocket.OPEN) return false;
    this.ws.send(JSON.stringify(m));
    return true;
  }

  /**
   * Whether a controller's commands reach the server, as far as this window knows: false while the socket is down, and
   * while it is silent though a controller asked. What this window presents itself never asks for it.
   */
  get contact(): boolean {
    return this.connected && !this.quiet;
  }

  /**
   * While a controller's page is open, until the function it returns is called: as long as it shows, silence is found
   * without a press, and no more than `WATCH_MS` passes between two tries to reach the server (LIVE-R51). A try on its
   * way is left alone, and so are the waits of a window that presents.
   */
  watch(): () => void {
    const timer = setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      if (this.ws?.readyState === WebSocket.CLOSED && !this.owned) this.connect();
      else this.ask();
    }, WATCH_MS);
    return () => clearInterval(timer);
  }

  /**
   * Asks the server for a sign of life: nothing heard in `HEARD_MS`, and the contact is lost until something is heard
   * again. The socket stays, as the network may only be slow: the ping every `LIVE_PING_MS` closes one that is dead.
   */
  private ask() {
    if (this.ping()) this.unheard ??= setTimeout(() => this.lose(), HEARD_MS);
    else if (this.connected) this.lose(); // a socket on its way to close
  }

  /** A controller's command: sent only with contact, and never later (LIVE-R48); false when it was not sent. */
  private control(m: unknown): boolean {
    const sent = this.contact && this.send(m);
    this.ask();
    return sent;
  }

  private lose() {
    if (this.quiet) return;
    this.quiet = true;
    this.notify();
  }

  /** The server was heard, or the socket is another: true when the contact had counted as lost. */
  private hear(): boolean {
    if (this.unheard) clearTimeout(this.unheard);
    this.unheard = null;
    const was = this.quiet;
    this.quiet = false;
    return was;
  }

  private sendOwned() {
    const json = JSON.stringify(this.owned);
    if (json === this.lastSent) return; // only what changed (LIVE-R47)
    this.lastSent = json;
    this.send({ type: 'own', state: this.owned, ...this.awayFor() });
  }

  /**
   * Ends the sessions this window stopped that `sessions` still has with their owner gone: the server was away as it
   * was stopped, or its end was lost, and the outputs would go on showing it for two hours; or a tab of this device was
   * closed before, and a controller would take its session for a computer that lost contact. Never one that another
   * window has gone on with: `resumedSession` counts `rev` on, so it is no longer the one this window left. An owner
   * online under the same `rev` is this window's old socket, which the server has not noticed is gone: it waits for
   * the list that says so, as reporting the session to end it could take it from a window going on with it just then.
   * The server refuses an end that a new owner came before.
   */
  private endStopped(sessions: LiveSessionInfo[]) {
    this.stopped = this.stopped.filter((last) => {
      const left = sessions.find((s) => s.id === last.id);
      if (left?.pointer.rev !== last.rev) return false;
      // Once on each socket: a list may have been on its way already.
      if (!left.ownerOnline && last.endSentOn !== this.ws && this.send({ type: 'end', sessionId: left.id })) last.endSentOn = this.ws;
      return true;
    });
  }

  /** How long this window was without the server, once: with the first report that reaches it, of the same session. */
  private awayFor(): { awayMs?: number } {
    if (!this.away || this.ws?.readyState !== WebSocket.OPEN) return {};
    const { sessionId, at } = this.away;
    this.away = null;
    return sessionId === this.owned?.sessionId ? { awayMs: Math.min(Math.max(Date.now() - at, 0), LIVE_AWAY_MAX_MS) } : {};
  }

  /** Reports the session this window presents; null when it stops presenting, which ends it, at once or when the server is back (`endStopped`). */
  own(state: LiveOwnState | null) {
    if (!state) {
      if (this.owned) {
        const { sessionId, presentationId } = this.owned;
        const left = (which: (s: LiveSessionInfo) => boolean) => this.sessions.filter(which).map((s) => ({ id: s.id, rev: s.pointer.rev, endSentOn: null }));
        // The closed tabs' first, so that no controller is left with theirs alone for a moment.
        this.stopped = left((s) => s.id !== sessionId && s.presentationId === presentationId && !s.kiosk && presentedHere(s.id));
        this.endStopped(this.sessions);
        this.end(sessionId);
        this.stopped.push(...left((s) => s.id === sessionId));
      }
      this.owned = null;
      this.away = null;
      this.lastSent = '';
      return;
    }
    this.stopped = []; // presenting again: this report takes its place, and the next Avsluta the other tabs'
    this.owned = state;
    this.sendOwned();
  }

  /** A controller's command, absolute; false when it was not sent (`control`). */
  command(sessionId: string, change: LiveChange): boolean {
    return this.control({ type: 'set', sessionId, change });
  }

  /** A controller's audio command, relayed to the presenting computer (spec 04 §1b); false when it was not sent. */
  audioCommand(sessionId: string, command: AudioCommand): boolean {
    return this.control({ type: 'audio', sessionId, command });
  }

  onAudioCommand(fn: (sessionId: string, command: AudioCommand) => void): () => void {
    this.audioListeners.add(fn);
    return () => this.audioListeners.delete(fn);
  }

  /** A controller's video command (play, pause, seek), relayed to the presenting computer; false when it was not sent. */
  videoCommand(sessionId: string, command: VideoCommand): boolean {
    return this.control({ type: 'video', sessionId, command });
  }

  onVideoCommand(fn: (sessionId: string, command: VideoCommand) => void): () => void {
    this.videoListeners.add(fn);
    return () => this.videoListeners.delete(fn);
  }

  /**
   * A controller asks a kiosk to open a presentation (LIVE-R55), with the code from the kiosk's QR code or its six
   * digits; `at`, from a hand-over under Visning (LIVE-R62), the slide to open on.
   */
  open(sessionId: string, presentationId: string, code: string, at?: KioskOpenAt) {
    this.send({ type: 'open', sessionId, presentationId, code, ...(at ? { at } : {}) });
  }

  /** Ends a session whose owner is gone (LIVE-R50), or a kiosk's presenting, which then goes free (LIVE-R56). */
  end(sessionId: string) {
    this.send({ type: 'end', sessionId });
  }

  /** The same from the controller's page, as any of its commands; false when it was not sent. */
  endControlled(sessionId: string): boolean {
    return this.control({ type: 'end', sessionId });
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  onCommand(fn: (sessionId: string, change: LiveChange) => void): () => void {
    this.commandListeners.add(fn);
    return () => this.commandListeners.delete(fn);
  }

  onError(fn: (error: string) => void): () => void {
    this.errorListeners.add(fn);
    return () => this.errorListeners.delete(fn);
  }

  /** Screens the server let go after 4 hours without a slide change (LIVE-R43). */
  onReleased(fn: (sessionId: string, outputs: string[]) => void): () => void {
    this.releasedListeners.add(fn);
    return () => this.releasedListeners.delete(fn);
  }

  /**
   * The first sessions list after the window started, once: at once if it came already. Later lists (a reconnect after
   * this window's own drop, LIVE-R51) never reach it.
   */
  onFirstSessions(fn: (sessions: LiveSessionInfo[]) => void): () => void {
    if (this.first) {
      fn(this.first);
      return () => undefined;
    }
    this.firstListeners.add(fn);
    return () => this.firstListeners.delete(fn);
  }

  /** Saved screens back from a break, bound to the session again by the server (LIVE-R24). */
  onRejoined(fn: (sessionId: string, outputs: string[]) => void): () => void {
    this.rejoinedListeners.add(fn);
    return () => this.rejoinedListeners.delete(fn);
  }

  /** What the server sends a kiosk only: open a presentation, go free, start again, show digits (LIVE-R55, R56, R58, R59, R66). */
  onKiosk(fn: (m: KioskMessage) => void): () => void {
    this.kioskListeners.add(fn);
    return () => this.kioskListeners.delete(fn);
  }

  close() {
    this.closed = true;
    this.stopPinging();
    this.hear();
    this.ws?.close();
  }

  private notify() {
    for (const fn of this.listeners) fn();
  }
}

/** The organisation's live sessions, as they change, whether this window's socket is up, and a controller's `contact`. */
export function useLiveSessions(link: LiveLink): Pick<LiveLink, 'sessions' | 'connected' | 'contact' | 'online' | 'screens'> {
  const [value, setValue] = useState(() => ({ sessions: link.sessions, connected: link.connected, contact: link.contact, online: link.online, screens: link.screens }));
  useEffect(() => {
    const read = () => setValue({ sessions: link.sessions, connected: link.connected, contact: link.contact, online: link.online, screens: link.screens });
    const off = link.subscribe(read);
    read(); // a list that arrived between the render and this subscription would otherwise be missed until the next one
    return off;
  }, [link]);
  return value;
}
