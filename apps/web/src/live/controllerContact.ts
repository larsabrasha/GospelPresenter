/** How long the server may be silent after it was asked for a sign of life before a controller's contact counts as lost. */
const HEARD_MS = 2_000;
/** How often a controller's page asks: with `HEARD_MS`, silence is found within 7 s though nobody presses. */
const WATCH_MS = 5_000;
/** How long a socket may leave a question unanswered, or take to open, before a controller's page takes a new one. */
export const DEAD_MS = 10_000;

/** What the contact needs of the live socket (`LiveLink`). */
interface Socket {
  /** Asks the server for a sign of life; false on a socket that is not open. */
  ping(): boolean;
  /** Tries the server again on a new socket, as soon as it may. */
  renew(): void;
  /** Whether this window presents a session of its own: its socket is then left as any other window's. */
  owns(): boolean;
  /** The contact was lost. */
  changed(): void;
}

/**
 * Whether a controller's commands reach the server (issue 73), beside `LiveLink`, which every window has: only a
 * controller's page and its commands start anything here, so a window that presents keeps its socket's pings and waits.
 * While the page shows (`watch`), silence is found without a press, a socket gone silent is left without waiting for the
 * browser to say that it closed, and the server is tried again when there is reason to think that it can be reached.
 */
export class ControllerContact {
  /** Nothing heard since the server was asked, on a socket that has not said that it closed. */
  lost = false;
  private pages = 0;
  /** Runs from the first question that nothing was heard after: until the contact is lost, then until the socket is left. */
  private waiting: ReturnType<typeof setTimeout> | null = null;

  constructor(private socket: Socket) {}

  /** A controller's page is open, until the function it returns is called. */
  watch(): () => void {
    this.pages++;
    const ask = () => this.watching() && this.ask();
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
    this.stopWaiting();
    if (this.socket.ping()) this.waiting = setTimeout(() => this.unanswered(HEARD_MS), HEARD_MS);
    else this.socket.renew();
  }

  private ask(): boolean {
    if (!this.socket.ping()) return false;
    this.waiting ??= setTimeout(() => this.unanswered(DEAD_MS), HEARD_MS);
    return true;
  }

  private unanswered(deadAfter: number) {
    this.waiting = null;
    this.lose();
    if (!this.watching()) return;
    this.waiting = setTimeout(() => {
      this.waiting = null;
      if (this.watching()) this.socket.renew();
    }, deadAfter - HEARD_MS);
  }

  /** After each of a controller's commands: one that could not be sent tries the server again, and is not sent then either. */
  pressed(sent: boolean) {
    const open = this.ask();
    if (!sent) this.lose();
    if (!open && this.watching()) this.socket.renew();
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
