import { describe, expect, it } from 'vitest';
import { controllableSessions, mayRejoin, resumableSession, resumedSession, SCREEN_REJOIN_MS, type LiveSessionInfo } from '@gp/core';

function session(over: Partial<LiveSessionInfo> & { presentationId?: string } = {}): LiveSessionInfo & { presentationId: string } {
  return {
    id: 'S1',
    presentationId: 'P1',
    presentationName: 'Gudstjänst',
    deviceName: 'Laptop',
    remote: false,
    ownerOnline: false,
    pointer: { itemId: 'I1', partIndex: 2, black: false, overlayId: null, rev: 7 },
    outputs: [{ id: 'K1', viewers: 1 }],
    audio: null,
    ...over,
  };
}

describe('a saved screen back from a break (LIVE-R24)', () => {
  const away = { sessionId: 'S1', droppedAt: 1_000_000 };

  it('rejoins its session within SCREEN_REJOIN_MS of dropping', () => {
    expect(mayRejoin(away, away.droppedAt + SCREEN_REJOIN_MS, true, false)).toBe(true);
  });

  it('does not rejoin later than SCREEN_REJOIN_MS', () => {
    expect(mayRejoin(away, away.droppedAt + SCREEN_REJOIN_MS + 1, true, false)).toBe(false);
  });

  it('does not rejoin a session that ended', () => {
    expect(mayRejoin(away, away.droppedAt + 1000, false, false)).toBe(false);
  });

  it('does not rejoin when another session has taken the screen', () => {
    expect(mayRejoin(away, away.droppedAt + 1000, true, true)).toBe(false);
  });
});

describe('a frozen session the device may go on with (LIVE-R50)', () => {
  it('offers the session this device owned last while its owner is gone', () => {
    expect(resumableSession([session()], 'S1', 'S2')?.id).toBe('S1');
  });

  it('offers nothing while the session still has its owner', () => {
    expect(resumableSession([session({ ownerOnline: true })], 'S1', 'S2')).toBeNull();
  });

  it('offers nothing for a session the device did not own', () => {
    expect(resumableSession([session()], 'S9', 'S2')).toBeNull();
  });

  it('offers nothing when the window already owns that session', () => {
    expect(resumableSession([session()], 'S1', 'S1')).toBeNull();
  });

  it("never offers a kiosk's session, which only the kiosk goes on with", () => {
    expect(resumableSession([session({ kiosk: 'K1' })], 'S1', 'S2')).toBeNull();
  });

  it('goes on under the same id, at its slide and with its outputs, newer than the slide it left', () => {
    expect(resumedSession(session(), 0)).toEqual({
      sessionId: 'S1',
      pointer: { presentationId: 'P1', itemId: 'I1', partIndex: 2, black: false, overlayId: null, rev: 8 },
      outputs: ['K1'],
    });
  });

  it('goes on newer than what another window of the device did after the server was lost', () => {
    expect(resumedSession(session(), 11).pointer.rev).toBe(12);
  });
});

describe('the sessions a window offers to take control of', () => {
  it('offers another session that allows remote control', () => {
    expect(controllableSessions([session({ remote: true, ownerOnline: true })], 'S2').map((s) => s.id)).toEqual(['S1']);
  });

  it("leaves out the window's own session", () => {
    expect(controllableSessions([session({ remote: true, ownerOnline: true })], 'S1')).toEqual([]);
  });

  it('leaves out a session that does not allow remote control', () => {
    expect(controllableSessions([session({ remote: false, ownerOnline: true })], 'S2')).toEqual([]);
  });

  it('LIVE-R50: leaves out a frozen session, its owner gone', () => {
    expect(controllableSessions([session({ remote: true, ownerOnline: false })], 'S2')).toEqual([]);
  });

  it('LIVE-R53: leaves out a free kiosk', () => {
    const free: LiveSessionInfo = { ...session({ remote: true, ownerOnline: true, kiosk: 'K1' }), presentationId: null };

    expect(controllableSessions([free], 'S2')).toEqual([]);
  });

  it('LIVE-R53: offers a presenting kiosk', () => {
    expect(controllableSessions([session({ remote: true, ownerOnline: true, kiosk: 'K1' })], 'S2').map((s) => s.id)).toEqual(['S1']);
  });
});
