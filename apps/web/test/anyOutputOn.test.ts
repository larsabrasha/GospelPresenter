import { describe, expect, it } from 'vitest';
import { anyOutputOn } from '../src/live/anyOutputOn.ts';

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
