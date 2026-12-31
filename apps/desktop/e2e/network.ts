// One device's network to the host, as a TCP proxy a test can cut (docs/robustness-testing.md, "Chaos on a Sunday"):
// a desktop client given its address as its server, or a browser page opened at it, reaches the host only through it.
import { createServer, connect, type Socket } from 'node:net';
import type { Page } from '@playwright/test';
import { testPort } from './apps.ts';

export interface Link {
  /** The host's base address as the device reaches it, through this link. */
  base: string;
  /** The network goes: every open connection breaks, and a new one is refused, as when a Wi-Fi drops. */
  cut(): void;
  /**
   * Nothing gets through and nobody is told: connections stay open, and what is sent waits, as TCP's resends do. A new
   * connection hangs, also once the network is back, as the resends of its first packet are a minute apart by then.
   */
  silence(): void;
  /** The network is back: connections go through again. */
  restore(): void;
  close(): Promise<void>;
}

/** A link to the host at `target` (its base address); the host may stop and start again behind it. */
export async function link(target: string): Promise<Link> {
  const to = new URL(target);
  const open = new Set<Socket>();
  let down = false;
  const hanging = new Set<Socket>();
  let silent = false;
  const server = createServer((device) => {
    if (down) return device.destroy();
    if (silent) {
      hanging.add(device);
      return void device.on('error', () => device.destroy()).pause();
    }
    const host = connect(Number(to.port), to.hostname);
    open.add(device).add(host);
    const drop = () => {
      device.destroy();
      host.destroy();
      open.delete(device);
      open.delete(host);
    };
    device.on('error', drop).on('close', drop);
    host.on('error', drop).on('close', drop);
    // Read by hand rather than piped, so `silence` can leave what comes unread.
    device.on('data', (bytes) => host.write(bytes));
    host.on('data', (bytes) => device.write(bytes));
  });
  const port = testPort();
  await new Promise<void>((resolve, reject) => server.once('error', reject).listen(port, '127.0.0.1', resolve));
  return {
    base: `${to.protocol}//127.0.0.1:${port}`,
    cut() {
      down = true;
      for (const s of open) s.destroy();
      open.clear();
    },
    silence() {
      silent = true;
      for (const s of open) s.pause();
    },
    restore() {
      down = silent = false;
      for (const s of open) s.resume();
    },
    close: () =>
      new Promise((resolve) => {
        for (const s of [...open, ...hanging]) s.destroy();
        server.close(() => resolve());
      }),
  };
}

/**
 * A page's live socket, as a network a test can silence: nothing gets through either way, and nobody is told, as behind
 * a router that lost its state; what is said meanwhile is lost, and a new socket opens only once it is over. Called
 * before the page is opened.
 */
export async function liveNetwork(page: Page): Promise<{ silence(): void; restore(): void }> {
  let silent = false;
  let over = Promise.resolve();
  let restore = () => {};
  await page.routeWebSocket(/\/api\/live\/socket/, async (device) => {
    await over;
    const host = device.connectToServer();
    device.onMessage((m) => silent || host.send(m));
    host.onMessage((m) => silent || device.send(m));
  });
  return {
    silence() {
      silent = true;
      over = new Promise((resolve) => (restore = resolve));
    },
    restore() {
      silent = false;
      restore();
    },
  };
}
