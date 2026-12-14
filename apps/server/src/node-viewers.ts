import { STATUS_CODES, type IncomingMessage } from 'node:http';
import type { Duplex } from 'node:stream';
import type { Context } from 'hono';
import { WebSocketServer, type WebSocket } from 'ws';
import { STREAM_PING_MS, STREAM_SILENT_MS } from '@gp/core';
import type { ViewerAccept, ViewerEvents, ViewerSocketLike } from './viewer-socket.ts';

// Outputs' sockets on the Node server (LIVE-R35). Hono's Node adapter never sees an upgrade, so one is handed to the app
// as a request whose bindings carry a way to open the socket: the output's route checks the code as it would any
// request's and opens it, or answers, and that answer is written to the raw socket.

/** The bindings an upgrade reaches the app with: Hono's Node ones, and the way to open the socket. */
interface ViewerBindings {
  incoming: IncomingMessage;
  outgoing: undefined;
  openViewer?: (wire: (sock: ViewerSocketLike) => ViewerEvents) => void;
}

/** What `nodeViewers` hands an upgrade to: the server's Hono app. */
export interface FetchApp {
  fetch(request: Request, env: ViewerBindings): Response | Promise<Response>;
}

/** The Node server's way to open an output's socket: only on an upgrade; a plain request is told to upgrade. */
export const nodeViewerAccept: ViewerAccept<Context> = (c, _info, wire) => {
  const open = (c.env as Partial<ViewerBindings> | undefined)?.openViewer;
  if (!open) return c.json({ error: 'upgrade-required' }, 426);
  open(wire);
  return c.body(null, 204); // written nowhere: the socket is open
};

/** Pages' pings only, and the odd word: a page sends nothing larger. */
const MAX_PAYLOAD = 1024;

export function nodeViewers() {
  const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_PAYLOAD });
  /** Each open socket's last word, so one gone silent (a router that lost its state) is let go. */
  const heard = new Map<WebSocket, { at: number; events: ViewerEvents }>();
  const sweep = setInterval(() => {
    const now = Date.now();
    for (const [ws, h] of heard) {
      if (now - h.at <= STREAM_SILENT_MS) continue;
      h.events.drop();
      ws.terminate();
    }
  }, STREAM_PING_MS);
  sweep.unref();

  const open = (req: IncomingMessage, socket: Duplex, head: Buffer, wire: (sock: ViewerSocketLike) => ViewerEvents) =>
    wss.handleUpgrade(req, socket, head, (ws) => {
      ws.on('error', () => undefined); // a frame refused: its close follows
      const events = wire({ send: (text) => ws.send(text), close: () => ws.close(1000) });
      const h = { at: Date.now(), events };
      heard.set(ws, h);
      ws.on('message', (data) => {
        h.at = Date.now();
        events.message(String(data));
      });
      ws.on('close', () => {
        heard.delete(ws);
        events.closed();
      });
    });

  return {
    /** An upgrade to an output's socket, through `app`: opened, or the app's answer written and the socket ended. */
    async upgrade(app: FetchApp, req: IncomingMessage, socket: Duplex, head: Buffer): Promise<void> {
      const headers = new Headers();
      for (const [k, v] of Object.entries(req.headers)) if (typeof v === 'string') headers.set(k, v);
      const request = new Request(new URL(req.url ?? '/', `http://${req.headers.host ?? 'local'}`), { headers });
      let opened = false;
      const res = await app.fetch(request, {
        incoming: req,
        outgoing: undefined,
        openViewer: (wire) => {
          opened = true;
          open(req, socket, head, wire);
        },
      });
      if (opened) return;
      const body = await res.text();
      const type = res.headers.get('content-type') ?? 'text/plain';
      socket.end(`HTTP/1.1 ${res.status} ${STATUS_CODES[res.status] ?? ''}\r\ncontent-type: ${type}\r\ncontent-length: ${Buffer.byteLength(body)}\r\nconnection: close\r\n\r\n${body}`);
    },
    close() {
      clearInterval(sweep);
      for (const c of wss.clients) c.terminate();
      wss.close();
    },
  };
}
