// A night of a backup turned into an export zip from a copy of the bucket in a folder (scripts/backup-zip.mjs --dir),
// as a restore from the NAS's copy does with no Cloudflare.
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readZip, zipEntryBytes } from '@gp/core';
import { describe, expect, it } from 'vitest';

const script = join(import.meta.dirname, '..', '..', '..', 'scripts', 'backup-zip.mjs');

/** A night as backup-r2.ts writes it, of an organisation named after its day. */
const night = (day: string, blobs: string[] = [], bibles: string[] = []) => ({
  format: 1,
  orgName: `Kyrkan ${day}`,
  exportedAt: 0,
  users: [{ id: 'u1' }],
  rows: { songs: [{ id: 's1' }] },
  blobs,
  bibles,
});

/** A copy of the bucket with one organisation: its nights, files, Bibles and, if given, the index. */
function copy(nights: ReturnType<typeof night>[], files: string[] = [], bibles: string[] = [], indexNights?: string[]) {
  const root = mkdtempSync(join(tmpdir(), 'gp-zip-'));
  const org = join(root, 'orgs', 'org1');
  for (const sub of ['nights', 'files', 'bibles']) mkdirSync(join(org, sub), { recursive: true });
  for (const n of nights) writeFileSync(join(org, 'nights', `${n.orgName.slice(7)}.json`), JSON.stringify(n));
  for (const hash of files) writeFileSync(join(org, 'files', hash), `file ${hash}`);
  for (const hash of bibles) writeFileSync(join(org, 'bibles', `${hash}.json`), '{}');
  if (indexNights) writeFileSync(join(org, 'index.json'), JSON.stringify({ nights: Object.fromEntries(indexNights.map((d) => [d, {}])) }));
  return root;
}

/** The zip the script makes of `root`, by entry name. */
function zipOf(root: string, ...args: string[]) {
  const out = join(root, 'out.zip');
  execFileSync('node', ['--experimental-transform-types', '--disable-warning=ExperimentalWarning', script, '--dir', root, '--org', 'org1', '--out', out, ...args], { stdio: 'pipe' });
  const data = readFileSync(out);
  return new Map(readZip(data).map((e) => [e.name, new TextDecoder().decode(zipEntryBytes(data, e))]));
}

describe('a backup zip from a copy in a folder', () => {
  it('holds the newest night with its files and Bibles', () => {
    const root = copy([night('2026-12-18'), night('2026-12-19', ['a'], ['b'])], ['a'], ['b']);

    const zip = zipOf(root);

    expect([[...zip.keys()].toSorted(), JSON.parse(zip.get('manifest.json')!).orgName, zip.get('blobs/a')]).toEqual([
      ['bibles/b.json', 'blobs/a', 'manifest.json', 'rows/songs.json', 'users.json'],
      'Kyrkan 2026-12-19',
      'file a',
    ]);
  });

  it('holds the night asked for', () => {
    const root = copy([night('2026-12-18'), night('2026-12-19')]);

    const zip = zipOf(root, '--night', '2026-12-18');

    expect(JSON.parse(zip.get('manifest.json')!).orgName).toBe('Kyrkan 2026-12-18');
  });

  it('takes the nights the folder has, not those its index names', () => {
    const root = copy([night('2025-06-30'), night('2026-12-19')], [], [], ['2026-12-19', '2026-12-20']);

    const zip = zipOf(root);

    expect(JSON.parse(zip.get('manifest.json')!).orgName).toBe('Kyrkan 2026-12-19');
  });
});
