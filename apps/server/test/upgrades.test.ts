// Websocket upgrades against what a stranger may send (the security review, 2026-12-05): only a signed-in caller's poke
// and live sockets are opened, on every adapter; on Node an upgrade it cannot read and a message far over the live
// protocol's limit are closed, and the server goes on.
import { connect } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { LIVE_MESSAGE_MAX } from '@gp/core';
import { device, pokeProtocols, setRole, startAdapter, type AdapterName, type Harness } from './harness.ts';
import { Window } from './live-window.ts';

const adapters = (process.env.SYNC_ADAPTERS ?? 'node,node-sqlite,workers').split(',').filter((a) => a !== 'remote') as AdapterName[];

/** Whether a websocket to `path` opens. */
function opens(h: Harness, path: string, protocols?: string[]): Promise<boolean> {
  const ws = new WebSocket(h.url.replace(/^http/, 'ws') + path, protocols);
  return new Promise((resolve) => {
    ws.addEventListener('open', () => {
      ws.close();
      resolve(true);
    });
    ws.addEventListener('error', () => resolve(false));
  });
}

/** Sends `request` on a raw TCP socket and resolves once the server has closed it. */
function rawRequest(url: string, request: string): Promise<void> {
  const { hostname, port } = new URL(url);
  return new Promise((resolve, reject) => {
    const socket = connect(Number(port), hostname, () => socket.write(request));
    socket.on('error', reject);
    socket.on('data', () => undefined);
    socket.on('close', () => resolve());
  });
}

describe.each(adapters)('%s adapter: which websockets open', (adapterName) => {
  let h: Harness;
  let org: string;
  beforeAll(async () => {
    h = await startAdapter(adapterName);
    org = `org-${crypto.randomUUID()}`;
    await setRole(h, 'anna', org, 'admin');
  }, 60_000);
  afterAll(async () => {
    await h?.close();
  });

  it('opens a member’s poke socket', async () => {
    expect(await opens(h, '/api/sync/poke?clientId=c1', pokeProtocols(h, org, 'anna'))).toBe(true);
  });

  it('refuses a websocket on a public output’s address other than its socket, which anyone with its code reaches', async () => {
    const admin = await device(h, org, 'anna', 'admin');
    await admin.client.mutate('createDisplay', { id: 'D1', name: 'Kyrkkaffet', code: 'upgrade', kind: 'public' });
    await admin.client.sync();
    await admin.client.close();

    expect(await opens(h, '/api/watch/upgrade/exists')).toBe(false);
  });

  it('refuses a member’s websocket on an address that is neither the poke nor the live socket', async () => {
    expect(await opens(h, '/api/sync/pull', pokeProtocols(h, org, 'anna'))).toBe(false);
  });
});

describe.each(adapters.filter((a) => a.startsWith('node')))('%s adapter: what Node’s websockets are sent', (adapterName) => {
  let h: Harness;
  beforeAll(async () => {
    h = await startAdapter(adapterName);
  }, 60_000);
  afterAll(async () => {
    await h?.close();
  });

  it('closes an upgrade whose path cannot be read, and goes on answering', async () => {
    const upgrade = 'GET //[ HTTP/1.1\r\nHost: x\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\nSec-WebSocket-Version: 13\r\n\r\n';

    await rawRequest(h.url, upgrade);

    expect((await fetch(`${h.url}/api/auth/state`)).status).toBe(200);
  });

  it('closes a live socket whose message is far over the live protocol limit', async () => {
    const org = `org-${crypto.randomUUID()}`;
    await setRole(h, 'anna', org, 'admin');
    const w = await Window.open(h, org, 'anna');
    const closed = new Promise<number>((resolve) => w.ws.addEventListener('close', (e) => resolve(e.code)));

    w.ws.send('x'.repeat(4 * LIVE_MESSAGE_MAX));

    expect(await closed).toBe(1009);
  });
});
