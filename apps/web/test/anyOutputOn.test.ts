import { describe, expect, it } from 'vitest';
import { anyOutputOn, outputsNow, shownElsewhereToo } from '../src/live/anyOutputOn.ts';

const NONE = { windowOpen: false, own: [], rows: [], temporary: [], elsewhereToo: false };

describe('anyOutputOn', () => {
  it('is false with every output off', () => {
    const on = anyOutputOn({ ...NONE, own: [{ on: false }], rows: [{ chosen: false, elsewhere: null }] });

    expect(on).toBe(false);
  });

  it("is true with one of this computer's own on", () => {
    const on = anyOutputOn({ ...NONE, own: [{ on: false }, { on: true }] });

    expect(on).toBe(true);
  });

  it('is true with an output window open that no switch knows of', () => {
    const on = anyOutputOn({ ...NONE, windowOpen: true, own: [{ on: false }] });

    expect(on).toBe(true);
  });

  it('is true with a screen or a public output switched on, offline or not', () => {
    const on = anyOutputOn({ ...NONE, rows: [{ chosen: true, elsewhere: null }] });

    expect(on).toBe(true);
  });

  it('is false when the output switched on shows another presentation', () => {
    const on = anyOutputOn({ ...NONE, rows: [{ chosen: true, elsewhere: 'Lördag' }] });

    expect(on).toBe(false);
  });

  it('is true with a temporary screen paired', () => {
    const on = anyOutputOn({ ...NONE, temporary: [{ id: 'T' }] });

    expect(on).toBe(true);
  });

  it('is true when another window shows the same presentation on an output of its own', () => {
    const on = anyOutputOn({ ...NONE, elsewhereToo: true });

    expect(on).toBe(true);
  });
});

describe('outputsNow', () => {
  const SCREEN = { display: { name: 'Stora salen', kind: 'screen' as const }, chosen: true, sending: true, offline: false, elsewhere: null };

  it('shows on nothing with every output off', () => {
    const now = outputsNow({ ...NONE, own: [{ name: 'EPSON PJ', on: false }], rows: [{ ...SCREEN, chosen: false, sending: false }] });

    expect(now).toEqual({ showing: [], offline: [] });
  });

  it("shows on this computer's own, a screen sent to and a temporary screen, by name", () => {
    const now = outputsNow({ ...NONE, own: [{ name: 'EPSON PJ', on: true }], rows: [SCREEN], temporary: [{ n: 1 }] });

    expect(now.showing.map((x) => x.name)).toEqual(['EPSON PJ', 'Stora salen', 'Tillfällig utgång (1)']);
  });

  it('tells a public output from a screen, as it is none in the room', () => {
    const now = outputsNow({ ...NONE, rows: [{ ...SCREEN, display: { name: 'Följ med', kind: 'public' } }] });

    expect(now.showing).toEqual([{ name: 'Följ med', isPublic: true }]);
  });

  it('does not show on a chosen screen without contact, which is offline', () => {
    const now = outputsNow({ ...NONE, rows: [{ ...SCREEN, sending: false, offline: true }] });

    expect(now).toEqual({ showing: [], offline: [{ name: 'Stora salen', isPublic: false }] });
  });

  it('says nothing of a chosen screen that shows another presentation', () => {
    const now = outputsNow({ ...NONE, rows: [{ ...SCREEN, sending: false, offline: true, elsewhere: 'Lördag' }] });

    expect(now).toEqual({ showing: [], offline: [] });
  });

  it('shows on another screen while an output window is open that no switch knows of', () => {
    const now = outputsNow({ ...NONE, windowOpen: true, own: [{ name: 'Annan skärm', on: false }] });

    expect(now.showing).toEqual([{ name: 'Annan skärm', isPublic: false }]);
  });

  it('counts an output window once, that its switch knows of too', () => {
    const now = outputsNow({ ...NONE, windowOpen: true, own: [{ name: 'EPSON PJ', on: true }] });

    expect(now.showing).toHaveLength(1);
  });
});

describe('shownElsewhereToo', () => {
  const MINE = { id: 'mine', presentationId: 'P', ownerOnline: true, outputs: [] };
  const TAB = { id: 'tab', presentationId: 'P', ownerOnline: true, outputs: [{}] };

  it('is true when another window shows the same presentation on an output', () => {
    expect(shownElsewhereToo([MINE, TAB], 'mine')).toBe(true);
  });

  it('is false when that window is gone, whose screen stands still', () => {
    expect(shownElsewhereToo([MINE, { ...TAB, ownerOnline: false }], 'mine')).toBe(false);
  });

  it('is false when that window has no output on', () => {
    expect(shownElsewhereToo([MINE, { ...TAB, outputs: [] }], 'mine')).toBe(false);
  });

  it('is false when that window shows another presentation', () => {
    expect(shownElsewhereToo([MINE, { ...TAB, presentationId: 'Q' }], 'mine')).toBe(false);
  });
});
