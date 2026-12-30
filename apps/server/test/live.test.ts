// Remote control against every server adapter (spec 04 §2, ADR 0004): the
// owner reports, a controller's command reaches the owner only, and losing
// the owner freezes the session until it reports again or someone ends it.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PROTOCOL_VERSION, SCHEMA_VERSION, type RemoteControlPolicy } from '@gp/core';
import { api, setRole, startAdapter, waitFor, type AdapterName, type Harness } from './harness.ts';
import { ownState, Window } from './live-window.ts';

const adapters = (process.env.SYNC_ADAPTERS ?? 'node,node-sqlite,workers').split(',') as AdapterName[];

const state = ownState;

describe.each(adapters)('%s adapter: live sessions and remote control', (adapterName) => {
  let h: Harness;
  let org: string;
  const open: Window[] = [];
  const win = async (user: string, inOrg = org) => {
    const w = await Window.open(h, inOrg, user);
    open.push(w);
    return w;
  };

  /** An admin sets the organisation's remote control policy, as the settings page does. */
  const setPolicy = async (policy: RemoteControlPolicy) => {
    const body = { protocol: PROTOCOL_VERSION, schemaVersion: SCHEMA_VERSION, clientId: crypto.randomUUID(), mutations: [{ id: 1, name: 'setRemoteControl', v: 1, args: { policy } }] };
    const r = await api<{ results: unknown[] }>(h, 'POST', '/api/sync/push', { user: 'anna', org, body });
    expect(r.body.results).toEqual([]);
  };

  beforeAll(async () => {
    h = await startAdapter(adapterName);
  }, 60_000);
  afterAll(async () => {
    for (const w of open.splice(0)) w.close();
    await h?.close();
  });
  beforeEach(async () => {
    for (const w of open.splice(0)) w.close();
    org = `org-${crypto.randomUUID()}`;
    await setRole(h, 'anna', org, 'admin');
    await setRole(h, 'bo', org, 'user');
  });

  it('an owner reports; every member sees the session; a command reaches the owner and its echo settles it (LIVE-A23, A33)', async () => {
    const owner = await win('anna');
    const phone = await win('bo');
    owner.send({ type: 'own', state: state('S1') });
    const [seen] = await phone.sessions((s) => s.length === 1);
    expect(seen).toEqual({
      id: 'S1',
      presentationId: 'P',
      presentationName: 'Söndag',
      deviceName: 'Datorn i kyrksalen',
      remote: true,
      ownerOnline: true,
      pointer: { itemId: 'I1', partIndex: 0, black: false, overlayId: null, rev: 1 },
      outputs: [],
      audio: null,
      video: null,
    });

    phone.send({ type: 'set', sessionId: 'S1', change: { itemId: 'I1', partIndex: 2, black: false } });
    expect(await owner.next((m) => m.type === 'command')).toEqual({ type: 'command', sessionId: 'S1', change: { itemId: 'I1', partIndex: 2, black: false } });
    // An overlay toggle names the overlay; the owner decides what it does (LIVE-R15).
    phone.send({ type: 'set', sessionId: 'S1', change: { itemId: 'I1', partIndex: 0, black: false, overlayId: 'O1' } });
    expect(await owner.next((m) => m.type === 'command')).toMatchObject({ change: { overlayId: 'O1' } });
    // The phone gets no command, only the owner's echo.
    owner.send({ type: 'own', state: state('S1', { pointer: { itemId: 'I1', partIndex: 2, black: false, overlayId: null, rev: 2 } }) });
    const [echoed] = await phone.sessions((s) => s[0]?.pointer.partIndex === 2);
    expect(echoed!.pointer.rev).toBe(2);
    expect(phone.messages.some((m) => m.type === 'command')).toBe(false);
  });

  it('refuses a command while remote control is off (LIVE-A22), and lets it through once it is on', async () => {
    const owner = await win('anna');
    const phone = await win('bo');
    owner.send({ type: 'own', state: state('S1', { remote: false }) });
    await phone.sessions((s) => s.length === 1);
    phone.send({ type: 'set', sessionId: 'S1', change: { itemId: 'I1', partIndex: 1, black: false } });
    expect(await phone.error()).toBe('remote-off');
    owner.send({ type: 'own', state: state('S1', { remote: true }) });
    await phone.sessions((s) => s[0]?.remote === true);
    phone.send({ type: 'set', sessionId: 'S1', change: { itemId: 'I1', partIndex: 1, black: false } });
    expect(await owner.next((m) => m.type === 'command')).toMatchObject({ change: { partIndex: 1 } });
  });

  it('under "Aldrig" refuses a command even when the window allows it', async () => {
    const owner = await win('anna');
    const phone = await win('bo');
    await setPolicy('never');
    owner.send({ type: 'own', state: state('S1', { remote: true }) });
    const [seen] = await phone.sessions((s) => s.length === 1);
    phone.send({ type: 'set', sessionId: 'S1', change: { itemId: 'I1', partIndex: 1, black: false } });
    expect([seen!.remote, await phone.error()]).toEqual([false, 'remote-off']);
  });

  it('under "Alltid" lets a command through even when the window does not allow it', async () => {
    const owner = await win('anna');
    const phone = await win('bo');
    await setPolicy('always');
    owner.send({ type: 'own', state: state('S1', { remote: false }) });
    const [seen] = await phone.sessions((s) => s.length === 1);
    phone.send({ type: 'set', sessionId: 'S1', change: { itemId: 'I1', partIndex: 1, black: false } });
    expect(seen!.remote).toBe(true);
    expect(await owner.next((m) => m.type === 'command')).toMatchObject({ change: { partIndex: 1 } });
  });

  it('a change of policy reaches a running session at once, and back to "Presentatören väljer" the window decides again', async () => {
    const owner = await win('anna');
    const phone = await win('bo');
    owner.send({ type: 'own', state: state('S1', { remote: true }) });
    await phone.sessions((s) => s[0]?.remote === true);

    // The broadcast comes before the push's answer: wait for it from before the push.
    const off = phone.sessions((s) => s[0]?.remote === false);
    await setPolicy('never');
    await off;
    const on = phone.sessions((s) => s[0]?.remote === true);
    await setPolicy('presenter');
    const [back] = await on;

    expect(back!.id).toBe('S1');
  });

  it('a user may not set the policy', async () => {
    const body = { protocol: PROTOCOL_VERSION, schemaVersion: SCHEMA_VERSION, clientId: crypto.randomUUID(), mutations: [{ id: 1, name: 'setRemoteControl', v: 1, args: { policy: 'never' } }] };

    const r = await api<{ results: { error: string }[] }>(h, 'POST', '/api/sync/push', { user: 'bo', org, body });

    expect(r.body.results.map((x) => x.error)).toEqual(['forbidden']);
  });

  it('a lost owner freezes the session: no commands; only then may another member end it; the owner can come back (LIVE-R50)', async () => {
    const owner = await win('anna');
    const phone = await win('bo');
    owner.send({ type: 'own', state: state('S1') });
    await phone.sessions((s) => s[0]?.ownerOnline === true);

    // While the owner is there, nobody else ends it.
    phone.send({ type: 'end', sessionId: 'S1' });
    expect(await phone.error()).toBe('not-owner');

    owner.close();
    const [frozen] = await phone.sessions((s) => s[0]?.ownerOnline === false);
    expect(frozen!.pointer.partIndex).toBe(0); // what was showing stays
    phone.send({ type: 'set', sessionId: 'S1', change: { itemId: 'I1', partIndex: 1, black: false } });
    expect(await phone.error()).toBe('owner-offline');

    // The owner reconnects and reports again: it is live and drivable.
    const back = await win('anna');
    back.send({ type: 'own', state: state('S1') });
    await phone.sessions((s) => s[0]?.ownerOnline === true);
    back.close();
    await phone.sessions((s) => s[0]?.ownerOnline === false);
    phone.send({ type: 'end', sessionId: 'S1' });
    expect(await phone.sessions((s) => s.length === 0)).toEqual([]);
  });

  it('takes a report with the largest slide a song part can have', async () => {
    const owner = await win('anna');
    const text = 'Härlig är jorden\n'.repeat(300).slice(0, 5000);
    owner.send({ type: 'own', state: state('S1', { slide: { kind: 'song', text, verses: null, image: null, credits: 'x'.repeat(500), themeId: 'classic', overlay: null } }) });
    const [s] = await owner.sessions((x) => x.length === 1);
    expect(s!.id).toBe('S1');
    expect(owner.messages.some((m) => m.type === 'error')).toBe(false);
  });

  it('an audio command reaches the owner, and the owner\'s audio reaches everyone (spec 04 §1b, LIVE-A32)', async () => {
    const owner = await win('anna');
    const phone = await win('bo');
    owner.send({ type: 'own', state: state('S1') });
    await phone.sessions((x) => x.length === 1);
    phone.send({ type: 'audio', sessionId: 'S1', command: { action: 'play', itemId: 'A1' } });
    expect(await owner.next((m) => m.type === 'audio-command')).toEqual({ type: 'audio-command', sessionId: 'S1', command: { action: 'play', itemId: 'A1' } });
    expect(phone.messages.some((m) => m.type === 'audio-command')).toBe(false); // it plays only on the presenting computer
    owner.send({ type: 'own', state: state('S1', { audio: { itemId: 'A1', playing: true, position: 1.5, duration: 30, fading: false } }) });
    const [s] = await phone.sessions((x) => x[0]?.audio?.playing === true);
    expect(s!.audio).toEqual({ itemId: 'A1', playing: true, position: 1.5, duration: 30, fading: false });
    // Like any command, refused while remote control is off.
    owner.send({ type: 'own', state: state('S1', { remote: false }) });
    await phone.sessions((x) => x[0]?.remote === false);
    phone.send({ type: 'audio', sessionId: 'S1', command: { action: 'fade', itemId: 'A1' } });
    expect(await phone.error()).toBe('remote-off');
  });

  it("a video command reaches the owner only, and the owner's video reaches everyone (TODO.md \"Video\")", async () => {
    const owner = await win('anna');
    const phone = await win('bo');
    owner.send({ type: 'own', state: state('S1') });
    await phone.sessions((x) => x.length === 1);

    phone.send({ type: 'video', sessionId: 'S1', command: { action: 'seek', itemId: 'V1', position: 12 } });
    const command = await owner.next((m) => m.type === 'video-command');
    owner.send({ type: 'own', state: state('S1', { video: { itemId: 'V1', playing: false, position: 12, duration: 60 } }) });
    const [s] = await phone.sessions((x) => x[0]?.video?.position === 12);

    expect(command).toEqual({ type: 'video-command', sessionId: 'S1', command: { action: 'seek', itemId: 'V1', position: 12 } });
    expect(phone.messages.some((m) => m.type === 'video-command')).toBe(false);
    expect(s!.video).toEqual({ itemId: 'V1', playing: false, position: 12, duration: 60 });
  });

  it('the owner ends its own session', async () => {
    const owner = await win('anna');
    owner.send({ type: 'own', state: state('S1') });
    await owner.sessions((s) => s.length === 1);
    owner.send({ type: 'end', sessionId: 'S1' });
    expect(await owner.sessions((s) => s.length === 0)).toEqual([]);
  });

  it('another member cannot take a session over by naming its id', async () => {
    const owner = await win('anna');
    const other = await win('bo');
    owner.send({ type: 'own', state: state('S1') });
    await other.sessions((s) => s.length === 1);
    other.send({ type: 'own', state: state('S1', { presentationName: 'Kapad' }) });
    expect(await other.error()).toBe('not-owner');
    other.send({ type: 'set', sessionId: 'S1', change: { itemId: null, partIndex: 0, black: true } });
    // The command went to Anna, not to Bo: Bo owns nothing.
    expect(await owner.next((m) => m.type === 'command')).toMatchObject({ change: { black: true } });
  });

  it("never shows one organisation's sessions to another (LIVE-A26)", async () => {
    const other = `org-${crypto.randomUUID()}`;
    await setRole(h, 'carol', other, 'admin');
    const owner = await win('anna');
    owner.send({ type: 'own', state: state('S1') });
    await owner.sessions((s) => s.length === 1);
    const stranger = await win('carol', other);
    expect(stranger.messages).toEqual([{ type: 'sessions', sessions: [], online: [], screens: [] }]);
    stranger.send({ type: 'set', sessionId: 'S1', change: { itemId: 'I1', partIndex: 1, black: false } });
    expect(await stranger.error()).toBe('not-found');
  });

  it('refuses what is not a message, and a socket without a session', async () => {
    const w = await win('anna');
    w.ws.send('not json');
    expect(await w.error()).toBe('invalid-message');
    w.send({ type: 'set', sessionId: 'S1', change: { itemId: 'I1', partIndex: -1, black: false } });
    expect(await w.error()).toBe('invalid-message');
    const anonymous = new WebSocket(h.url.replace(/^http/, 'ws') + '/api/live/socket');
    const refused = await new Promise<boolean>((resolve) => {
      anonymous.addEventListener('open', () => resolve(false));
      anonymous.addEventListener('error', () => resolve(true));
    });
    expect(refused).toBe(true);
  });
});

describe.each(adapters)('%s adapter: the log of a presenting window that drops', (adapterName) => {
  let h: Harness;
  const lines: Record<string, unknown>[] = [];
  beforeAll(async () => {
    h = await startAdapter(adapterName, { log: (e) => lines.push(e) });
  }, 60_000);
  afterAll(async () => {
    await h?.close();
  });

  it('tells it lost, with the code its socket closed with, and back with the time it was away', async () => {
    const org = `org-${crypto.randomUUID()}`;
    const id = crypto.randomUUID();
    const about = { orgId: org, sessionId: id, kiosk: false };
    await setRole(h, 'anna', org, 'admin');
    await setRole(h, 'bo', org, 'user');
    const phone = await Window.open(h, org, 'bo');
    const first = await Window.open(h, org, 'anna');
    first.send({ type: 'own', state: state(id) });
    await phone.sessions((s) => s[0]?.ownerOnline === true);

    const frozen = phone.sessions((s) => s[0]?.ownerOnline === false);
    first.ws.close(4000, 'Söndag');
    await frozen;
    const again = await Window.open(h, org, 'anna');
    again.send({ type: 'own', state: state(id), awayMs: 7_000 });
    await waitFor(async () => lines.length >= 2, 5000);

    expect(lines).toEqual([
      { event: 'live-owner-lost', ...about, closeCode: 4000 },
      { event: 'live-owner-back', ...about, awayMs: 7_000, by: 'client' },
    ]);
    for (const w of [phone, again]) w.close();
  });
});

describe.each(adapters)('%s adapter: a live socket that pings', (adapterName) => {
  let h: Harness;
  beforeAll(async () => {
    h = await startAdapter(adapterName);
  }, 60_000);
  afterAll(async () => {
    await h?.close();
  });

  it('is answered at once, for any member: a window can tell a socket that went quiet without closing', async () => {
    const org = `org-${crypto.randomUUID()}`;
    await setRole(h, 'bo', org, 'user');
    const w = await Window.open(h, org, 'bo');

    w.send({ type: 'ping' });

    expect(await w.next((m) => m.type === 'pong')).toEqual({ type: 'pong' });
    w.close();
  });
});

describe.each(adapters)('%s adapter: a live socket whose session ends', (adapterName) => {
  let h: Harness;
  beforeAll(async () => {
    h = await startAdapter(adapterName, { liveSessionCheckMs: 0 });
  }, 60_000);
  afterAll(async () => {
    await h?.close();
  });

  it('is closed after its next message once the session is signed out: it drives no session any more', async () => {
    const org = `org-${crypto.randomUUID()}`;
    await setRole(h, 'anna', org, 'admin');
    const token = await setRole(h, 'bo', org, 'admin');
    const owner = await Window.open(h, org, 'anna');
    const phone = await Window.open(h, org, 'bo');
    owner.send({ type: 'own', state: state('S1') });
    await phone.sessions((s) => s.length === 1);

    await api(h, 'POST', '/api/auth/signout', { token });
    phone.send({ type: 'set', sessionId: 'S1', change: { itemId: 'I1', partIndex: 2, black: false } });

    // Waits for the server's close.
    await waitFor(async () => phone.ws.readyState >= WebSocket.CLOSING, 5000).catch(() => undefined);
    expect(phone.ws.readyState).toBeGreaterThanOrEqual(WebSocket.CLOSING);
    owner.close();
  });
});
