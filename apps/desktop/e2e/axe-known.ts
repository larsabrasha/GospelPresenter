// What axe (@axe-core/playwright) reports on each main page, judged (docs/robustness-testing.md, "Accessibility (axe)"):
// a serious or critical finding fails unless KNOWN has it for that page; the rest are listed as the test's annotations.
// KNOWN only shrinks: a page's rule with more elements than written fails, as does one no longer found (take it off).
import { expect, test } from '@playwright/test';
import type { AxeBuilder } from '@axe-core/playwright';

/** One run of axe: the page in one theme at one width. */
export type AxeRun = { name: string; results: Awaited<ReturnType<AxeBuilder['analyze']>> };

/**
 * The serious and critical findings left for now, per page (the name checkAccessibility is given): the rule's id and
 * the most elements it finds in any one run. Each is a change to the UI, for Lars to decide.
 */
const KNOWN: Record<string, Record<string, number>> = {
  'start page': { 'color-contrast': 7 },
  // The same as the start page's (the logo, Beta, a week's heading, the line under a row's name), with five weeks shown,
  // and with what a search finds.
  'start page, earlier': { 'color-contrast': 13 },
  'start page, search': { 'color-contrast': 13 },
  event: { 'color-contrast': 11 },
  presentation: { 'color-contrast': 4 },
  live: { 'color-contrast': 6, 'label-content-name-mismatch': 1 },
  song: { 'color-contrast': 7 },
  Inställningar: { 'color-contrast': 10 },
  // The app's own buttons: the light blue one twice, and the blue one.
  'song translation': { 'color-contrast': 2 },
  'pasting a translation': { 'color-contrast': 1 },
  // Every settings group's own colours: its caption, its blue action and the line under it.
  'the languages of the songs': { 'color-contrast': 3 },
  'a new feature’s users': { 'color-contrast': 3 },
  // The caption and the line under it, the blue button, and superadminläge's own in the line at the top.
  'when a new feature starts': { 'color-contrast': 4 },
  'the guests’ Bibles': { 'color-contrast': 1 },
  // The credits, in the theme's own colour.
  'Följ med, a song': { 'color-contrast': 1 },
};

type Finding = { impact: string; help: string; nodes: number; runs: Set<string>; targets: Set<string> };

/** The findings of every run by rule, each with the most elements one run found and where. */
function byRule(runs: AxeRun[]) {
  const serious = new Map<string, Finding>();
  const rest = new Map<string, Finding>();
  for (const run of runs) {
    for (const v of run.results.violations) {
      const map = v.impact === 'serious' || v.impact === 'critical' ? serious : rest;
      const f = map.get(v.id) ?? { impact: v.impact ?? 'unknown', help: v.help, nodes: 0, runs: new Set(), targets: new Set() };
      f.nodes = Math.max(f.nodes, v.nodes.length);
      f.runs.add(run.name);
      for (const n of v.nodes.slice(0, 4)) f.targets.add(n.target.join(' '));
      map.set(v.id, f);
    }
  }
  return { serious, rest };
}

const describe = (id: string, f: Finding) =>
  `${id} (${f.impact}): ${f.help}; ${f.nodes} element(s), in ${[...f.runs].join(', ')}: ${[...f.targets].join(' | ')}`;

/** Fails on a serious or critical finding KNOWN does not have, or on KNOWN out of date; lists the rest. */
export function judgeAccessibility(page: string, runs: AxeRun[]) {
  const { serious, rest } = byRule(runs);
  const known = KNOWN[page] ?? {};
  const problems: string[] = [];
  for (const [id, f] of serious) {
    const most = known[id];
    if (most === undefined) problems.push(describe(id, f));
    else if (f.nodes > most) problems.push(`more than the ${most} known: ${describe(id, f)}`);
    else if (f.nodes < most) test.info().annotations.push({ type: 'axe: lower KNOWN', description: `${page}: ${id} ${most} → ${f.nodes}` });
  }
  for (const id of Object.keys(known)) if (!serious.has(id)) problems.push(`${id} is no longer found on ${page}: take it off KNOWN`);
  for (const [id, f] of rest) test.info().annotations.push({ type: `axe: ${page}`, description: describe(id, f) });
  // Every finding of every run, each element's html and axe's account of it, for the one who fixes them.
  const found = runs.map((r) => ({ run: r.name, violations: r.results.violations.map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.map((n) => ({ target: n.target, html: n.html, summary: n.failureSummary })) })) }));
  void test.info().attach(`axe ${page}`, { body: JSON.stringify(found, null, 1), contentType: 'application/json' });
  expect(problems, `axe on ${page} (apps/desktop/e2e/axe-known.ts)`).toEqual([]);
}
