// The thinning of the backups' copy off Cloudflare (backup-thin-nas.py), held to the bucket's own rule
// (backup-retention.ts): within a year it keeps what the bucket keeps, so a COPY brings nothing back.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { backupDay, keptBackups } from '../src/backup-retention.ts';

const script = join(import.meta.dirname, '..', 'backup-thin-nas.py');
const today = '2026-12-19';

/** Every day from `from` back `count` days, newest first. */
function days(from: string, count: number): string[] {
  const start = Date.parse(`${from}T00:00:00Z`);
  return Array.from({ length: count }, (_, i) => backupDay(new Date(start - i * 86_400_000)));
}

/** A copied bucket with one organisation: its nights, each naming files and Bibles, and those files. */
function copy(nights: Record<string, { blobs?: string[]; bibles?: string[] } | string>, files: string[] = [], bibles: string[] = []) {
  const root = mkdtempSync(join(tmpdir(), 'gp-thin-'));
  const org = join(root, 'orgs', 'org1');
  for (const sub of ['nights', 'files', 'bibles']) mkdirSync(join(org, sub), { recursive: true });
  for (const [day, night] of Object.entries(nights)) {
    writeFileSync(join(org, 'nights', `${day}.json`), typeof night === 'string' ? night : JSON.stringify({ blobs: [], bibles: [], ...night }));
  }
  for (const hash of files) writeFileSync(join(org, 'files', hash), 'x');
  for (const hash of bibles) writeFileSync(join(org, 'bibles', `${hash}.json`), '{}');
  return { root, org };
}

function thin(root: string, ...args: string[]) {
  try {
    return { code: 0, out: execFileSync('python3', [script, root, '--today', today, ...args], { encoding: 'utf8', stdio: 'pipe' }) };
  } catch (e) {
    return { code: (e as { status: number }).status, out: '' };
  }
}

const left = (org: string, sub: string) => readdirSync(join(org, sub)).map((f) => f.replace(/\.json$/, '')).toSorted();

describe('thinning the backups copied off Cloudflare', () => {
  it('keeps within a year the nights the bucket keeps', () => {
    const all = days(today, 365);
    const { root, org } = copy(Object.fromEntries(all.map((d) => [d, {}])));

    thin(root);

    expect(left(org, 'nights')).toEqual([...keptBackups(all, today)].toSorted());
  });

  it('keeps the newest night of each month older than a year', () => {
    const { root, org } = copy(Object.fromEntries(days('2025-11-30', 70).map((d) => [d, {}])));

    thin(root);

    expect(left(org, 'nights')).toEqual(['2025-09-30', '2025-10-31', '2025-11-30']);
  });

  it('removes a file and a Bible no kept night names', () => {
    const { root, org } = copy({ '2026-12-19': { blobs: ['a'], bibles: ['b1'] }, '2026-12-18': {}, '2025-01-01': { blobs: ['z'], bibles: ['b9'] }, '2025-01-31': {} }, ['a', 'z'], ['b1', 'b9']);

    thin(root);

    expect([left(org, 'files'), left(org, 'bibles')]).toEqual([['a'], ['b1']]);
  });

  it('removes nothing, and fails, when a kept night cannot be read', () => {
    const { root, org } = copy({ '2026-12-19': '{not json', '2025-01-01': {}, '2025-01-31': {} }, ['a']);

    const run = thin(root);

    expect([run.code, left(org, 'nights').length, existsSync(join(org, 'files', 'a'))]).toEqual([1, 3, true]);
  });

  it('removes nothing on a dry run', () => {
    const { root, org } = copy(Object.fromEntries(days(today, 40).map((d) => [d, {}])), ['a']);

    thin(root, '--dry-run');

    expect([left(org, 'nights').length, left(org, 'files')]).toEqual([40, ['a']]);
  });
});
