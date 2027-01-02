// A kiosk's session in the live hub (spec 04, LIVE-R53 to R59; docs/kiosk.md), on a clock the test moves. The same
// rules over real sockets, on every adapter, are in kiosk-live.test.ts.
import { createRequire } from 'node:module';
import type { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { SCREEN_IDLE_MS, SESSION_IDLE_MS, type LiveServerMessage, type LiveSessionInfo, type Role } from '@gp/core';
import { LiveHub } from '../src/live-hub.ts';
import type { LiveSocket } from '../src/live-socket.ts';
import { ownState } from './live-window.ts';

const require = createRequire(import.meta.url);
const CODE = 'abcdefghijklmnopqrstuv';

function store() {
  const { DatabaseSync: Db } = require('node:sqlite') as { DatabaseSync: typeof DatabaseSync };
  const db = new Db(':memory:');
  db.exec('CREATE TABLE displays (id TEXT PRIMARY KEY NOT NULL, name TEXT NOT NULL, code TEXT NOT NULL, kind TEXT NOT NULL)');
  db.exec('CREATE TABLE org_settings (id TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL)');
  db.exec('CREATE TABLE presentations (id TEXT PRIMARY KEY NOT NULL, name TEXT NOT NULL, deleted_at INTEGER)');
  db.exec(`INSERT INTO presentations (id, name, deleted_at) VALUES ('P', 'Söndag', NULL), ('GONE', 'Borta', 1)`);
  return { query: (sql: string, params: unknown[] = []) => db.prepare(sql).all(...(params as never[])) as Record<string, unknown>[] };
}

function socket(id: string, userId: string, role: Role): LiveSocket & { got: LiveServerMessage[] } {
  return { id, userId, role, order: 0, owns: [], got: [], send(m: string) {
    this.got.push(JSON.parse(m) as LiveServerMessage);
  } };
}

/** A hub on a clock, a free kiosk K1 reporting session KS, a member's phone, and a person's window owning S1. */
function setup() {
  const db = store();
  const clock = { now: 1_000_000 };
  const kiosk = socket('k', 'K1', 'kiosk');
  const phone = socket('p', 'bo', 'user');
  const window = socket('w', 'anna', 'admin');
  const listed = [kiosk, phone, window];
  const hub = new LiveHub(db, () => listed, () => clock.now, () => undefined, () => undefined);
  const say = (s: LiveSocket, m: object) => hub.message(s, JSON.stringify(m));
  say(kiosk, { type: 'own', state: ownState('KS', { presentationId: null, presentationName: '', deviceName: 'Kyrksal', remote: false }) });
  say(window, { type: 'own', state: ownState('S1') });
  return { db, hub, clock, kiosk, phone, window, listed, say };
}

const lastSessions = (s: { got: LiveServerMessage[] }): LiveSessionInfo[] =>
  (s.got.filter((m) => m.type === 'sessions').at(-1) as Extract<LiveServerMessage, { type: 'sessions' }>).sessions;
const lastError = (s: { got: LiveServerMessage[] }) => (s.got.filter((m) => m.type === 'error').at(-1) as { error: string } | undefined)?.error;
const heard = (s: { got: LiveServerMessage[] }, type: LiveServerMessage['type']) => s.got.filter((m) => m.type === type);

describe("a kiosk's live session", () => {
  it('LIVE-R53: a free kiosk is listed with no presentation, as the kiosk\'s, and allows remote control whatever it reported', () => {
    const { phone } = setup();

    const ks = lastSessions(phone).find((s) => s.id === 'KS')!;

    expect([ks.presentationId, ks.kiosk, ks.deviceName, ks.remote]).toEqual([null, 'K1', 'Kyrksal', true]);
  });

  it("LIVE-R53: a person's window reporting no presentation is refused", () => {
    const { window, say } = setup();

    say(window, { type: 'own', state: ownState('S2', { presentationId: null }) });

    expect(lastError(window)).toBe('invalid-message');
  });

  it("LIVE-R55: a member's open reaches the kiosk with the presentation and the code", () => {
    const { kiosk, phone, say } = setup();

    say(phone, { type: 'open', sessionId: 'KS', presentationId: 'P', code: CODE });

    expect(heard(kiosk, 'open-command')).toEqual([{ type: 'open-command', sessionId: 'KS', presentationId: 'P', code: CODE }]);
  });

  it("LIVE-R62: a hand-over's open reaches the kiosk with the six digits and the slide to open on", () => {
    const { kiosk, phone, say } = setup();
    const at = { itemId: 'I2', partIndex: 1, black: false, overlayId: null };

    say(phone, { type: 'open', sessionId: 'KS', presentationId: 'P', code: '012345', at });

    expect(heard(kiosk, 'open-command')).toEqual([{ type: 'open-command', sessionId: 'KS', presentationId: 'P', code: '012345', at }]);
  });

  it('LIVE-R61: an open with five digits is refused as invalid', () => {
    const { kiosk, phone, say } = setup();

    say(phone, { type: 'open', sessionId: 'KS', presentationId: 'P', code: '12345' });

    expect([lastError(phone), heard(kiosk, 'open-command').length]).toEqual(['invalid-message', 0]);
  });

  it("LIVE-R55: open to a person's session is refused", () => {
    const { window, phone, say } = setup();

    say(phone, { type: 'open', sessionId: 'S1', presentationId: 'P', code: CODE });

    expect([lastError(phone), heard(window, 'open-command').length]).toEqual(['not-kiosk', 0]);
  });

  it('LIVE-R55: a deleted presentation is not opened', () => {
    const { kiosk, phone, say } = setup();

    say(phone, { type: 'open', sessionId: 'KS', presentationId: 'GONE', code: CODE });

    expect([lastError(phone), heard(kiosk, 'open-command').length]).toEqual(['not-found', 0]);
  });

  it('LIVE-R55: an unknown presentation is not opened', () => {
    const { kiosk, phone, say } = setup();

    say(phone, { type: 'open', sessionId: 'KS', presentationId: 'NONE', code: CODE });

    expect([lastError(phone), heard(kiosk, 'open-command').length]).toEqual(['not-found', 0]);
  });

  it('LIVE-R57: under the policy Aldrig no open reaches a kiosk', () => {
    const { db, hub, kiosk, phone, say } = setup();
    db.query(`INSERT INTO org_settings (id, value) VALUES ('remoteControl', 'never')`);
    hub.remoteControlChanged();

    say(phone, { type: 'open', sessionId: 'KS', presentationId: 'P', code: CODE });

    expect([lastError(phone), heard(kiosk, 'open-command').length, lastSessions(phone).find((s) => s.id === 'KS')!.remote]).toEqual(['remote-off', 0, false]);
  });

  it("LIVE-R56: a controller's end frees the kiosk, whose session stays", () => {
    const { kiosk, phone, say } = setup();

    say(phone, { type: 'end', sessionId: 'KS' });

    expect([heard(kiosk, 'free'), lastSessions(phone).some((s) => s.id === 'KS')]).toEqual([[{ type: 'free', sessionId: 'KS' }], true]);
  });

  it("LIVE-R56: a person's session still refuses a controller's end", () => {
    const { phone, say } = setup();

    say(phone, { type: 'end', sessionId: 'S1' });

    expect([lastError(phone), lastSessions(phone).some((s) => s.id === 'S1')]).toEqual(['not-owner', true]);
  });

  it("PERM-R11: a kiosk sends no command to a person's session", () => {
    const { kiosk, say } = setup();

    say(kiosk, { type: 'set', sessionId: 'S1', change: { presentationId: 'P', itemId: 'I1', partIndex: 1, black: false } });

    expect(lastError(kiosk)).toBe('forbidden');
  });

  it('PERM-R11: a kiosk sends no open, not even to a kiosk', () => {
    const { kiosk, say } = setup();

    say(kiosk, { type: 'open', sessionId: 'KS', presentationId: 'P', code: CODE });

    expect(lastError(kiosk)).toBe('forbidden');
  });

  it("PERM-R11: a kiosk's report takes over no output another session sends to", () => {
    const { db, kiosk, window, phone, say } = setup();
    db.query(`INSERT INTO displays (id, name, code, kind) VALUES ('D1', 'Webb', 'abc', 'watch')`);
    say(window, { type: 'own', state: ownState('S1', { outputs: ['D1'] }) });

    say(kiosk, { type: 'own', state: ownState('KS', { deviceName: 'Kyrksal', outputs: ['D1'], takeOver: ['D1'] }) });

    expect(lastSessions(phone).find((s) => s.id === 'S1')!.outputs.map((o) => o.id)).toEqual(['D1']);
  });

  it("LIVE-R50: a kiosk cannot end a person's session whose owner is gone", () => {
    const { hub, kiosk, window, listed, say } = setup();
    listed.splice(listed.indexOf(window), 1);
    hub.closed(window);

    say(kiosk, { type: 'end', sessionId: 'S1' });

    expect([lastError(kiosk), lastSessions(kiosk).some((s) => s.id === 'S1')]).toEqual(['not-owner', true]);
  });

  it("LIVE-R53: a kiosk's session with its socket open never idles out", () => {
    const { hub, clock, phone } = setup();
    clock.now += SESSION_IDLE_MS + 60_000;

    hub.remoteControlChanged(); // any broadcast sweeps the sessions

    expect(lastSessions(phone).map((s) => s.id)).toEqual(['KS']);
  });

  it('LIVE-R53: a kiosk reporting a new session, after a restart, ends its old one', () => {
    const { hub, kiosk, phone, listed, say } = setup();
    const restarted = socket('k2', 'K1', 'kiosk');
    listed.splice(listed.indexOf(kiosk), 1, restarted);
    hub.closed(kiosk);

    say(restarted, { type: 'own', state: ownState('KS2', { presentationId: null, presentationName: '', deviceName: 'Kyrksal' }) });

    expect(lastSessions(phone).filter((s) => s.kiosk === 'K1').map((s) => s.id)).toEqual(['KS2']);
  });

  it("LIVE-R53: a second open socket of the same kiosk does not end the first one's session", () => {
    const { phone, listed, say } = setup();
    const second = socket('k2', 'K1', 'kiosk');
    listed.push(second);

    say(second, { type: 'own', state: ownState('KS2', { presentationId: null, presentationName: '', deviceName: 'Kyrksal' }) });

    expect(lastSessions(phone).filter((s) => s.kiosk === 'K1').map((s) => s.id)).toEqual(['KS', 'KS2']);
  });

  it('LIVE-R58: a presenting kiosk whose slide has not changed for 4 hours is told to go free', () => {
    const { hub, clock, kiosk, say } = setup();
    say(kiosk, { type: 'own', state: ownState('KS', { deviceName: 'Kyrksal' }) });
    const due = hub.idleDue();

    clock.now = due!;
    hub.checkIdle();

    expect([due, heard(kiosk, 'free')]).toEqual([1_000_000 + SCREEN_IDLE_MS, [{ type: 'free', sessionId: 'KS' }]]);
  });

  it('LIVE-R53: the old socket closing after the new one reported ends its session', () => {
    const { hub, kiosk, phone, listed, say } = setup();
    const restarted = socket('k2', 'K1', 'kiosk');
    listed.push(restarted);
    say(restarted, { type: 'own', state: ownState('KS2', { presentationId: null, presentationName: '', deviceName: 'Kyrksal' }) });

    listed.splice(listed.indexOf(kiosk), 1);
    hub.closed(kiosk);

    expect(lastSessions(phone).filter((s) => s.kiosk === 'K1').map((s) => s.id)).toEqual(['KS2']);
  });

  it("LIVE-R50: a kiosk's only socket closing freezes its session, as any owner's", () => {
    const { hub, kiosk, phone, listed } = setup();

    listed.splice(listed.indexOf(kiosk), 1);
    hub.closed(kiosk);

    expect(lastSessions(phone).filter((s) => s.kiosk === 'K1').map((s) => [s.id, s.ownerOnline])).toEqual([['KS', false]]);
  });

  it('LIVE-R58: a presenting kiosk gone offline schedules no check, so none comes due again and again', () => {
    const { hub, clock, kiosk, listed, say } = setup();
    say(kiosk, { type: 'own', state: ownState('KS', { deviceName: 'Kyrksal' }) });
    listed.splice(listed.indexOf(kiosk), 1);
    hub.closed(kiosk);

    clock.now += SCREEN_IDLE_MS + 60_000;

    expect(hub.idleDue()).toBeNull();
  });

  it('LIVE-R58: a slide change puts going free off', () => {
    const { hub, clock, kiosk, say } = setup();
    say(kiosk, { type: 'own', state: ownState('KS', { deviceName: 'Kyrksal' }) });
    clock.now += SCREEN_IDLE_MS - 60_000;

    say(kiosk, { type: 'own', state: ownState('KS', { deviceName: 'Kyrksal', pointer: { itemId: 'I1', partIndex: 1, black: false, overlayId: null, rev: 2 } }) });
    clock.now += 120_000;
    hub.checkIdle();

    expect(heard(kiosk, 'free')).toEqual([]);
  });

  it('LIVE-R59: Starta om reaches only that kiosk', () => {
    const { hub, kiosk, phone, listed } = setup();
    const other = socket('k2', 'K2', 'kiosk');
    listed.push(other);

    const heardIt = hub.restartKiosk('K1');

    expect([heardIt, heard(kiosk, 'restart').length, heard(other, 'restart').length, heard(phone, 'restart').length]).toEqual([true, 1, 0, 0]);
  });

  it('LIVE-R59: Starta om of a kiosk with no socket says nobody heard it', () => {
    const { hub } = setup();

    expect(hub.restartKiosk('K9')).toBe(false);
  });
});
