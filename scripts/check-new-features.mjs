// Part of `pnpm lint`: tells of a new feature whose row in packages/core/src/features.ts is older than 30 days
// (docs/new-features.md): approve it and take the row away, or take the feature away. It only tells, and always exits
// 0: a check that failed would turn main red by the days going by, with nothing changed. On GitHub it is a warning on
// the run's page, on every pull request and in the Monday run (.github/workflows/app-checks.yml).
// Usage: node scripts/check-new-features.mjs [list.ts] [today, as 2027-01-31]: the arguments are the tests'.
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const DAYS = 30;
const LIST = 'packages/core/src/features.ts';
const file = process.argv[2] ? resolve(process.argv[2]) : fileURLToPath(new URL(`../${LIST}`, import.meta.url));
const today = process.argv[3] ? new Date(process.argv[3]) : new Date();
const { NEW_FEATURES } = await import(pathToFileURL(file).href);

for (const [name, { issue, added }] of Object.entries(NEW_FEATURES)) {
  const days = Math.floor((today - new Date(added)) / 86_400_000);
  // A date that is none gives NaN, which is told of too.
  if (days <= DAYS) continue;
  const text = `the new feature ${name} (issue ${issue}) has been in the list since ${added}, more than ${DAYS} days: approve it and take its row away, or take the feature away (docs/new-features.md)`;
  console.log(process.env.GITHUB_ACTIONS ? `::warning file=${LIST},title=An old new feature::${text}` : `warning: ${text}`);
}
