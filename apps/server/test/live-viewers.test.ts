// An output's streams on their own (LIVE-R36): who is let in when an output is full, and how many one address holds.
import { describe, expect, it } from 'vitest';
import { MAX_VIEWERS, type WatchEvent } from '@gp/core';
import { OutputViewers, SCREEN_STREAMS_PER_ADDRESS, type Watching } from '../src/live-viewers.ts';

function viewers() {
  return new OutputViewers(
    () => undefined,
    () => undefined,
    () => null,
    () => [],
  );
}

/** A stream from `address`, which keeps what it was told and whether it was closed. */
function stream(address: string, screen = false): Watching & { got: WatchEvent[]; closed: boolean } {
  const w = {
    got: [] as WatchEvent[],
    closed: false,
    code: 'abcdefg',
    screen,
    address,
    viewer: {
      send: (e: WatchEvent) => void w.got.push(e),
      close: () => void (w.closed = true),
    },
  };
  return w;
}

const id = (n: number) => n.toString(16).padStart(16, '0');

describe('output viewers', () => {
  it('lets a viewer from another address into a full output in place of the oldest stream of the address that filled it', () => {
    const v = viewers();
    const flood = Array.from({ length: MAX_VIEWERS }, () => stream('203.0.113.9'));
    flood.forEach((w, i) => v.add('D1', id(i), w));
    const phone = stream('198.51.100.7');

    const added = v.add('D1', 'ffffffffffffffff', phone);

    expect(added).toBe(true);
    expect(phone.closed).toBe(false);
    expect(flood[0]!.got).toEqual([{ type: 'full' }]);
    expect(flood[0]!.closed).toBe(true);
    expect(v.count('D1')).toBe(MAX_VIEWERS);
  });

  it('refuses a new viewer of a full output when no address holds more than its own would', () => {
    const v = viewers();
    for (let i = 0; i < MAX_VIEWERS; i++) v.add('D1', id(i), stream(`10.0.${i >> 8}.${i & 255}`));
    const late = stream('198.51.100.7');

    const added = v.add('D1', 'ffffffffffffffff', late);

    expect(added).toBe(false);
    expect(late.got).toEqual([{ type: 'full' }]);
    expect(v.count('D1')).toBe(MAX_VIEWERS);
  });

  it('never refuses a screen, however many streams its output already has from other addresses', () => {
    const v = viewers();
    for (let i = 0; i < MAX_VIEWERS; i++) v.add('K1', id(i), stream(`10.0.${i >> 8}.${i & 255}`, true));
    const tv = stream('198.51.100.7', true);

    const added = v.add('K1', 'ffffffffffffffff', tv);

    expect(added).toBe(true);
    expect(tv.got).toEqual([]);
  });

  it("lets one address hold at most SCREEN_STREAMS_PER_ADDRESS on a screen's output, the newest in place of the oldest", () => {
    const v = viewers();
    const tvs = Array.from({ length: SCREEN_STREAMS_PER_ADDRESS }, () => stream('203.0.113.9', true));
    tvs.forEach((w, i) => v.add('K1', id(i), w));

    const added = v.add('K1', 'ffffffffffffffff', stream('203.0.113.9', true));

    expect(added).toBe(true);
    expect(tvs[0]!.got).toEqual([{ type: 'full' }]);
    expect(tvs[0]!.closed).toBe(true);
    expect(v.count('K1')).toBe(SCREEN_STREAMS_PER_ADDRESS);
  });
});
