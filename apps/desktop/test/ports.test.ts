import { describe, expect, it } from 'vitest';
import { BLOCK_RANGES, PORT_BLOCKS, PORT_RANGES, portRanges, workerPort } from '../e2e/ports.ts';

const ALL = portRanges('');
const BLOCKS = Array.from({ length: PORT_BLOCKS }, (_, block) => portRanges(String(block)));

describe('the ports e2e workers take', () => {
  it('never gives two workers the same port', () => {
    const taken = new Map<number, number>();
    for (let worker = 0; worker < PORT_RANGES; worker++) {
      for (const n of [0, 1, 999, 1_000, 123_456]) {
        const port = workerPort(worker, n, ALL);
        expect(taken.get(port) ?? worker).toBe(worker);
        taken.set(port, worker);
      }
    }
  });

  it('stays below the ports the system hands out itself', () => {
    const ports = [workerPort(0, 0, ALL), workerPort(PORT_RANGES - 1, 999_999, ALL)];

    expect(Math.min(...ports)).toBeGreaterThanOrEqual(20_000);
    expect(Math.max(...ports)).toBeLessThan(49_152);
  });

  it('refuses a worker beyond the ranges rather than share one', () => {
    expect(() => workerPort(PORT_RANGES, 0, ALL)).toThrow();
  });
});

describe('the blocks of ports (GP_E2E_BLOCK)', () => {
  it('gives a run without a block every range, from 20 000', () => {
    expect(ALL).toEqual({ first: 0, count: 29 });
    expect(workerPort(0, 0, ALL)).toBe(20_000);
  });

  it('never gives workers of two blocks the same port', () => {
    const ranges = BLOCKS.flatMap((block) => Array.from({ length: block.count }, (_, worker) => workerPort(worker, 0, block)));

    expect(new Set(ranges).size).toBe(PORT_BLOCKS * BLOCK_RANGES);
  });

  it("ends below the desktop host's own port", () => {
    expect(workerPort(BLOCK_RANGES - 1, 999, BLOCKS.at(-1))).toBeLessThan(47_800);
  });

  it("refuses a worker beyond its block rather than take the next block's ports", () => {
    expect(() => workerPort(BLOCK_RANGES, 0, BLOCKS[0])).toThrow();
  });

  it.each(['4', '-1', '1.5', 'one'])('refuses the block %s', (block) => {
    expect(() => portRanges(block)).toThrow('GP_E2E_BLOCK');
  });
});
