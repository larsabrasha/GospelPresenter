// scripts/check-new-features.mjs, part of `pnpm lint`: it tells of a new feature more than 30 days old, and never fails.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ROOT } from './source.ts';

describe('the check of old new features', () => {
  let dir: string;
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'gp-features-'));
  });
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  /** What the check says on 2027-03-31 of a made-up feature added on `added`. */
  function check(added: string, env: Record<string, string> = {}) {
    const file = join(dir, 'list.mjs');
    writeFileSync(file, `export const NEW_FEATURES = { singingFish: { issue: 1, added: '${added}' } };\n`);
    const r = spawnSync('node', [`${ROOT}/scripts/check-new-features.mjs`, file, '2027-03-31'], { encoding: 'utf8', env: { ...process.env, GITHUB_ACTIONS: '', ...env } });
    return { status: r.status, out: r.stdout };
  }

  it('says nothing of a row 30 days old', () => {
    expect(check('2027-03-01')).toEqual({ status: 0, out: '' });
  });

  it('tells of a row 31 days old, and does not fail', () => {
    const r = check('2027-02-28');

    expect(r.status).toBe(0);
    expect(r.out).toMatch(/^warning: the new feature singingFish \(issue 1\)/);
  });

  it("tells it as a warning on the run's page on GitHub", () => {
    expect(check('2027-02-28', { GITHUB_ACTIONS: 'true' }).out).toMatch(/^::warning file=packages\/core\/src\/features\.ts,/);
  });
});
