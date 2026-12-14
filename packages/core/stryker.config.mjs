// Mutation testing of the mutators (docs/robustness-testing.md, "Mutation testing (Stryker), now and then"): by hand,
// `pnpm test:mutation` from the repository's root, never in `pnpm test` or CI. Only the core's own tests run against
// each mutant; the server's sync tests reach the mutators too, but run from another package.
export default {
  testRunner: 'vitest',
  // pnpm keeps the runner out of Stryker's own node_modules, where it looks for plugins: named by its resolved path.
  plugins: [import.meta.resolve('@stryker-mutator/vitest-runner')],
  mutate: ['src/mutators/**/*.ts', '!src/mutators/index.ts'],
  // Each mutant runs only the tests that reached its line in the first, measured run.
  coverageAnalysis: 'perTest',
  // Mutants in module-level constants would rerun every test each; the registry's tables are covered by the rest.
  ignoreStatic: true,
  reporters: ['clear-text', 'progress', 'html', 'json'],
  htmlReporter: { fileName: 'reports/mutation/index.html' },
  jsonReporter: { fileName: 'reports/mutation/mutation.json' },
  // Stryker would rewrite the sandbox's tsconfig.json with the `typescript` package's JavaScript API, which TypeScript 7
  // no longer has: a file that does not exist turns the rewrite off. The sandboxes are then made two folders below the
  // repository's root, as the package is, so the tsconfig's `../../tsconfig.base.json` still reaches the base.
  tempDirName: '../../.stryker-tmp',
  tsconfigFile: 'no-tsconfig-for-stryker.json',
  thresholds: { high: 80, low: 60, break: null },
};
