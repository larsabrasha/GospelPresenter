// Runs scripts/load/sunday.js against `wrangler dev` on this machine, and notes the CPU the local runtime (workerd)
// spent around it: CPU per request is that time divided by the requests and socket messages k6 counted. Local CPU is
// this machine's, not Cloudflare's (docs/cloudflare.md, "Load"). Nothing is deployed; the data is a new folder each run.
//
//   pnpm build                                     # wrangler.toml's [assets] needs apps/web/dist
//   node scripts/load/run-local.mjs                # one church; any other arguments go to k6, e.g.
//   node scripts/load/run-local.mjs -e CHURCHES=20
//   node scripts/load/run-local.mjs -e CHURCHES=100 -e MODE=ramp -e RAMP=10m
import { spawn, execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../..', import.meta.url));
const port = Number(process.env.GP_LOAD_PORT ?? 8799);
const state = mkdtempSync(join(tmpdir(), 'gp-load-'));
const summary = join(state, 'summary.json');

const wrangler = spawn(
  join(root, 'apps/server/node_modules/.bin/wrangler'),
  ['dev', '--config', 'wrangler.toml', '--port', String(port), '--ip', '127.0.0.1', '--persist-to', state, '--var', 'SPIKE_DEBUG:1', '--show-interactive-dev-session=false'],
  { cwd: join(root, 'apps/server'), stdio: ['ignore', 'pipe', 'pipe'], detached: true },
);
let log = '';
/** workerd's CPU and the time when sunday.js's setup was done (its mark in wrangler's log). */
let afterSetup = null;
const read = (d) => {
  log += d;
  if (!afterSetup && log.includes('/api/load-setup-done')) afterSetup = { cpu: workerdCpu(), at: Date.now() };
};
wrangler.stdout.on('data', read);
wrangler.stderr.on('data', read);

const stop = () => {
  try {
    process.kill(-wrangler.pid, 'SIGTERM');
  } catch {
    // already gone
  }
};
process.on('exit', () => {
  stop();
  // GP_LOAD_LOG=<file> keeps wrangler's log, which goes with the data otherwise.
  if (process.env.GP_LOAD_LOG) writeFileSync(process.env.GP_LOAD_LOG, log);
  rmSync(state, { recursive: true, force: true });
});
process.on('SIGINT', () => process.exit(130));

/** The CPU seconds (user + system) of every workerd under wrangler, from `ps`. */
function workerdCpu() {
  const rows = execFileSync('ps', ['-A', '-o', 'pid=,ppid=,time=,comm='], { encoding: 'utf8' })
    .trim()
    .split('\n')
    .map((l) => l.trim().split(/\s+/));
  const children = new Map();
  for (const [pid, ppid] of rows) children.set(ppid, [...(children.get(ppid) ?? []), pid]);
  const mine = new Set();
  const walk = (pid) => {
    for (const c of children.get(pid) ?? []) {
      if (mine.has(c)) continue;
      mine.add(c);
      walk(c);
    }
  };
  walk(String(wrangler.pid));
  let total = 0;
  for (const [pid, , time, ...comm] of rows) {
    if (!mine.has(pid) || !comm.join(' ').includes('workerd')) continue;
    const [a, b, c] = time.split(':').map(Number); // [[dd-]hh:]mm:ss.ss
    total += c === undefined ? a * 60 + b : a * 3600 + b * 60 + c;
  }
  return total;
}

const deadline = Date.now() + 60_000;
for (;;) {
  try {
    if ((await fetch(`http://127.0.0.1:${port}/api/auth/state`)).status < 500) break;
  } catch {
    // not up yet
  }
  if (Date.now() > deadline || wrangler.exitCode !== null) {
    console.error(log);
    throw new Error('wrangler dev did not start');
  }
  await new Promise((r) => setTimeout(r, 500));
}

const cpuBefore = workerdCpu();
const started = Date.now();
const k6 = spawn('k6', ['run', '-e', `BASE=http://127.0.0.1:${port}`, '--summary-export', summary, ...process.argv.slice(2), join(root, 'scripts/load/sunday.js')], { stdio: 'inherit' });
const code = await new Promise((r) => k6.on('exit', r));
const cpuEnd = workerdCpu();
const end = Date.now();
const setupDone = afterSetup ?? { cpu: cpuBefore, at: started };
const cpu = cpuEnd - setupDone.cpu;
const seconds = (end - setupDone.at) / 1000;

const m = JSON.parse(readFileSync(summary, 'utf8')).metrics;
const setupRequests = m['http_reqs{phase:setup}']?.count ?? 0;
const requests = (m.http_reqs?.count ?? 0) - setupRequests;
const wsReceived = m.ws_msgs_received?.count ?? 0;
const wsSent = m.ws_msgs_sent?.count ?? 0;
const pull = m.gp_pull_ms ?? {};
const push = m.gp_push_ms ?? {};
const slide = m.gp_slide_ms ?? {};
const ms = (x) => (x === undefined ? '-' : `${x.toFixed(1)} ms`);
process.stdout.write(
  [
    '',
    `setup: ${setupRequests} requests, workerd CPU ${(setupDone.cpu - cpuBefore).toFixed(1)} s in ${((setupDone.at - started) / 1000).toFixed(0)} s`,
    `after setup: workerd CPU ${cpu.toFixed(1)} s over ${seconds.toFixed(0)} s (${((cpu / seconds) * 100).toFixed(0)}% of one core)`,
    `requests ${requests}, socket messages ${wsSent} sent to the server, ${wsReceived} received`,
    `CPU per request (HTTP + socket message sent to the server): ${ms((cpu * 1000) / Math.max(1, requests + wsSent))}`,
    `first pull: med ${ms(m.gp_first_pull_ms?.med)}, max ${ms(m.gp_first_pull_ms?.max)}`,
    `pull: med ${ms(pull.med)}, p90 ${ms(pull['p(90)'])}, p99 ${ms(pull['p(99)'])}, max ${ms(pull.max)}`,
    `push: med ${ms(push.med)}, p90 ${ms(push['p(90)'])}, p99 ${ms(push['p(99)'])}, max ${ms(push.max)}`,
    `a slide to a phone: med ${ms(slide.med)}, p90 ${ms(slide['p(90)'])}, p99 ${ms(slide['p(99)'])}, max ${ms(slide.max)}`,
    `received by k6: ${((m.data_received?.count ?? 0) / 1e6).toFixed(1)} MB`,
    // A ramp's tenths: the churches running, then pull and push p99 and max, and what failed (sunday.js, `at`).
    ...Object.keys(m)
      .map((k) => /^gp_pull_ms\{at:(\d+)\}$/.exec(k)?.[1])
      .filter(Boolean)
      .toSorted((a, b) => a - b)
      .map((at) => {
        const [p, q, f] = [m[`gp_pull_ms{at:${at}}`], m[`gp_push_ms{at:${at}}`], m[`gp_refused{at:${at}}`]];
        return `up to ${at} churches: pull p99 ${ms(p?.['p(99)'])} max ${ms(p?.max)}; push p99 ${ms(q?.['p(99)'])} max ${ms(q?.max)}; failed ${f?.count ?? 0}`;
      }),
    '',
  ].join('\n'),
);
if (/error|exception/i.test(log)) process.stdout.write(`wrangler's log has errors; its last lines:\n${log.split('\n').slice(-30).join('\n')}\n`);
process.exit(code ?? 1);
