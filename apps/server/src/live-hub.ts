import {
  ABANDONED_SESSION_MS,
  can,
  LIVE_MESSAGE_MAX,
  liveClientMessageSchema,
  REMOTE_CONTROL_SETTING,
  SCREEN_IDLE_MS,
  SESSION_IDLE_MS,
  remoteControlAllowed,
  remoteControlPolicy,
  type LiveOwnState,
  type LiveScreen,
  type LiveServerMessage,
  type LiveSessionInfo,
  type WatchEvent,
} from '@gp/core';
import { mayShowImage, mayShowVideo } from './live-output-gate.ts';
import { boundRow, canvasOf, prepareLiveTables, saveSession, sessionInfoOf, sessionRow, type LiveStore, type SessionRow } from './live-tables.ts';
import { LiveBible } from './live-bible.ts';
import type { AskFeatures } from './live-features.ts';
import { bindOutputs, boundScreens, firstScreenActive, idleScreenBindings } from './live-bind.ts';
import { GuestDesk } from './live-guest.ts';
import { idleKiosks, kioskIdleDue, kioskReplaced, otherKioskSessions, presentationOpenable, restartSockets } from './live-kiosk.ts';
import { metaEvent, tellMeta } from './live-meta.ts';
import { commandFor, relay } from './live-relay.ts';
import { forgetAway, forgetStaleAway, rejoinScreen, screenAway } from './live-rejoin.ts';
import { isLate, type LiveSocket } from './live-socket.ts';
import { LiveOwnerLog } from './live-owner-log.ts';
import { OutputViewers, SCREEN_GRACE_MS, type Viewer, type Watching } from './live-viewers.ts';
import type { Log } from './server-log.ts';

// An organisation's live sessions (spec 04, ADR 0004): which window presents
// what, and whether phones may drive it (the window's toggle, under the
// organisation's remote control policy). The same code on Node (in process)
// and in the organisation's Durable Object, which may hibernate between
// messages: so the sessions are rows in a server-only table, and which socket
// owns which session is kept on the socket (an attachment in a Durable Object).

/**
 * How many sessions one socket may own: a window or a kiosk has one, so this is room to spare, and in a Durable Object,
 * where they are saved on the socket, they always fit (an id is at most 100 characters, a socket holds 16 kB).
 */
const OWNED_MAX = 16;

/**
 * Callers serialise every call with the organisation's other writes (its
 * queue), so a live write never lands inside a mutation's transaction.
 */
export class LiveHub {
  /** The streams that follow the outputs; a saved screen gone for good loses its binding. */
  private viewers: OutputViewers;
  /** Sockets that have closed: a runtime may list one a while after (a Durable Object's webSocketClose), so it is left out until it stops. */
  private gone = new Set<string>();
  /** The pending check for idle screens (LIVE-R43), due at `at`; a timer whose entry was replaced does nothing. */
  private idleCheck: { at: number; timer: unknown } | null = null;
  readonly guests: GuestDesk; // at the kiosks (live-guest.ts)
  private owners: LiveOwnerLog;
  private bibles: LiveBible;

  constructor(
    private store: LiveStore,
    private allSockets: () => LiveSocket[],
    private now: () => number = Date.now,
    /** Temporary screens a session let go, for the global tables to forget (`ScreenRegistry.release`). */
    private released: (ids: string[]) => void = () => undefined,
    /** Runs `fn` after `ms`, in the organisation's queue like every other call (the runtime wraps it). */
    private later: (fn: () => void, ms: number) => unknown = (fn, ms) => setTimeout(fn, ms),
    /** Given, called when `idleDue` moved sooner, and the runtime calls `checkIdle` by then: a timer keeps a Durable Object awake. */
    private wake?: () => void,
    /** Where a lost owner is told, and whose organisation it is, nowhere by default; and its new features, asked for each showing, none by default. */
    { log, orgId, features }: { log: Log; orgId: string | null; features?: AskFeatures } = { log: () => undefined, orgId: null },
  ) {
    prepareLiveTables(store);
    this.owners = new LiveOwnerLog(store, now, log, orgId);
    this.bibles = new LiveBible(store, () => this.viewers, later, log, orgId, features);
    this.guests = new GuestDesk(store, () => this.sockets(), () => this.broadcast(), now);
    this.viewers = new OutputViewers(
      () => this.broadcast(),
      (displayId) => {
        // Remembered for SCREEN_REJOIN_MS: back by then, it is bound to its session again (LIVE-R24, `watch`).
        screenAway(this.store, displayId, this.now() - SCREEN_GRACE_MS);
        this.broadcast();
      },
      later,
      () => boundScreens(this.store),
    );
  }

  /** Stops the timers: the database is about to close. */
  dispose() {
    this.viewers.dispose();
    this.bibles.dispose();
    if (this.idleCheck) clearTimeout(this.idleCheck.timer as ReturnType<typeof setTimeout>);
    this.idleCheck = null;
  }

  private sockets(): LiveSocket[] {
    const all = this.allSockets();
    const listed = new Set(all.map((o) => o.id));
    for (const id of this.gone) if (!listed.has(id)) this.gone.delete(id);
    return all.filter((o) => !this.gone.has(o.id));
  }

  /** A new socket gets the sessions at once. */
  opened(s: LiveSocket) {
    s.send(this.guests.seen(s, this.snapshot()));
  }

  /** A socket went away, with `closeCode`: what it owned freezes (LIVE-R50) until its owner reports again. */
  closed(s: LiveSocket, closeCode?: number) {
    this.gone.add(s.id);
    const owned = s.owns;
    try {
      s.owns = [];
    } catch {
      // A closing socket may not take a new attachment; it is left out all the same (`gone`).
    }
    // A kiosk's session from before a restart, whose socket closed after the new one reported, ends (LIVE-R53).
    const replaced = s.role === 'kiosk' && kioskReplaced(this.store, s.userId, owned, new Set(this.sockets().flatMap((o) => o.owns)));
    for (const id of owned) if (replaced && !this.ownerOnline(id)) this.endSession(id);
    else if (!this.ownerOnline(id)) this.store.query('UPDATE live_sessions SET owner_seen_at = ? WHERE id = ?', [this.now(), id]);
    if (!owned.length) return;
    this.broadcast();
    for (const id of owned) {
      const row = this.row(id);
      if (row?.presentation_id && !this.ownerOnline(id)) this.owners.lost(id, row.kiosk === 1, closeCode); // a free kiosk shows nothing
    }
  }

  message(s: LiveSocket, raw: string) {
    let parsed: unknown;
    try {
      parsed = raw.length <= LIVE_MESSAGE_MAX ? JSON.parse(raw) : undefined;
    } catch {
      parsed = undefined;
    }
    const m = liveClientMessageSchema.safeParse(parsed);
    if (!m.success) return reply(s, { type: 'error', error: 'invalid-message' });
    if (m.data.type === 'ping') return reply(s, { type: 'pong' });
    const msg = m.data;
    // Starting and controlling a presentation need ManagePresentations (ADR 0007 decision 5); a kiosk only reports
    // and ends its own session (PERM-R11); a guest only controls its kiosk's presentation (LIVE-R68).
    const [kiosk, guest] = [s.role === 'kiosk', s.role === 'guest'];
    const allowed = guest ? this.guests.mayCommand(s, msg) : kiosk ? msg.type === 'own' || msg.type === 'end' : can(s.role, 'ManagePresentations');
    if (!allowed) return reply(s, { type: 'error', error: 'forbidden' });
    if (msg.type === 'own') return this.own(s, msg.state, msg.awayMs);
    const row = this.row(msg.sessionId);
    if (!row) return reply(s, { type: 'error', error: 'not-found' });
    // The owner stops; anyone but a kiosk may end a session whose owner is gone (LIVE-R50).
    if (msg.type === 'end' && (s.owns.includes(row.id) || (!kiosk && !guest && !this.ownerOnline(row.id)))) {
      this.endSession(row.id);
      return this.broadcast();
    }
    // Only a kiosk's session takes `end` from a controller, which frees it (LIVE-R56), and `open` (LIVE-R55).
    if (msg.type === 'end' && (kiosk || !row.kiosk)) return reply(s, { type: 'error', error: 'not-owner' });
    if (msg.type === 'open' && !row.kiosk) return reply(s, { type: 'error', error: 'not-kiosk' });
    if (msg.type === 'open' && !presentationOpenable(this.store, msg.presentationId)) return reply(s, { type: 'error', error: 'not-found' });
    // A command (LIVE-R48): only with remote control on and the owner there; never queued.
    if (!this.remoteAllowed(row)) return reply(s, { type: 'error', error: 'remote-off' });
    const owners = this.sockets().filter((o) => o.owns.includes(row.id));
    if (!owners.length) return reply(s, { type: 'error', error: 'owner-offline' });
    relay(owners, commandFor(row.id, msg));
  }

  /** An Admin's Starta om (LIVE-R59): to the kiosk's own sockets, never from a controller; true when one heard it. */
  restartKiosk(kioskId: string): boolean {
    return restartSockets(this.sockets(), kioskId);
  }

  private own(s: LiveSocket, report: LiveOwnState, awayMs?: number) {
    const kiosk = s.role === 'kiosk';
    // Only a kiosk is free, with no presentation (LIVE-R53); its session allows remote control unless the policy is Aldrig (LIVE-R57).
    if (report.presentationId === null && !kiosk) return reply(s, { type: 'error', error: 'invalid-message' });
    // Nor does it take over another session's outputs (PERM-R11): it binds only free ones.
    const state = kiosk ? { ...report, remote: true, takeOver: [] } : report;
    const existing = this.row(state.sessionId);
    // A session id is the owner's; another user cannot take it over by naming it.
    if (existing && existing.owner_user_id !== s.userId) return reply(s, { type: 'error', error: 'not-owner' });
    if (existing && isLate(s, state, existing.pointer, this.sockets())) return; // the newer one stands; no one waits for an answer
    // Kept before the session is saved, so a refused one leaves nothing; the ended ones make room.
    const owns = s.owns.includes(state.sessionId) ? null : [...s.owns.filter((id) => this.row(id)), state.sessionId];
    if (owns && owns.length > OWNED_MAX) return reply(s, { type: 'error', error: 'invalid-message' });
    if (owns) s.owns = owns;
    const slide = state.slide ? JSON.stringify(state.slide) : null;
    // A slide change (another slide, black, an overlay, an edit to what shows) is the screens' activity (LIVE-R43).
    const changed = !existing || existing.pointer !== JSON.stringify(state.pointer) || existing.slide !== slide;
    saveSession(this.store, s.userId, state, slide, this.now(), { kiosk, changed });
    // A kiosk owns one session (LIVE-R53): one it reported before a restart, its socket gone, ends. One still owned by
    // another open socket of the kiosk (an old process not yet closed) stays, or the two would end each other's.
    if (kiosk) for (const old of otherKioskSessions(this.store, s.userId, state.sessionId)) if (!this.ownerOnline(old)) this.endSession(old);
    const touched = this.bind(s, state);
    this.viewers.ownerBack(state.sessionId);
    if (changed) this.store.query('UPDATE live_bindings SET active_at = ? WHERE session_id = ?', [this.now(), state.sessionId]);
    this.broadcast();
    for (const displayId of touched) this.pushTo(displayId);
    this.bibles.follow(state.sessionId);
    this.owners.reported(state.sessionId, kiosk, awayMs);
  }

  /** Binds the outputs the owner asked for (live-bind.ts). */
  private bind(s: LiveSocket, state: LiveOwnState): Set<string> {
    return bindOutputs(this.store, state, {
      online: (id) => this.viewers.online(id),
      sessionLive: (id) => !!this.row(id),
      release: (ids) => this.releaseScreens(ids),
      say: (m) => reply(s, m),
      now: this.now(),
    });
  }

  /** `expired`: ended by the server (LIVE-R42, LIVE-R50) rather than by a person. */
  private endSession(id: string, expired = false) {
    const bound = (this.store.query('SELECT display_id FROM live_bindings WHERE session_id = ?', [id]) as { display_id: string }[]).map((b) => b.display_id);
    this.store.query('DELETE FROM live_bindings WHERE session_id = ?', [id]);
    // An owner still online brings an expired session back with its next report: its let-go screens stay off.
    if (!expired || !this.ownerOnline(id)) this.store.query('DELETE FROM live_released WHERE session_id = ?', [id]);
    this.store.query('DELETE FROM live_sessions WHERE id = ?', [id]);
    forgetAway(this.store, { sessionId: id });
    // Its temporary screens go with it (LIVE-R24: the screen disconnects itself).
    this.releaseScreens((this.store.query('SELECT id FROM live_screens WHERE session_id = ?', [id]) as { id: string }[]).map((x) => x.id));
    // A saved screen whose session was stopped draws black (Display.razor keeps the pairing when the presentation
    // stops), its name when its page is opened again; one whose session expired shows its name at once.
    for (const d of bound) this.pushTo(d, !expired);
    this.owners.ended(id);
  }

  /**
   * Lets go of the screens whose session has not changed slide for
   * SCREEN_IDLE_MS (LIVE-R43): a temporary screen shows a new code, a saved
   * screen its name. Their owners hear `released`, to switch them off.
   */
  private releaseIdleScreens() {
    const idle = idleScreenBindings(this.store, this.now() - SCREEN_IDLE_MS);
    if (!idle.length) return;
    this.releaseScreens(idle.filter((b) => b.temporary).map((b) => b.display_id));
    for (const b of idle.filter((x) => !x.temporary)) {
      this.store.query('DELETE FROM live_bindings WHERE display_id = ?', [b.display_id]);
      this.store.query('INSERT INTO live_released (display_id, session_id) VALUES (?, ?) ON CONFLICT DO NOTHING', [b.display_id, b.session_id]);
      this.pushTo(b.display_id);
    }
    for (const sessionId of new Set(idle.map((b) => b.session_id))) {
      this.tellOwners({ type: 'released', sessionId, outputs: idle.filter((b) => b.session_id === sessionId).map((b) => b.display_id) });
    }
  }

  /** A message for a session's owner only (`released`, `rejoined`, `free`); one closing hears it with its next report (`bind`). */
  private tellOwners(m: Extract<LiveServerMessage, { sessionId: string }>) {
    relay(this.sockets().filter((x) => x.owns.includes(m.sessionId)), JSON.stringify(m));
  }

  /** When the screen that idles out first does (LIVE-R43) or a presenting kiosk goes free (LIVE-R58); null while neither is due. */
  idleDue(): number | null {
    const first = firstScreenActive(this.store);
    return kioskIdleDue(this.store, first === null ? null : first + SCREEN_IDLE_MS, new Set(this.sockets().flatMap((o) => o.owns)));
  }

  /** The runtime's wake-up (`wake`): lets go of the screens idle by now, and says when the next is due. */
  checkIdle() {
    this.idleCheck = null;
    this.broadcast(); // sweeps, and schedules the next check
  }

  /**
   * Keeps one check pending for the screen that idles out first (LIVE-R43):
   * a timer, or the runtime's wake-up when it gave one. Sessions are checked
   * whenever anything happens (`sessions`), not on a timer.
   */
  private scheduleIdleCheck() {
    const at = this.idleDue();
    if (at === null) return;
    if (this.idleCheck && this.idleCheck.at <= at) return;
    if (this.idleCheck) clearTimeout(this.idleCheck.timer as ReturnType<typeof setTimeout>);
    const mark: { at: number; timer: unknown } = { at, timer: null };
    this.idleCheck = mark;
    if (this.wake) return this.wake();
    mark.timer = this.later(
      () => {
        if (this.idleCheck === mark) this.checkIdle();
      },
      Math.max(at - this.now(), 0) + 1000,
    );
  }

  // ------------------------------------------------------------ temporary screens (spec 04 §5)

  /**
   * A screen this organisation paired (by code or QR token), for `sessionId`:
   * that session may now switch it on. Numbered for its name: one more than
   * the highest paired now. Null when the session is not live here, or not `userId`'s.
   */
  addScreen(id: string, sessionId: string, userId: string): LiveScreen | null {
    if (this.row(sessionId)?.owner_user_id !== userId) return null;
    const [known] = this.store.query('SELECT id, n FROM live_screens WHERE id = ?', [id]) as unknown as LiveScreen[];
    if (known) return known;
    const n = Number((this.store.query('SELECT coalesce(max(n), 0) + 1 AS n FROM live_screens')[0] as { n: number }).n);
    this.store.query('INSERT INTO live_screens (id, n, session_id) VALUES (?, ?, ?)', [id, n, sessionId]);
    this.broadcast();
    return { id, n };
  }

  /** Whether a temporary screen is paired here, and its number. */
  screen(id: string): LiveScreen | null {
    return (this.store.query('SELECT id, n FROM live_screens WHERE id = ?', [id])[0] as unknown as LiveScreen | undefined) ?? null;
  }

  /** A screen that was paired but that no session took in (a dropped QR token, a session gone): its TV starts again. */
  dropScreen(id: string) {
    const known = !!this.screen(id);
    this.releaseScreens([id]);
    if (known) this.broadcast();
  }

  private releaseScreens(ids: string[]) {
    if (!ids.length) return;
    for (const id of ids) {
      this.store.query('DELETE FROM live_screens WHERE id = ?', [id]);
      this.store.query('DELETE FROM live_bindings WHERE display_id = ?', [id]);
      this.viewers.closeAll(id, { type: 'unpaired' });
    }
    this.released(ids);
  }

  // ------------------------------------------------------------ public outputs (spec 04 §6)

  /**
   * The event an output's viewer gets for what it shows now: what the session it is bound to shows, while that session
   * exists, frozen or not; else the waiting screen. A public output gets the public slide (LIVE-R32), the waiting screen
   * for black or nothing selected (LIVE-R14); a paired screen the canvas (spec 04 §5), null for black.
   */
  private shown(displayId: string, screen: boolean): WatchEvent {
    // A screen bound to a session draws its canvas, black included, as Display.razor; unbound, it waits.
    const row = boundRow(this.store, displayId);
    if (screen) return row ? { type: 'canvas', canvas: canvasOf(row), now: this.now() } : { type: 'idle' };
    return this.bibles.event(row);
  }

  /**
   * Registers a viewer (LIVE-R36): at most 500 per output, but one already
   * known (a reload, a reconnect) replaces its old socket and is never refused
   * (OutputViewers.add says who gives way when it is full; `address`, as
   * addressPrefix counts it, is whose stream it is). Sends the newest state at
   * once. False when it was refused as one too many.
   */
  watch(displayId: string, code: string, viewerId: string, viewer: Viewer, meta: { orgName: string; outputName: string }, screen = false, address = ''): boolean {
    if (!this.viewers.add(displayId, viewerId, { viewer, code, screen, address })) return false;
    // A saved screen back from a break goes on with its session (LIVE-R24): its owner switches it on again.
    const back = screen ? rejoinScreen(this.store, displayId, this.now(), (id) => !!this.row(id)) : null;
    viewer.send(metaEvent(this.store, meta, screen));
    viewer.send(this.shown(displayId, screen));
    const session = screen ? undefined : boundRow(this.store, displayId);
    if (session) this.bibles.follow(session.id);
    this.viewers.changed();
    if (!back) return true;
    this.broadcast(); // not throttled as the counts are: the owner's list shows it bound at once
    this.tellOwners({ type: 'rejoined', sessionId: back, outputs: [displayId] });
    return true;
  }

  /** A viewer's socket that was open before the object slept, back in the list without a word to anyone (worker-viewers.ts). */
  restoreViewer(displayId: string, viewerId: string, w: Watching) {
    this.viewers.restore(displayId, viewerId, w);
  }

  /** A viewer's stream ended. Only that stream: a newer one under the same id stays. */
  unwatch(displayId: string, viewerId: string, viewer: Viewer) {
    const isSavedScreen = () => this.store.query(`SELECT 1 FROM displays WHERE id = ? AND kind = 'screen'`, [displayId]).length > 0;
    if (this.viewers.remove(displayId, viewerId, viewer, isSavedScreen)) this.viewers.changed();
  }

  /**
   * Whether a picture may be shown to an output's viewers (LIVE-R32,
   * MEDIA-R10): the one on screen, and only if it is a picture of an item in
   * the presentation the session shows, or a page of a slide deck in it. The owner's report alone is not
   * enough: a changed client could otherwise name any picture of the library
   * and make it public through the output. A paired screen may also show the
   * overlay's picture (LIVE-R34), only if it is the picture of the overlay
   * the session's pointer has switched on; a public output never gets it.
   */
  showing(displayId: string, hash: string, screen = false): boolean {
    const row = boundRow(this.store, displayId);
    return !!row && mayShowImage(this.store, row, hash, screen);
  }

  /**
   * Whether a paired screen may stream a video (TODO.md "Video on the
   * outputs"): the one on its canvas, and only if it is the video of an item
   * in the presentation the session shows, as for a picture (LIVE-R32). A
   * public output never streams one; it shows the still.
   */
  showingVideo(displayId: string, hash: string): boolean {
    const row = boundRow(this.store, displayId);
    return !!row && mayShowVideo(this.store, row, hash);
  }

  /**
   * After an organisation's outputs changed: a deleted output, or one with a new code, disconnects its viewers at once
   * and loses its binding (spec 04 §7). With `orgName`, after a rename, every viewer is told its output's name again.
   */
  displaysChanged(orgName?: string) {
    const codes = new Map((this.store.query('SELECT id, code FROM displays') as { id: string; code: string }[]).map((d) => [d.id, d.code]));
    if (orgName !== undefined) tellMeta(this.store, this.viewers, orgName);
    this.store.query(`DELETE FROM live_bindings WHERE display_id NOT IN (SELECT id FROM displays UNION SELECT id FROM live_screens)`);
    forgetStaleAway(this.store);
    // A temporary screen is no row in displays; one paired by QR may not be in live_screens yet either.
    this.viewers.closeIf((displayId, w, all) => !this.screen(displayId) && !all.every((v) => v.code === displayId) && codes.get(displayId) !== w.code);
    this.viewers.changed();
    this.broadcast();
  }

  /** The languages to translate to changed: every public output's page offers the new ones at once (LIVE-R80). */
  languagesChanged(orgName: string) {
    tellMeta(this.store, this.viewers, orgName, true);
  }

  private pushTo(displayId: string, ended = false) {
    const watching = this.viewers.of(displayId);
    if (!watching.length) return; // nobody watching: nothing to send (LIVE-R37)
    const events = new Map<boolean, WatchEvent>();
    for (const v of watching) {
      let e = events.get(v.screen);
      if (!e) events.set(v.screen, (e = ended && v.screen ? { type: 'canvas', canvas: null, now: this.now() } : this.shown(displayId, v.screen)));
      v.viewer.send(e);
    }
  }

  private row = (id: string): SessionRow | undefined => sessionRow(this.store, id);

  /** The organisation's remote control policy changed: everyone sees at once which may be driven; commands read it each time. */
  remoteControlChanged() {
    this.guests.settingsChanged(); // a guest's token ends with Styrning utan konto or with Aldrig (AUTH-R23)
    this.broadcast();
  }

  private policy() {
    const [r] = this.store.query('SELECT value FROM org_settings WHERE id = ?', [REMOTE_CONTROL_SETTING]) as { value: string }[];
    return remoteControlPolicy(r?.value);
  }

  /** The policy decides; the window's own toggle counts only when the policy leaves it to the presenter. */
  private remoteAllowed(r: SessionRow, policy = this.policy()): boolean {
    return remoteControlAllowed(policy, r.remote === 1);
  }

  private ownerOnline(id: string): boolean {
    return this.sockets().some((o) => o.owns.includes(id));
  }

  /**
   * Every session, after ending those whose owner has been gone too long
   * (LIVE-R50) or has not reported for SESSION_IDLE_MS (LIVE-R42), and letting
   * go of idle screens (LIVE-R43). An owner still online brings its session
   * back with its next report.
   */
  sessions(): LiveSessionInfo[] {
    this.releaseIdleScreens();
    const online = new Set(this.sockets().flatMap((o) => o.owns));
    for (const id of idleKiosks(this.store, this.now(), online)) this.tellOwners({ type: 'free', sessionId: id });
    const rows = this.store.query('SELECT * FROM live_sessions ORDER BY id') as unknown as SessionRow[];
    const policy = this.policy();
    const out: LiveSessionInfo[] = [];
    for (const r of rows) {
      // A kiosk's session never idles out while its socket is open (LIVE-R53).
      if (r.owner_seen_at < this.now() - (online.has(r.id) ? (r.kiosk ? Infinity : SESSION_IDLE_MS) : ABANDONED_SESSION_MS)) {
        this.endSession(r.id, true);
        continue;
      }
      const outputs = (this.store.query('SELECT display_id FROM live_bindings WHERE session_id = ? ORDER BY display_id', [r.id]) as { display_id: string }[]).map(
        (b) => ({ id: b.display_id, viewers: this.viewers.count(b.display_id) }),
      );
      out.push(sessionInfoOf(r, outputs, this.remoteAllowed(r, policy), online.has(r.id)));
    }
    return out;
  }

  private snapshot(): string {
    const sessions = this.sessions();
    const online = this.viewers.onlineIds();
    const screens = this.store.query('SELECT id, n FROM live_screens ORDER BY n') as unknown as LiveScreen[];
    return JSON.stringify({ type: 'sessions', sessions, online, screens } satisfies LiveServerMessage);
  }

  private broadcast() {
    const msg = this.snapshot();
    for (const s of this.sockets()) {
      try {
        s.send(this.guests.seen(s, msg));
      } catch {
        // A socket that is closing: its close is on its way.
      }
    }
    this.scheduleIdleCheck();
  }
}

function reply(s: LiveSocket, m: LiveServerMessage) {
  s.send(JSON.stringify(m));
}

