/** How long the server may be silent after a controller's press before its contact counts as lost. */
const HEARD_MS = 2_000;
/** The same after the page's own question: longer, so that the line at the top does not blink on a slow network. */
const SLOW_MS = 4_000;
/**
 * How often a controller's page asks, or tries the server again without a socket to ask on: with `SLOW_MS`, silence is
 * found within 9 s though nobody presses.
 */
const WATCH_MS = 5_000;
/** How long a socket may leave a question unanswered, or at first take to open, before a controller's page takes a new one. */
export const DEAD_MS = 10_000;

/**
 * Why the server is tried again: the page has `waited` without a socket, the one it had is `silent`, someone `pressed`, or
 * the network or the page is `back`.
 */
export type RenewReason = 'waited' | 'silent' | 'pressed' | 'back';

/** What the contact needs of the live socket (`LiveLink`). */
interface Socket {
  /** Asks the server for a sign of life; false on a socket that is not open. */
  ping(): boolean;
  /** Tries the server again on a new socket. */
  renew(why: RenewReason): void;
  /** Whether this window presents a session of its own: its socket is then left as any other window's. */
  owns(): boolean;
  /** The contact was lost. */
  changed(): void;
}

/**
 * Whether a controller's commands reach the server (issue 73), beside `LiveLink`, which every window has: only a
 * controller's page and its commands start anything here, so a window that presents keeps its socket's pings and waits.
 * While the page shows (`watch`), silence is found without a press, a socket gone silent is left without waiting for the
 * browser to say that it closed, and the server is tried again every few seconds, or at once when there is reason to
 * think that it can be reached.
 */
export class ControllerContact {
  /** Nothing heard since the server was asked, on a socket that has not said that it closed. */
  lost = false;
  private pages = 0;
  /** Runs from the first question that nothing was heard after: until the contact is lost, then until the socket is left. */
  private waiting: ReturnType<typeof setTimeout> | null = null;
  /** When the contact counts as lost, and when the socket is left, unless something is heard. */
  private lostAt = 0;
  private leaveAt = 0;

  constructor(private socket: Socket) {}

  /** A controller's page is open, until the function it returns is called. */
  watch(): () => void {
    this.pages++;
    const ask = () => {
      if (this.watching() && !this.ask(SLOW_MS)) this.socket.renew('waited');
    };
    const timer = setInterval(ask, WATCH_MS);
    const look = () => this.look();
    document.addEventListener('visibilitychange', look);
    addEventListener('online', look);
    ask();
    return () => {
      this.pages--;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', look);
      removeEventListener('online', look);
    };
  }

  /** Whether this page is one that asks by itself: shown, and in a window that presents nothing. */
  watching(): boolean {
    return this.pages > 0 && !this.socket.owns() && document.visibilityState === 'visible';
  }

  /** The page is shown again, or the browser says that the network is back: the socket is asked, and left if it is silent. */
  private look() {
    if (!this.watching()) return;
    if (this.socket.ping()) this.wait(HEARD_MS, Date.now() + HEARD_MS);
    else this.socket.renew('back');
  }

  /** Asks the server, which has `within` to answer; a question already out keeps its time, or gets this one if it is shorter. */
  private ask(within: number): boolean {
    if (!this.socket.ping()) return false;
    const now = Date.now();
    if (!this.waiting) this.wait(within, now + DEAD_MS);
    else if (!this.lost && now + within < this.lostAt) this.wait(within, this.leaveAt);
    return true;
  }

  private wait(within: number, leaveAt: number) {
    this.stopWaiting();
    this.lostAt = Date.now() + within;
    this.leaveAt = leaveAt;
    this.waiting = setTimeout(() => this.unanswered(), within);
  }

  private unanswered() {
    this.waiting = null;
    this.lose();
    if (!this.watching()) return;
    this.waiting = setTimeout(() => {
      this.waiting = null;
      if (this.watching()) this.socket.renew('silent');
    },this.leaveAt - Date.now());
  }

  /** After each of a controller's commands: one that could not be sent tries the server again, and is not sent then either. */
  pressed(sent: boolean) {
    const open = this.ask(HEARD_MS);
    if (!sent) this.lose();
    if (!open && this.watching()) this.socket.renew('pressed');
  }

  /** The socket was closed from here for its silence; the browser may take a minute to say so. */
  closing() {
    if (this.pages > 0) this.lose();
  }

  private lose() {
    if (this.lost) return;
    this.lost = true;
    this.socket.changed();
  }

  /** The server was heard, or the socket is another: true when the contact had counted as lost. */
  hear(): boolean {
    this.stopWaiting();
    const was = this.lost;
    this.lost = false;
    return was;
  }

  private stopWaiting() {
    if (this.waiting) clearTimeout(this.waiting);
    this.waiting = null;
  }
}
