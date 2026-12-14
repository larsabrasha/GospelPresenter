// A seeded random walk through the UI (docs/robustness-testing.md, "A random walk through the UI"): from a few
// churches it clicks what a page offers, types into fields, presses Esc, goes back and reloads, and after each step
// checks what needs no script (walk/checks.ts). Not in `pnpm e2e`: it runs only with one of
//   GP_WALK_RUNS=50 pnpm --filter @gp/desktop exec playwright test random-walk    50 walks from each start
//   GP_WALK_SEED=full:123456 …                                                     one walk again, by its start and seed
//   GP_WALK_PATH=walk-report/<run>/findings/<walk>/shortest.json …                 a saved walk's steps again
// GP_WALK_STARTS=empty,phone picks starts, GP_WALK_STEPS the most steps a walk takes (200), GP_WALK_SHRINK the most
// replays that shorten one finding (30), GP_WALK_OUT where the report goes. Each walk starts its own apps.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { expect, test } from '@playwright/test';
import type { Desktop } from './apps.ts';
import { dialogsAsked, setOffline, startChurch, STARTS, tryAgain, type Start } from './walk/church.ts';
import { check, pathPattern, settle, signature, stranded, watchPage, type Problem } from './walk/checks.ts';
import { random, seedOf } from './walk/random.ts';
import { record, runDir, shrunkAlready, type Finding } from './walk/report.ts';
import { chooseStep, describeStep, doStep, type Step } from './walk/steps.ts';

const RUNS = Number(process.env.GP_WALK_RUNS ?? 0);
const PATH = process.env.GP_WALK_PATH;
const SEED = process.env.GP_WALK_SEED;
test.skip(!RUNS && !PATH && !SEED, 'only with GP_WALK_RUNS=<walks per start>, GP_WALK_SEED=<start>:<seed> or GP_WALK_PATH=<walk.json>');
const MAX_STEPS = Number(process.env.GP_WALK_STEPS ?? 200);
const SHRINK = Number(process.env.GP_WALK_SHRINK ?? 30);
/** The longest shrinking of one finding takes, after which its shortest walk so far is kept. */
const SHRINK_MS = 10 * 60_000;
/**
 * The longest one step may take, its checks included, and a whole walk: past either the walk stops with a `hang`
 * finding, so one stuck app costs a finding and not the run (GP_WALK_STEP_MS, GP_WALK_MS).
 */
const STEP_MS = Number(process.env.GP_WALK_STEP_MS ?? 90_000);
const WALK_MS = Number(process.env.GP_WALK_MS ?? 20 * 60_000);

class Hang extends Error {}

/** `p`, or a Hang after `ms`. */
async function within<T>(ms: number, p: Promise<T>): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<never>((_, reject) => (timer = setTimeout(() => reject(new Hang()), ms))); // the time limit itself
  try {
    return await Promise.race([p, late]);
  } finally {
    clearTimeout(timer);
  }
}

/** Closes the apps, and kills one that does not close. */
async function closeAll(apps: Desktop[]) {
  await Promise.all(apps.map((a) => within(15_000, a.app.close()).catch(() => void a.app.process().kill('SIGKILL'))));
}

test.describe.configure({ mode: 'parallel' });

/** A problem's first sighting in a walk: the steps up to it, a picture and the console then. */
interface Sighting {
  signature: string;
  problems: Problem[];
  steps: Step[];
  shot?: Buffer;
  log: string[];
}

interface Outcome {
  steps: Step[];
  missed: number;
  sightings: Sighting[];
  /** The pages the walk came to, their ids made general. */
  paths: string[];
}

/**
 * Starts the church and walks: `seed`'s own steps, or `replay`'s. With `until`, stops at the first problem with that
 * signature (a shrinking's replay); otherwise notes each signature's first sighting and walks on.
 */
async function walk(start: Start, plan: { seed: number } | { replay: Step[]; until?: string }): Promise<Outcome> {
  const church = await startChurch(start);
  const { page } = church;
  let offline = false;
  // Network errors are expected while the host is down, and for a while after, until the page has reconnected.
  let reconnectedBy = 0;
  const watch = watchPage(page, () => offline || Date.now() < reconnectedBy);
  const rnd = 'seed' in plan ? random(plan.seed) : null;
  const length = 'replay' in plan ? plan.replay.length : Math.ceil(MAX_STEPS / 2) + rnd!.int(Math.floor(MAX_STEPS / 2) + 1);
  // The second computer loses its network for the walk's middle third.
  const [offAt, onAt] = start === 'offline' && rnd ? [Math.floor(length / 3), Math.floor((2 * length) / 3)] : [-1, -1];
  const done: Step[] = [];
  const sightings: Sighting[] = [];
  const seen = new Set<string>();
  const paths = new Set<string>();
  let missed = 0;
  const look = async () => {
    for (const p of await check(page, church.serverDir, watch.take())) {
      const sig = signature(p);
      if (seen.has(sig) || ('until' in plan && plan.until && sig !== plan.until)) continue;
      seen.add(sig);
      watch.note(`!!! ${sig}`);
      sightings.push({ signature: sig, problems: [p], steps: [...done], shot: await page.screenshot().catch(() => undefined), log: [...watch.log] });
    }
    return 'until' in plan && plan.until && sightings.length > 0;
  };
  // What the step is doing, named in a `hang` finding.
  let doing = 'the first checks';
  let step: Step | undefined;
  const oneStep = async (i: number) => {
    doing = 'choosing a step';
    // On Chromium's error page (a load without the host) nothing can be chosen: the walk waits for the host.
    const fixed: Step | undefined = 'replay' in plan ? plan.replay[i] : i === offAt ? { do: 'offline' } : i === onAt ? { do: 'online' } : stranded(page) ? { do: 'key', key: 'Escape' } : undefined;
    step = fixed ?? (await chooseStep(page, rnd!, offline).catch(() => ({ do: 'key', key: 'Escape' }) as const));
    watch.note(`--- ${i + 1}: ${describeStep(step)}`);
    if (step.do === 'offline' || step.do === 'online') {
      doing = step.do === 'offline' ? 'taking the host away' : 'bringing the host back';
      // Offline from the moment the host starts going until it is back and the grace after it has run out.
      const going = step.do === 'offline';
      offline = true;
      await setOffline(church, going);
      offline = going;
      reconnectedBy = Date.now() + 15_000;
    }
    // Back on the error page with the host there again: what Försök igen in the app's dialog does.
    if (!offline && stranded(page)) {
      watch.note('(the page was not loaded: Försök igen in the app’s dialog)');
      await tryAgain(church);
    }
    doing = `a step (${step.do})`;
    const ok = stranded(page) ? false : await doStep(page, step).catch((e: Error) => (watch.note(`(the step failed: ${e.message.split('\n')[0]})`), false));
    if (!ok) missed++;
    done.push(step);
    doing = 'waiting for the page to settle';
    await settle(page);
    for (const asked of await dialogsAsked(church)) watch.note(`(the app asked: ${asked})`);
    // A step that left the app (a link the walk should have skipped) is noted and undone, as it is the walk's own fault.
    // Chromium's error page is not: the app's own load failed, a finding the checks make.
    if (!page.url().startsWith(church.base) && !stranded(page)) {
      watch.note(`(left the app for ${page.url()})`);
      doing = 'going back into the app';
      await page.goto(church.base).catch(() => null);
    }
    paths.add(pathPattern(page.url()));
    doing = 'the checks';
    return look();
  };
  const ends = Date.now() + WALK_MS;
  try {
    if (await within(STEP_MS, look())) return { steps: done, missed, sightings, paths: [] };
    for (let i = 0; i < length; i++) {
      if (Date.now() > ends) {
        doing = `the walk, past ${WALK_MS / 60_000} min`;
        throw new Hang();
      }
      if (await within(STEP_MS, oneStep(i))) break;
    }
  } catch (e) {
    if (!(e instanceof Hang)) throw e;
    // A step that never ended: its own finding, with the steps up to and including it; the walk ends here.
    const p: Problem = { kind: 'hang', message: `stuck ${doing}, over ${STEP_MS / 1000} s` };
    if (doing.startsWith('the walk')) p.message = `${doing} at step ${done.length}`;
    const steps = step && done.at(-1) !== step ? [...done, step] : [...done];
    watch.note(`!!! ${signature(p)}`);
    const shot = await within(10_000, page.screenshot()).catch(() => undefined);
    if (!('until' in plan && plan.until && signature(p) !== plan.until)) sightings.push({ signature: signature(p), problems: [p], steps, shot, log: [...watch.log] });
  } finally {
    await closeAll(church.apps);
  }
  return { steps: done, missed, sightings, paths: [...paths] };
}

/**
 * The shortest walk found that still fails with `sig`: the whole walk first (does it fail again?), then parts of it
 * left out, halves first, then smaller (delta debugging), within GP_WALK_SHRINK replays and SHRINK_MS.
 */
async function shrink(start: Start, sig: string, steps: Step[]): Promise<Pick<Finding, 'shortest' | 'replays' | 'reproduced'>> {
  const deadline = Date.now() + SHRINK_MS;
  let replays = 0;
  const fails = async (candidate: Step[]) => {
    replays++;
    const o = await walk(start, { replay: candidate, until: sig });
    return o.sightings.length ? o.sightings[0]!.steps : null;
  };
  const again = await fails(steps);
  if (!again) return { replays, reproduced: false };
  let best = again;
  let parts = 2;
  const more = () => replays < SHRINK && Date.now() < deadline;
  while (best.length > 1 && more()) {
    const size = Math.ceil(best.length / parts);
    let shorter: Step[] | null = null;
    for (let at = 0; at < best.length && !shorter && more(); at += size) shorter = await fails([...best.slice(0, at), ...best.slice(at + size)]);
    if (shorter) {
      best = shorter;
      parts = Math.max(parts - 1, 2);
    } else if (size === 1) break;
    else parts = Math.min(parts * 2, best.length);
  }
  return { shortest: best, replays, reproduced: true };
}

/** One walk from `start`: walked, each new finding saved and shrunk, its record written. */
async function walkAndRecord(start: Start, n: number, seed: number) {
  const dir = runDir();
  const began = Date.now();
  const outcome = await walk(start, { seed });
  const findings: Finding[] = [];
  for (const [k, s] of outcome.sightings.entries()) {
    const at = join(dir, 'findings', `${start}-${seed}-${k + 1}`);
    mkdirSync(at, { recursive: true });
    writeFileSync(join(at, 'walk.json'), JSON.stringify({ start, seed, steps: s.steps }, null, 1));
    writeFileSync(join(at, 'console.txt'), s.log.join('\n'));
    if (s.shot) writeFileSync(join(at, 'screenshot.png'), s.shot);
    const shrunk = shrunkAlready(dir, s.signature, s.steps.length) ? { replays: 0, reproduced: null } : await shrink(start, s.signature, s.steps);
    if (shrunk.shortest) writeFileSync(join(at, 'shortest.json'), JSON.stringify({ start, seed, steps: shrunk.shortest }, null, 1));
    findings.push({ signature: s.signature, problems: s.problems, steps: s.steps, dir: at, ...shrunk });
  }
  record(dir, { start, n, seed, steps: outcome.steps.length, missed: outcome.missed, ms: Date.now() - began, paths: outcome.paths, findings });
  expect(findings.map((f) => f.signature), `seed ${seed}; the report: ${join(dir, 'report.md')}`).toEqual([]);
}

/** The run's seeds: GP_WALK_BASE, or the run's own temp directory, so each run walks new ways. */
const base = () => process.env.GP_WALK_BASE ?? basename(process.env.GP_E2E_TMP ?? 'walk');

if (PATH) {
  test(`the walk in ${PATH} passes its checks`, async () => {
    test.setTimeout(30 * 60_000);
    const saved = JSON.parse(readFileSync(PATH, 'utf8')) as { start: Start; steps: Step[] };
    const outcome = await walk(saved.start, { replay: saved.steps });
    for (const s of outcome.sightings) console.log(`${s.signature}\n  after ${s.steps.length} steps: ${s.steps.map(describeStep).join(' → ')}`);
    expect(outcome.sightings.map((s) => s.signature)).toEqual([]);
  });
} else if (SEED) {
  const [start, seed] = SEED.split(':') as [Start, string];
  test(`the walk from ${start} with seed ${seed} passes its checks`, async () => {
    test.setTimeout(3 * 60 * 60_000);
    await walkAndRecord(start, 0, Number(seed));
  });
} else {
  const starts = (process.env.GP_WALK_STARTS?.split(',') ?? STARTS) as Start[];
  for (const start of starts)
    for (let n = 1; n <= RUNS; n++)
      test(`walk ${n} from ${start} passes its checks`, async () => {
        test.setTimeout(3 * 60 * 60_000); // a walk, then shrinking each finding it made, up to SHRINK_MS each
        await walkAndRecord(start, n, seedOf(`${base()}:${start}:${n}`));
      });
}
