// What the fuzz tests share (docs/robustness-testing.md, step 2): input damaged a few bytes at a time, and the check
// that a reader refuses it as it means to, never with an exception it did not throw on purpose.
import * as fc from 'fast-check';
import { expect } from 'vitest';
import { MutationError } from '../../src/mutation.ts';

/** Runs per property in `pnpm test`; GP_FUZZ_RUNS for more (`pnpm test:properties` runs 20 times as many). */
export const RUNS = Number(process.env.GP_FUZZ_RUNS ?? 200);
/** A failure's seed and path, given again to run that case (GP_FUZZ_SEED, GP_FUZZ_PATH). */
export const REPLAY = process.env.GP_FUZZ_SEED ? { seed: Number(process.env.GP_FUZZ_SEED), path: process.env.GP_FUZZ_PATH } : {};

type Damage = { op: 'flip' | 'drop' | 'add'; at: number; byte: number };

/** `valid` with up to `most` bytes flipped, dropped or added: what a damaged file or a cut download looks like. */
export function damaged(valid: Uint8Array, most = 8): fc.Arbitrary<Uint8Array> {
  const damage = fc.record({ op: fc.constantFrom('flip', 'drop', 'add'), at: fc.nat(), byte: fc.nat(255) }) as fc.Arbitrary<Damage>;
  return fc.array(damage, { minLength: 1, maxLength: most }).map((ds) => {
    const bytes = [...valid];
    for (const d of ds) {
      const at = bytes.length ? d.at % bytes.length : 0;
      if (d.op === 'flip') bytes[at] = (bytes[at] ?? 0) ^ (d.byte || 1);
      else if (d.op === 'drop') bytes.splice(at, 1);
      else bytes.splice(at, 0, d.byte);
    }
    return new Uint8Array(bytes);
  });
}

/** Any bytes, or `valid` damaged: the second finds more, as it gets past a reader's first check. */
export const bytesLike = (valid: Uint8Array): fc.Arbitrary<Uint8Array> => fc.oneof(fc.uint8Array({ maxLength: 512 }), damaged(valid));

/** A fault in the code, whatever `own` says: what JavaScript throws for a bad index, a missing value or a bad call. */
const FAULTS = [TypeError, RangeError, ReferenceError, SyntaxError];

/** Whether `e` is a refusal the core means: a MutationError with its code, or one of `own` (an `Error` names a class the reader keeps to itself). */
const meant = (e: unknown, own: (new (...args: never[]) => Error)[]) =>
  !FAULTS.some((c) => e instanceof c) && (e instanceof MutationError || own.some((c) => e instanceof c));

/** Runs `read`; a throw must be a refusal the core means, and the read must end within `ms`. */
export function readsOrRefuses(read: () => unknown, own: (new (...args: never[]) => Error)[] = [], ms = 1000) {
  const start = performance.now();
  try {
    read();
  } catch (e) {
    if (!meant(e, own)) throw e;
  }
  expect(performance.now() - start).toBeLessThan(ms);
}
