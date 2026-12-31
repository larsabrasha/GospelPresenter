import type { Context } from 'hono';
import { STREAM_SILENT_MS } from '@gp/core';
import type { SerialQueue } from '@gp/sync/server';
import type { LiveHub } from './live-hub.ts';
import { viewerSocket, type ViewerAccept, type ViewerEvents, type ViewerInfo, type ViewerSocketLike } from './viewer-socket.ts';
import { closeWith, socketsOf } from './worker-live.ts';

// Outputs' sockets in an organisation's Durable Object (LIVE-R35): hibernatable, so the object sleeps between slides
// and is not billed while a TV waits. Who each socket is lives on it (ViewerInfo). The hub's list of viewers is in
// memory and goes as the object sleeps, so a woken object puts it back from the sockets before anything else runs.
// The runtime answers the pages' pings without waking it; the object's alarm lets go of a socket whose pings stopped.

/**
 * How long after a socket opened, or the last look, the alarm looks for sockets gone silent. Each look wakes the
 * object, billed until it sleeps again, so a TV left on all week costs a look every 5 minutes, not every minute; a
 * screen whose network went without a word shows Online up to that long (Lars, 2026-12-14).
 */
const VIEWER_SWEEP_MS = 5 * 60_000;

/** Who a socket is, and whether the server closed it (`closed`): the hub let that one go already. */
const infoOf = (ws: WebSocket) => ws.deserializeAttachment() as ViewerInfo & { closed?: true };
/**
 * Whether `ws` is still the hub's: the runtime goes on listing a socket while and after it closes (local workerd never
 * ends one its object closed), and one the server closed must not come back as a viewer. One the page closed is: its
 * close, which may be what woke the object, lets it go as it should (grace, switch-off). Not told by readyState, whose
 * value as the object wakes for a close is not known on Cloudflare.
 */
const isKept = (ws: WebSocket) => !infoOf(ws).closed;
const sockOf = (ws: WebSocket): ViewerSocketLike => ({
  send: (text) => ws.send(text),
  close: () => closeWith(ws, { ...infoOf(ws), closed: true }, 1000, 'closing'),
});

export class WorkerViewers {
  private events = new Map<WebSocket, ViewerEvents>();

  /** `arm`: sets the object's alarm again, once a socket opened. */
  constructor(
    private ctx: DurableObjectState,
    live: LiveHub,
    queue: SerialQueue,
    private arm: () => Promise<void>,
  ) {
    // The list as it was before the object slept, oldest first (OutputViewers.add gives way to the oldest).
    for (const ws of socketsOf(ctx, 'viewer').filter(isKept).toSorted((a, b) => infoOf(a).at - infoOf(b).at)) {
      const info = infoOf(ws);
      const { viewer, events } = viewerSocket(live, queue, info, sockOf(ws));
      live.restoreViewer(info.displayId, info.viewerId, { viewer, code: info.code, screen: info.screen, address: info.address });
      this.events.set(ws, events);
    }
  }

  /** Opens an output's socket, hibernatable, with who it is on it; a request that is no upgrade is told to be one. */
  accept: ViewerAccept<Context> = async (c, info, wire) => {
    if (c.req.header('upgrade')?.toLowerCase() !== 'websocket') return c.json({ error: 'upgrade-required' }, 426);
    const pair = new WebSocketPair();
    this.ctx.acceptWebSocket(pair[1], ['viewer']);
    pair[1].serializeAttachment(info);
    this.events.set(pair[1], wire(sockOf(pair[1])));
    await this.arm();
    return new Response(null, { status: 101, webSocket: pair[0] });
  };

  message(ws: WebSocket, text: string): void {
    this.events.get(ws)?.message(text);
  }

  closed(ws: WebSocket): void {
    this.events.get(ws)?.closed();
    this.events.delete(ws);
  }

  /** Lets go of the sockets whose page has not pinged for STREAM_SILENT_MS: its network is gone without a word. */
  sweep(now = Date.now()): void {
    for (const ws of socketsOf(this.ctx, 'viewer').filter(isKept)) {
      const last = Math.max(this.ctx.getWebSocketAutoResponseTimestamp(ws)?.getTime() ?? 0, infoOf(ws).at);
      if (now - last <= STREAM_SILENT_MS) continue;
      this.events.get(ws)?.drop();
      this.events.delete(ws);
    }
  }

  /** When the alarm should look again; null while no output's socket is open. */
  due(): number | null {
    return socketsOf(this.ctx, 'viewer').some(isKept) ? Date.now() + VIEWER_SWEEP_MS : null;
  }
}
