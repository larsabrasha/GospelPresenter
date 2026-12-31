import { vi } from 'vitest';

/** The organisation's live socket (live/remote.ts), made here: a test opens, answers and closes it. Imported before remote.ts. */
export class FakeSocket extends EventTarget {
  static CONNECTING = 0;
  static OPEN = 1;
  static made: FakeSocket[] = [];
  /** The network is cut: each new one closes at once. */
  static cut = false;
  /** How long each new one takes to open; null: until the test opens it. */
  static opensAfter: number | null = null;
  readyState = 0;
  sent: unknown[] = [];
  /** Answers each ping at once, as a server that is there does. */
  answers = false;
  /** How long its answers take, on a slow network. */
  delay = 0;
  /** Closed from here, says nothing of it, as a browser waiting for the other end. */
  lingers = false;
  constructor() {
    super();
    FakeSocket.made.push(this);
    if (FakeSocket.cut) queueMicrotask(() => this.close());
    else if (FakeSocket.opensAfter !== null) setTimeout(() => this.readyState === 0 && this.open(), FakeSocket.opensAfter);
  }
  open() {
    this.readyState = 1;
    this.dispatchEvent(new Event('open'));
  }
  send(data: string) {
    const m = JSON.parse(data) as { type: string };
    this.sent.push(m);
    if (!this.answers || m.type !== 'ping') return;
    const pong = () => this.answer({ type: 'pong' });
    if (this.delay) setTimeout(pong, this.delay);
    else queueMicrotask(pong);
  }
  close() {
    if (this.lingers) return void (this.readyState = 2);
    this.readyState = 3;
    this.dispatchEvent(new Event('close'));
  }
  answer(m: unknown) {
    this.dispatchEvent(Object.assign(new Event('message'), { data: JSON.stringify(m) }));
  }
}
vi.stubGlobal('WebSocket', FakeSocket);
vi.stubGlobal('location', { origin: 'http://kyrkan.local' });
vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined, removeItem: () => undefined });
