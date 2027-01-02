import type { IncomingMessage } from 'node:http';
import type { Duplex } from 'node:stream';
import { WebSocketServer, type WebSocket } from 'ws';
import { LIVE_MESSAGE_MAX, type Role } from '@gp/core';
import type { SerialQueue } from '@gp/sync/server';
import { authenticate, credentials, deviceOf, SOCKET_PATHS, WS_PROTOCOL, type Pairing } from './auth/index.ts';
import type { Accounts } from './global/index.ts';
import { guestSocketHolds } from './guest-routes.ts';
import type { LiveHub } from './live-hub.ts';
import { nextOrder, type LiveSocket } from './live-socket.ts';
import { endIfGone, liveTokenHash, recheckDue, sweepMs } from './live-session.ts';
import { nodeViewers, type FetchApp } from './node-viewers.ts';
import { VIEWER_SOCKET } from './viewer-socket.ts';

// The Node server's websockets: the poke socket and the live socket, let in once the session (and on a desktop host,
// the device) is checked, a live socket's session checked again (live-session.ts). An upgrade is answered by nothing
// but this, so whatever it is sent ends in a socket let in or destroyed, never in a rejection that stops the process
// (the security review, 2026-12-05).

/** An organisation's sockets, as `startNodeServer` keeps them. */
export interface SocketOrg {
  sockets: Map<WebSocket, string>;
  liveSockets: Map<WebSocket, LiveSocket>;
  live: LiveHub;
  queue: SerialQueue;
}

/** A live socket's session, checked again now and then (live-session.ts). */
interface LiveSession {
  orgId: string;
  tokenHash: string | null;
  who: { userId: string; role: Role };
  checkedAt: number;
  /** The server closed it: nothing more is taken on it, though `ws` hands over what comes until the other end answers. */
  closed?: true;
  /** A live socket's: tells the hub it is gone, closed with `code`, so what it owned freezes (LIVE-R50). It owns nothing the second time. */
  gone?: (code: number) => void;
}

/**
 * A live message is at most LIVE_MESSAGE_MAX characters, three bytes each at most in UTF-8: anything larger is refused
 * before it is read whole, with 1009, rather than ws's own 100 MB.
 */
const MAX_PAYLOAD = 3 * LIVE_MESSAGE_MAX + 1024;

/** `app`: the server's Hono app, which an output's socket is opened through (node-viewers.ts). */
export function nodeSockets(deps: { accounts: Accounts; pairing?: Pairing; openOrg: (orgId: string) => SocketOrg; checkMs: number; app: () => FetchApp }) {
  const { accounts, checkMs } = deps;
  const viewers = nodeViewers();
  // Credentials arrive as subprotocols (see `credentials`); the answer names only WS_PROTOCOL.
  const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_PAYLOAD, handleProtocols: (offered) => (offered.has(WS_PROTOCOL) ? WS_PROTOCOL : false) });
  const sessions = new Map<WebSocket, LiveSession>();
  const recheck = (ws: WebSocket, s: LiveSession) => {
    s.checkedAt = Date.now();
    return endIfGone(accounts, s.tokenHash, s.who, (code, reason) => {
      s.closed = true;
      ws.close(code, reason);
      s.gone?.(code); // now, not first when the other end answers
    });
  };
  // A socket that sends nothing is checked too: every half interval, those due.
  const sweep = setInterval(() => {
    for (const [ws, s] of sessions) if (recheckDue(s.checkedAt, checkMs)) void recheck(ws, s);
  }, sweepMs(checkMs));
  sweep.unref();

  /** A frame ws refuses (one over MAX_PAYLOAD, a broken one) is an 'error' before the close: unheard, it would stop the process. */
  const accept = (req: IncomingMessage, socket: Duplex, head: Buffer, opened: (ws: WebSocket) => void) =>
    wss.handleUpgrade(req, socket, head, (ws) => {
      ws.on('error', () => undefined);
      opened(ws);
    });

  async function upgrade(req: IncomingMessage, socket: Duplex, head: Buffer) {
    const raw = req.url ?? '/';
    if (!URL.canParse(raw, 'http://local')) return void socket.destroy();
    const url = new URL(raw, 'http://local');
    // An output's socket is anonymous: its code is checked by the output's route, as for its other requests.
    if (VIEWER_SOCKET.test(url.pathname)) return viewers.upgrade(deps.app(), req, socket, head);
    if (!SOCKET_PATHS.includes(url.pathname)) return void socket.destroy();
    const headers = new Headers();
    for (const [k, v] of Object.entries(req.headers)) if (typeof v === 'string') headers.set(k, v);
    const request = new Request(url, { headers });
    if (deps.pairing && !(await deviceOf(request, accounts, deps.pairing))) return void socket.destroy();
    const caller = await authenticate(request, accounts, { kiosk: true }); // a kiosk owns its session (LIVE-R53)
    if (caller instanceof Response) return void socket.destroy();
    const org = deps.openOrg(caller.orgId);
    if (!(await guestSocketHolds(org, caller.ctx.userId, credentials(request).token ?? null))) return void socket.destroy();
    if (url.pathname === '/api/live/socket') {
      // Live sessions (spec 04): every call runs in the organisation's queue, never inside a mutation.
      const tokenHash = await liveTokenHash(credentials(request).token);
      return void accept(req, socket, head, (ws) => {
        const order = nextOrder([...org.liveSockets.values()]);
        const s: LiveSocket = { id: crypto.randomUUID(), userId: caller.ctx.userId, role: caller.ctx.role, tokenHash, order, owns: [], send: (m) => ws.send(m) };
        // A failure here is a closing server: the socket is going with it.
        const run = (fn: () => void) => void org.queue.run(fn).catch(() => undefined);
        const gone = (code: number) => run(() => org.live.closed(s, code));
        const session: LiveSession = { orgId: caller.orgId, tokenHash, who: caller.ctx, checkedAt: Date.now(), gone };
        org.liveSockets.set(ws, s);
        sessions.set(ws, session);
        run(() => org.live.opened(s));
        ws.on('message', (data) => {
          run(() => (session.closed ? undefined : org.live.message(s, String(data))));
          if (recheckDue(session.checkedAt, checkMs)) void recheck(ws, session);
        });
        ws.on('close', (code) => {
          org.liveSockets.delete(ws);
          sessions.delete(ws);
          gone(code);
        });
      });
    }
    const clientId = url.searchParams.get('clientId') ?? '';
    // A kiosk's poke socket is checked as its live one, so Koppla från closes it too (AUTH-R21).
    const kiosk: LiveSession | null = caller.kiosk ? { orgId: caller.orgId, tokenHash: await liveTokenHash(credentials(request).token), who: caller.ctx, checkedAt: Date.now() } : null;
    accept(req, socket, head, (ws) => {
      org.sockets.set(ws, clientId);
      if (kiosk) sessions.set(ws, kiosk);
      ws.on('close', () => {
        org.sockets.delete(ws);
        sessions.delete(ws);
      });
    });
  }

  return {
    /** The servers' 'upgrade' listener: it never rejects, and a socket it cannot let in is destroyed. */
    onUpgrade(req: IncomingMessage, socket: Duplex, head: Buffer) {
      upgrade(req, socket, head).catch(() => socket.destroy());
    },
    /**
     * Checks `userId`'s live sockets in `orgId` at once: they were signed out, removed or given another role, or the
     * kiosk was disconnected. `restart`: a kiosk's Starta om (LIVE-R59), sent to its sockets instead; true when one heard it.
     */
    async recheckUser(orgId: string, userId: string, restart = false): Promise<boolean | void> {
      if (restart) return deps.openOrg(orgId).queue.run(() => deps.openOrg(orgId).live.restartKiosk(userId));
      await Promise.all([...sessions].filter(([, s]) => s.orgId === orgId && s.who.userId === userId).map(([ws, s]) => recheck(ws, s)));
    },
    close() {
      clearInterval(sweep);
      viewers.close();
      for (const c of wss.clients) c.terminate();
      wss.close();
    },
  };
}
