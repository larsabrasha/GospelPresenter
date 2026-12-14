// An anonymous output's socket (spec 04 §5, §6, LIVE-R35), for the server tests.
import { LIVE_PING, LIVE_PONG, type WatchEvent } from '@gp/core';
import type { Harness } from './harness.ts';

/** What a socket heard: its events, and how many pongs. */
interface Heard {
  events: WatchEvent[];
  pongs: number;
  ended: boolean;
}

/** An anonymous viewer's socket, keeping every event it got. */
export class Viewer {
  private constructor(
    /** 200 once the socket opened, else the status its upgrade was refused with. */
    readonly status: number,
    private ws: WebSocket,
    private heard: Heard,
  ) {}

  /** A public output's viewer; `kind` 'display' or 'screen' follows a screen instead (spec 04 §5). */
  static async open(h: Harness, code: string, viewerId = randomViewer(), kind: 'watch' | 'display' | 'screen' = 'watch'): Promise<Viewer> {
    const url = `${h.url}/api/${kind}/${code}/socket?v=${viewerId}`;
    // The runtime's WebSocket, as a page's: it closes when the server's close arrives.
    const ws = new WebSocket(url.replace(/^http/, 'ws'));
    const heard: Heard = { events: [], pongs: 0, ended: false };
    // Listening before it opens: the current state comes at once.
    ws.addEventListener('message', (e) => {
      const text = String(e.data);
      const event = text === LIVE_PONG ? null : (JSON.parse(text) as WatchEvent);
      if (!event) heard.pongs++;
      else if (event.type === 'bye') heard.ended = true; // as a page takes it: closed, whenever the close itself comes
      else heard.events.push(event);
    });
    ws.addEventListener('close', () => (heard.ended = true));
    const opened = await new Promise<boolean>((resolve) => {
      ws.addEventListener('open', () => resolve(true));
      ws.addEventListener('error', () => resolve(false));
    });
    if (opened) return new Viewer(200, ws, heard);
    // A refused upgrade shows no status: the same address asked plainly answers what refused it.
    heard.ended = true;
    return new Viewer((await fetch(url)).status, ws, heard);
  }

  get events(): WatchEvent[] {
    return this.heard.events;
  }

  get ended(): boolean {
    return this.heard.ended;
  }

  get pongs(): number {
    return this.heard.pongs;
  }

  /** Pings as a page does; the answer counts in `pongs`. */
  ping() {
    this.ws.send(LIVE_PING);
  }

  async next(match: (e: WatchEvent) => boolean, from = 0): Promise<WatchEvent> {
    const deadline = Date.now() + 5000;
    for (;;) {
      const found = this.events.slice(from).find(match);
      if (found) return found;
      if (Date.now() > deadline) throw new Error(`no matching event; got ${JSON.stringify(this.events)}`);
      await new Promise((r) => setTimeout(r, 20));
    }
  }

  last(): WatchEvent | undefined {
    return this.events.filter((e) => e.type !== 'meta').at(-1);
  }

  async waitEnded() {
    const deadline = Date.now() + 5000;
    while (!this.ended) {
      if (Date.now() > deadline) throw new Error('the socket did not close');
      await new Promise((r) => setTimeout(r, 20));
    }
  }

  close() {
    this.ws.close();
  }
}

export const randomViewer = () => [...crypto.getRandomValues(new Uint8Array(8))].map((b) => b.toString(16).padStart(2, '0')).join('');
