// Raw DEFLATE inflated at once (src/inflate.ts), and never past the most bytes its caller takes: a small zip entry may
// stand for gigabytes.
import { deflateRawSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { inflate } from '../../src/inflate.ts';

const zeros = (n: number) => deflateRawSync(new Uint8Array(n));

describe('inflate', () => {
  it('inflates what fits within the most bytes it was given', () => {
    const out = inflate(zeros(1000), 1000);

    expect(out.length).toBe(1000);
  });

  it('refuses output past the most bytes it was given', () => {
    expect(() => inflate(zeros(1001), 1000)).toThrow();
  });

  // 300 MB of zeros, deflated and then inflated up to 256 MB: about a second alone, six with the whole suite running.
  it('refuses output past INFLATE_MAX when it was given no most', { timeout: 30_000 }, () => {
    // About 300 KB deflated: what the security review measured (291 KB to 300 MB).
    expect(() => inflate(zeros(300 * 1024 * 1024))).toThrow();
  });
});
