import { availableParallelism } from 'node:os';
import { defineConfig } from '@playwright/test';
import { portRanges } from './e2e/ports.ts';

// The new features not approved yet are on in every app the tests start (docs/new-features.md); a test of one turned off
// starts its own with `launch({ env: { GP_NEW_FEATURES: 'off' } })`, and `GP_NEW_FEATURES=off pnpm e2e` runs them all so.
process.env.GP_NEW_FEATURES ??= 'on';

export default defineConfig({
  testDir: 'e2e',
  // Builds the app unless turbo just did (a direct `playwright test <spec>`).
  globalSetup: './e2e/global-setup.ts',
  // Removes the run's temp directory (e2e/temp.ts).
  globalTeardown: './e2e/global-teardown.ts',
  timeout: 90_000,
  // Each test starts its own apps, each with its own data directory and port, so files run side by side
  // (tests within a file still run in order). GP_E2E_WORKERS=1 runs one at a time; no more than there are
  // port ranges, or ranges in the run's GP_E2E_BLOCK (`e2e/ports.ts`).
  workers: Math.min(portRanges().count, Number(process.env.GP_E2E_WORKERS) || Math.max(1, Math.floor(availableParallelism() / 2))),
  reporter: [['list']],
  // On GitHub (.github/workflows/e2e.yml): a failed test is tried once more, so one that fails only now and then is
  // told from a broken one, and both are written on the run's page; each failed try keeps its trace and screenshots.
  // The specs that measure time stay out: their limits follow Lars's Mac, and GitHub's machines miss them now and then.
  ...(process.env.CI && {
    testIgnore: '**/*performance.spec.ts',
    retries: 1,
    reporter: [['list'], ['github']],
    use: { trace: 'retain-on-failure', screenshot: 'only-on-failure' },
  }),
});
