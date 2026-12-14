// A random walk run's records, one file per walk, and its report (Markdown, in Swedish for Lars): the findings
// grouped by their error, each with its shortest walk and how to run it again. Walks run side by side in several
// workers, so each writes its record and then the report anew from every record there is.
import { mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describeStep, type Step } from './steps.ts';
import type { Problem } from './checks.ts';

export interface Finding {
  signature: string;
  problems: Problem[];
  /** The walk up to and with the step after which the check failed. */
  steps: Step[];
  /** The shortest walk found that still fails with the same signature, if shrinking ran. */
  shortest?: Step[];
  /** Replays that shrinking made, and whether the first one (the whole walk again) failed as well. */
  replays: number;
  reproduced: boolean | null;
  /** Its screenshot, console and walk files. */
  dir: string;
}

export interface WalkRecord {
  start: string;
  n: number;
  seed: number;
  steps: number;
  missed: number;
  ms: number;
  /** The pages it came to, ids made general (`/presentations/:id`). */
  paths: string[];
  /** The first sighting of each kind of problem in the walk; the walk goes on past it. */
  findings: Finding[];
}

/** The run's directory: GP_WALK_OUT (by default apps/desktop/walk-report), then one per `pnpm e2e` run. */
export function runDir(): string {
  const root = process.env.GP_WALK_OUT ?? join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'walk-report');
  const run = process.env.GP_E2E_TMP ? basename(process.env.GP_E2E_TMP) : 'run';
  const dir = join(root, run);
  mkdirSync(join(dir, 'walks'), { recursive: true });
  return dir;
}

/** Writes a walk's record, then the report from all of the run's records. */
export function record(dir: string, r: WalkRecord) {
  writeFileSync(join(dir, 'walks', `${r.start}-${r.n}.json`), JSON.stringify(r, null, 1));
  const all = readdirSync(join(dir, 'walks')).map((f) => JSON.parse(readFileSync(join(dir, 'walks', f), 'utf8')) as WalkRecord);
  const tmp = join(dir, `report.${process.pid}.md`);
  writeFileSync(tmp, report(dir, all));
  renameSync(tmp, join(dir, 'report.md'));
}

/** A finding already shrunk elsewhere in the run to `length` steps or fewer: shrinking another is time lost. */
export function shrunkAlready(dir: string, signature: string, length: number): boolean {
  return readdirSync(join(dir, 'walks')).some((file) => {
    const r = JSON.parse(readFileSync(join(dir, 'walks', file), 'utf8')) as WalkRecord;
    return r.findings.some((f) => f.signature === signature && !!f.shortest && f.shortest.length <= length);
  });
}

function report(dir: string, all: WalkRecord[]): string {
  const starts = [...new Set(all.map((r) => r.start))].toSorted();
  const lines = ['# Slumpvandring genom appen', '', `${all.length} vandringar, ${all.reduce((n, r) => n + r.steps, 0)} steg.`, ''];
  lines.push('| Start | Vandringar | Steg | Missade steg | Med fynd | Tid |', '|---|---|---|---|---|---|');
  for (const s of starts) {
    const rs = all.filter((r) => r.start === s);
    const sum = (f: (r: WalkRecord) => number) => rs.reduce((n, r) => n + f(r), 0);
    lines.push(`| ${s} | ${rs.length} | ${sum((r) => r.steps)} | ${sum((r) => r.missed)} | ${rs.filter((r) => r.findings.length).length} | ${Math.round(sum((r) => r.ms) / 60_000)} min |`);
  }
  const reached = new Map<string, number>();
  for (const r of all) for (const p of r.paths) reached.set(p, (reached.get(p) ?? 0) + 1);
  lines.push('', `Sidor som vandringarna kom till (${reached.size}), med antal vandringar: ${[...reached].toSorted((a, b) => b[1] - a[1]).map(([p, n]) => `\`${p}\` ${n}`).join(', ')}.`);
  const groups = new Map<string, { start: string; f: Finding }[]>();
  for (const r of all) for (const f of r.findings) groups.set(f.signature, [...(groups.get(f.signature) ?? []), { start: r.start, f }]);
  lines.push('', `## Fynd: ${groups.size} olika`, '');
  if (!groups.size) lines.push('Inga.');
  const shortestOf = (f: Finding) => (f.shortest ?? f.steps).length;
  for (const [sig, fs] of [...groups].toSorted((a, b) => b[1].length - a[1].length)) {
    const best = fs.reduce((a, b) => (shortestOf(b.f) < shortestOf(a.f) ? b : a));
    const f = best.f;
    lines.push(`### ${sig}`, '');
    lines.push(`${fs.length} vandringar (${[...new Set(fs.map((x) => x.start))].join(', ')}).`, '');
    lines.push('```', ...f.problems.map((p) => `${p.kind}: ${p.message}`.slice(0, 600)), '```', '');
    const how = f.shortest ? `Kortaste vandringen, ${f.shortest.length} steg (från ${f.steps.length}, ${f.replays} omkörningar)` : `Vandringen, ${f.steps.length} steg (inte förkortad${f.reproduced === false ? ': felet kom inte igen när den kördes om' : ''})`;
    lines.push(`${how}, start \`${best.start}\`:`, '');
    const steps = f.shortest ?? f.steps;
    if (!steps.length) lines.push('(inga steg: det syns redan när kyrkan har startat)');
    for (const [i, s] of steps.entries()) lines.push(`${i + 1}. ${describeStep(s)}`);
    const rel = relative(dir, f.dir);
    lines.push('', `Skärmbild och konsol: \`${rel}/\`. Kör igen:`, '');
    lines.push('```sh', `GP_WALK_PATH=${join(f.dir, f.shortest ? 'shortest.json' : 'walk.json')} pnpm --filter @gp/desktop exec playwright test random-walk`, '```', '');
  }
  return `${lines.join('\n')}\n`;
}
