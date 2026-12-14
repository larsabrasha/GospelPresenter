import { LIVE_PING, LIVE_PONG, type WatchEvent } from '@gp/core';
import type { SerialQueue } from '@gp/sync/server';
import type { LiveHub } from './live-hub.ts';
import type { Viewer } from './live-viewers.ts';

// An output's socket (spec 04 §5, §6, LIVE-R35), the same on every runtime: it carries the output's events to the page
// and answers its pings. On Cloudflare it hibernates (worker-viewers.ts): the object sleeps between slides.

/** The paths of outputs' sockets: a public output, a saved screen, a temporary screen. Anonymous: the code says whose. */
export const VIEWER_SOCKET = /^\/api\/(watch|display|screen)\/[^/]+\/socket$/;

/** An output's socket as the runtime holds it. */
export interface ViewerSocketLike {
  send(text: string): void;
  close(): void;
}

/** Who an output's socket is: kept on a hibernating socket, to put the list of viewers back when the object wakes. */
export interface ViewerInfo {
  displayId: string;
  viewerId: string;
  code: string;
  screen: boolean;
  address: string;
  /** When it opened (ms), so the list is put back oldest first (OutputViewers.add gives way to the oldest). */
  at: number;
}

/** What the runtime tells an output's socket: a message came, the socket closed, or the server ends it (gone silent). */
export interface ViewerEvents {
  message(text: string): void;
  closed(): void;
  drop(): void;
}

/** The viewer the hub sends to over `sock`, and what the runtime calls as the socket goes. */
export function viewerSocket(live: LiveHub, queue: SerialQueue, info: ViewerInfo, sock: ViewerSocketLike): { viewer: Viewer; events: ViewerEvents } {
  let open = true;
  /** Off the hub's list, once: whichever end closes first. */
  const gone = () => {
    if (!open) return false;
    open = false;
    void queue.run(() => live.unwatch(info.displayId, info.viewerId, viewer)).catch(() => undefined); // the server may be closing
    return true;
  };
  const viewer: Viewer = {
    send: (e) => {
      try {
        sock.send(JSON.stringify(e));
      } catch {
        viewer.close(); // a socket that cannot be written to is gone
      }
    },
    close: () => {
      if (!gone()) return;
      // Said first: the page need not wait for the close, which local workerd never ends (WatchEvent `bye`).
      try {
        sock.send(JSON.stringify({ type: 'bye' } satisfies WatchEvent));
      } catch {
        // gone already
      }
      try {
        sock.close();
      } catch {
        // closing already: a runtime may refuse a second close
      }
    },
  };
  const events: ViewerEvents = {
    // Cloudflare answers the ping itself (setWebSocketAutoResponse); Node, and a runtime that did not, answers here.
    message: (text) => {
      if (text !== LIVE_PING) return;
      try {
        sock.send(LIVE_PONG);
      } catch {
        // closing: its close is on its way
      }
    },
    closed: () => void gone(),
    drop: () => viewer.close(),
  };
  return { viewer, events };
}

/**
 * A runtime's way to open an output's socket: from the request `c`, for `info`; `wire` makes the hub's side once the
 * socket is open. The answer is the upgrade's, or an error when the request cannot be one.
 */
export type ViewerAccept<C> = (c: C, info: ViewerInfo, wire: (sock: ViewerSocketLike) => ViewerEvents) => Response | Promise<Response>;
