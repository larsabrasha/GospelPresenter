import type { IncomingMessage } from 'node:http';
import type { Duplex } from 'node:stream';
import { WebSocketServer, type WebSocket } from 'ws';
import { LIVE_MESSAGE_MAX, type Role } from '@gp/core';
import type { SerialQueue } from '@gp/sync/server';
import { authenticate, credentials, deviceOf, WS_PROTOCOL, type Pairing } from './auth/index.ts';
import type { Accounts } from './global/index.ts';
import type { LiveHub, LiveSocket } from './live-hub.ts';
import { endIfGone, LIVE_SWEEP_MIN_MS, liveTokenHash, recheckDue } from './live-session.ts';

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
}

/**
 * A live message is at most LIVE_MESSAGE_MAX characters, three bytes each at most in UTF-8: anything larger is refused
 * before it is read whole, with 1009, rather than ws's own 100 MB.
 */
const MAX_PAYLOAD = 3 * LIVE_MESSAGE_MAX + 1024;

export function nodeSockets(deps: { accounts: Accounts; pairing?: Pairing; openOrg: (orgId: string) => SocketOrg; checkMs: number }) {
  const { accounts, checkMs } = deps;
  // Credentials arrive as subprotocols (see `credentials`); the answer names only WS_PROTOCOL.
  const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_PAYLOAD, handleProtocols: (offered) => (offered.has(WS_PROTOCOL) ? WS_PROTOCOL : false) });
  const sessions = new Map<WebSocket, LiveSession>();
  const recheck = (ws: WebSocket, s: LiveSession) => {
    s.checkedAt = Date.now();
    return endIfGone(accounts, s.tokenHash, s.who, (code, reason) => ws.close(code, reason));
  };
  // A socket that sends nothing is checked too: every half interval, those due.
  const sweep = setInterval(() => {
    for (const [ws, s] of sessions) if (recheckDue(s.checkedAt, checkMs)) void recheck(ws, s);
  }, Math.max(checkMs / 2, LIVE_SWEEP_MIN_MS));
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
    if (url.pathname !== '/api/sync/poke' && url.pathname !== '/api/live/socket') return void socket.destroy();
    const headers = new Headers();
    for (const [k, v] of Object.entries(req.headers)) if (typeof v === 'string') headers.set(k, v);
    const request = new Request(url, { headers });
    if (deps.pairing && !(await deviceOf(request, accounts, deps.pairing))) return void socket.destroy();
    const caller = await authenticate(request, accounts);
    if (caller instanceof Response) return void socket.destroy();
    const org = deps.openOrg(caller.orgId);
    if (url.pathname === '/api/live/socket') {
      // Live sessions (spec 04): every call runs in the organisation's queue, never inside a mutation.
      const tokenHash = await liveTokenHash(credentials(request).token);
      return void accept(req, socket, head, (ws) => {
        const s: LiveSocket = { id: crypto.randomUUID(), userId: caller.ctx.userId, role: caller.ctx.role, owns: [], send: (m) => ws.send(m) };
        const session: LiveSession = { orgId: caller.orgId, tokenHash, who: caller.ctx, checkedAt: Date.now() };
        org.liveSockets.set(ws, s);
        sessions.set(ws, session);
        // A failure here is a closing server: the socket is going with it.
        const run = (fn: () => void) => void org.queue.run(fn).catch(() => undefined);
        run(() => org.live.opened(s));
        ws.on('message', (data) => {
          run(() => org.live.message(s, String(data)));
          if (recheckDue(session.checkedAt, checkMs)) void recheck(ws, session);
        });
        ws.on('close', () => {
          org.liveSockets.delete(ws);
          sessions.delete(ws);
          run(() => org.live.closed(s));
        });
      });
    }
    const clientId = url.searchParams.get('clientId') ?? '';
    accept(req, socket, head, (ws) => {
      org.sockets.set(ws, clientId);
      ws.on('close', () => org.sockets.delete(ws));
    });
  }

  return {
    /** The servers' 'upgrade' listener: it never rejects, and a socket it cannot let in is destroyed. */
    onUpgrade(req: IncomingMessage, socket: Duplex, head: Buffer) {
      upgrade(req, socket, head).catch(() => socket.destroy());
    },
    /** Checks `userId`'s live sockets in `orgId` at once: they were signed out, removed or given another role. */
    async recheckUser(orgId: string, userId: string) {
      await Promise.all([...sessions].filter(([, s]) => s.orgId === orgId && s.who.userId === userId).map(([ws, s]) => recheck(ws, s)));
    },
    close() {
      clearInterval(sweep);
      for (const c of wss.clients) c.terminate();
      wss.close();
    },
  };
}
