const FIRST_PORT = 20_000;
/** Below macOS's ephemeral ports (49 152 on), which the system hands out to port 0 and outgoing connections. */
const END_PORT = 49_000;
const RANGE = 1_000;

/** Ranges of ports, one per worker. */
export const PORT_RANGES = Math.floor((END_PORT - FIRST_PORT) / RANGE);

/** Blocks of ranges, so that as many worktrees run e2e at once on one computer, each with its own GP_E2E_BLOCK. */
export const PORT_BLOCKS = 4;
/** A block's ranges, and so its most workers. The last block ends below the desktop host's own port, 47800. */
export const BLOCK_RANGES = 6;

/** The ranges a run may use: its block's (`GP_E2E_BLOCK`, 0 to 3), or all of them without one. */
export function portRanges(block = process.env.GP_E2E_BLOCK): { first: number; count: number } {
  if (!block) return { first: 0, count: PORT_RANGES };
  const n = Number(block);
  if (!Number.isInteger(n) || n < 0 || n >= PORT_BLOCKS) throw new Error(`GP_E2E_BLOCK is 0 to ${PORT_BLOCKS - 1}, not "${block}"`);
  return { first: n * BLOCK_RANGES, count: BLOCK_RANGES };
}

/** The `n`th port of a worker (its TEST_PARALLEL_INDEX): its own range, so two workers never share one. */
export function workerPort(worker: number, n: number, ranges = portRanges()): number {
  // Also for `playwright test --workers`, which goes past the limit in playwright.config.ts.
  if (worker >= ranges.count) throw new Error(`e2e worker ${worker} has no port range; at most ${ranges.count} workers`);
  return FIRST_PORT + (ranges.first + worker) * RANGE + (n % RANGE);
}
