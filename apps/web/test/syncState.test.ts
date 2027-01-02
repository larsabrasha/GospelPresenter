import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DbStatus } from '../src/db/protocol.ts';
import { initials, syncState } from '../src/ui/syncState.ts';

const synced: DbStatus = { storage: 'opfs', connected: true, unreachable: false, syncing: false, failedRuns: 0, fault: null, failing: false, pending: 0, updateRequired: false, authError: null, rejected: [] };

beforeEach(() => vi.stubGlobal('window', {})); // a browser; the desktop app's own window below
afterEach(() => vi.unstubAllGlobals());

describe('syncState', () => {
  it('a page not yet connected is no problem yet', () => {
    expect(syncState({ ...synced, connected: false }, false)).toMatchObject({ problem: false, text: 'Synkar…' });
  });

  it('a synced device has no problem and says so', () => {
    expect(syncState(synced, false)).toMatchObject({ problem: false, text: 'Synkad' });
  });

  it('changes waiting a moment after a save are no problem yet', () => {
    expect(syncState({ ...synced, pending: 2 }, false)).toMatchObject({ problem: false, text: 'Synkar…' });
  });

  it('changes that have waited past the grace are a problem, with their number', () => {
    expect(syncState({ ...synced, pending: 3 }, true)).toMatchObject({ problem: true, text: '3 ändringar väntar' });
  });

  it('offline is a problem at once, with the changes that wait', () => {
    expect(syncState({ ...synced, connected: false, unreachable: true, fault: 'offline', pending: 3 }, true)).toMatchObject({ problem: true, text: 'Offline · 3 ändringar väntar' });
  });

  it('a server that goes on failing says so, and that the changes are kept here; the bar has room for the first only', () => {
    expect(syncState({ ...synced, fault: 'failed', failing: true, pending: 3 }, true)).toEqual({
      problem: true,
      text: 'Kan inte synka just nu · 3 ändringar är sparade på enheten',
      short: 'Kan inte synka just nu',
      quiet: false,
    });
  });

  it('one change kept here is said in the singular', () => {
    expect(syncState({ ...synced, fault: 'failed', failing: true, pending: 1 }, true).text).toBe('Kan inte synka just nu · 1 ändring är sparad på enheten');
  });

  it('a server that fails with nothing waiting is a problem, and never said to be synced', () => {
    expect([false, true].map((failing) => syncState({ ...synced, fault: 'failed', failing }, true))).toMatchObject([
      { problem: false, text: 'Synkar…' },
      { problem: true, text: 'Kan inte synka just nu', quiet: true },
    ]);
  });

  it('one change waiting is said in the singular', () => {
    expect(syncState({ ...synced, pending: 1 }, true).text).toBe('1 ändring väntar');
  });

  it('offline with nothing waiting says only offline', () => {
    expect(syncState({ ...synced, connected: false, unreachable: true, fault: 'offline' }, true).text).toBe('Offline');
  });

  it('a page still connecting past the grace is not offline: only a try that failed says so', () => {
    expect(syncState({ ...synced, connected: false }, true)).toMatchObject({ problem: false, text: 'Synkar…' });
  });

  it('signed out, only the changes that wait are counted: the yellow line says to sign in again', () => {
    expect(syncState({ ...synced, connected: false, authError: 'unauthenticated', pending: 2 }, false)).toMatchObject({ problem: true, text: '2 ändringar väntar' });
  });

  it('signed out with nothing waiting is no problem for the bar, and the menu says to sign in again', () => {
    expect(syncState({ ...synced, connected: false, authError: 'unauthenticated' }, true)).toMatchObject({ problem: false, text: 'Logga in igen för att synka' });
  });

  it('an update the server needs is a problem', () => {
    expect(syncState({ ...synced, updateRequired: true }, false).problem).toBe(true);
  });
});

describe('syncState in the window of a computer used without an account', () => {
  beforeEach(() => vi.stubGlobal('window', { gpDesktop: { isHost: true } }));

  it('says that everything is saved on the computer, as nothing is synced anywhere', () => {
    expect(syncState(synced, false)).toMatchObject({ problem: false, text: 'Sparat på den här datorn' });
  });

  it('says that it saves while a change is on its way', () => {
    expect(syncState({ ...synced, pending: 2 }, false)).toMatchObject({ problem: false, text: 'Sparar…' });
  });

  it('says what is wrong as every device does', () => {
    expect(syncState({ ...synced, fault: 'failed', failing: true }, true)).toMatchObject({ problem: true, text: 'Kan inte synka just nu' });
  });
});

describe('initials', () => {
  it('takes the first and the last name', () => {
    expect(initials('Anna Maria Andersson')).toBe('AA');
  });

  it('takes one letter from a single name, upper case', () => {
    expect(initials('anna')).toBe('A');
  });

  it('a blank name gives a question mark', () => {
    expect(initials('  ')).toBe('?');
  });
});
