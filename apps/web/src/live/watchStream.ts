import { LIVE_PING, LIVE_PONG, liveReconnectDelay, STREAM_PING_MS, STREAM_SILENT_MS, type WatchEvent } from '@gp/core';

// An output's socket (spec 04 §5, §6, LIVE-R35): the output's events, current state first. It pings the server every
// STREAM_PING_MS, so a socket the network dropped without a word is told by its silence; on Cloudflare the runtime
// answers, and the organisation's object sleeps between slides. A socket that closed or failed is opened again with
// the backoff of LIVE-R51, until the code turns out not to exist.

/** The part of WebSocket this uses, so a test can stand in for it. */
export interface StreamSocket {
  readonly readyState: number;
  send(text: string): void;
  addEventListener(type: 'open' | 'close', fn: () => void): void;
  addEventListener(type: 'message', fn: (e: MessageEvent<string>) => void): void;
  close(): void;
}

export interface StreamDeps {
  open(url: string): StreamSocket;
  /** The status of the output's `/exists`, or null when the server cannot be reached. */
  exists(): Promise<number | null>;
  later(fn: () => void, ms: number): unknown;
  /** The clock (Date.now). */
  now?(): number;
}

/**
 * How long a page waits to open its socket again while the server cannot be reached at all, as EventSource did by
 * itself before the socket: a TV is back within seconds of its host, before the operator's app switches it on, which
 * an offline screen refuses (the chaos test, 2026-12-14). A server that answers gets LIVE-R51's backoff.
 */
const UNREACHABLE_RETRY_MS = 3000;

/** How long a screen told `full` waits before it asks again, the nth time (the last value from then on). */
const FULL_RETRY_MS = [20_000, 40_000, 80_000, 160_000, 300_000];

const OPEN = 1;

/**
 * `retryWhenFull`: a paired screen told `full` (its place taken by a newer socket from its address) asks again after
 * FULL_RETRY_MS, rather than stopping as a phone does, so a TV whose Wi-Fi blinked comes back without a reload.
 */
export function followStream(
  url: string,
  on: { event: (e: WatchEvent) => void; notFound: () => void; retryWhenFull?: boolean },
  deps: StreamDeps,
): () => void {
  let socket: StreamSocket | null = null;
  let stopped = false;
  let attempt = 0;
  let fullAttempt = 0;
  const now = deps.now ?? Date.now;
  let heard = now();
  const hear = () => (heard = now());

  const stop = () => {
    stopped = true;
    socket?.close();
    socket = null;
  };

  /** `s` closed, and a new socket opened after `ms`. */
  const again = (s: StreamSocket, ms: number) => {
    s.close();
    if (socket === s) socket = null;
    deps.later(connect, ms);
  };

  // Closed by the server, the network or a refused upgrade alike: a code that does not exist, or no longer does (a new
  // code, a deleted output), would retry forever, so `/exists` says which.
  const ended = (s: StreamSocket) => {
    if (stopped || socket !== s) return;
    socket = null;
    s.close();
    void deps.exists().then((status) => {
      if (stopped) return;
      if (status === 404) {
        stop();
        on.notFound();
      } else deps.later(connect, status === null ? UNREACHABLE_RETRY_MS : liveReconnectDelay(attempt++));
    });
  };

  const connect = () => {
    if (stopped) return;
    const s = deps.open(url);
    socket = s;
    hear();
    s.addEventListener('open', () => {
      attempt = 0;
      hear();
    });
    s.addEventListener('message', (e) => {
      if (socket !== s) return;
      hear();
      if (e.data === LIVE_PONG) return;
      let m: WatchEvent;
      try {
        m = JSON.parse(e.data) as WatchEvent;
      } catch {
        return;
      }
      if (m.type === 'bye') return ended(s); // the server is closing it: no need to wait for the close
      on.event(m);
      if (m.type === 'meta') fullAttempt = 0; // let in: the next `full` waits the shortest again
      if (m.type === 'full' && on.retryWhenFull) again(s, FULL_RETRY_MS[Math.min(fullAttempt++, FULL_RETRY_MS.length - 1)]!);
      else if (m.type === 'full' || m.type === 'unpaired') stop(); // too many watching, or let go: do not hammer the server
    });
    s.addEventListener('close', () => ended(s));
  };

  // Every ping's time: a ping on an open socket, and a socket silent past STREAM_SILENT_MS opened again.
  const watch = () =>
    deps.later(() => {
      if (stopped) return;
      if (socket && now() - heard > STREAM_SILENT_MS) {
        const s = socket;
        socket = null;
        s.close();
        connect();
      } else if (socket?.readyState === OPEN) socket.send(LIVE_PING);
      watch();
    }, STREAM_PING_MS);
  watch();
  connect();
  return stop;
}
