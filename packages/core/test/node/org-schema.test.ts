// The steps that bring an organisation's database up to date (org-schema.ts). That a real one comes through them with
// its rows as they were is the server's test (apps/server/test/migration.test.ts).
import { expect, it } from 'vitest';
import { orgMigrations, SCHEMA_BASELINE, SCHEMA_VERSION } from '../../src/org-schema.ts';

it('every version since the baseline has its step, so none is forgotten when the number is raised', () => {
  const versions = Object.keys(orgMigrations).map(Number);

  expect(versions).toEqual(Array.from({ length: SCHEMA_VERSION - SCHEMA_BASELINE }, (_, i) => SCHEMA_BASELINE + 1 + i));
});
