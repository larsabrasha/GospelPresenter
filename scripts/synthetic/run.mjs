// A synthetic Sunday on the demo (docs/synthetic-sunday.md): agents play the people of a church, each with a goal in
// its own words, and the run reports where they stumbled. Each run is a `claude -p` whose only tools are a headless
// browser on the demo (browser-tools.mjs), on the person's Claude Code sign-in; nothing else of the machine.
//
//   pnpm synthetic                       the pastor, three runs side by side
//   pnpm synthetic -- --person music     the music leader on a phone; also volunteer, newcomer, visitor
//   pnpm synthetic -- --runs 1 --model haiku --budget 20
//
// Reports go to synthetic-runs/ (git ignores it). Run only when Lars asks: each run spends tokens.
import { execFileSync, spawn } from 'node:child_process';
import { createWriteStream } from 'node:fs';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { dirname, extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { chromium } from '@playwright/test';
import { serveBrowser } from './browser-tools.mjs';
import { PEOPLE, before } from './people.mjs';
import { runReport, summary } from './report.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const DIST = join(ROOT, 'apps', 'web', 'dist-demo');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.wasm': 'application/wasm', '.zip': 'application/zip' };
/** A run that has not ended by then is stopped, its report written from what it did. */
const RUN_LIMIT_MS = 30 * 60_000;

const { values: opts } = parseArgs({
  // pnpm passes on the `--` of `pnpm synthetic -- --runs 1`.
  args: process.argv.slice(2).filter((a, i) => !(i === 0 && a === '--')),
  options: {
    person: { type: 'string', default: 'pastor' },
    runs: { type: 'string', default: '3' },
    model: { type: 'string', default: 'sonnet' },
    budget: { type: 'string' },
    'no-build': { type: 'boolean', default: false },
  },
});
const person = PEOPLE[opts.person];
if (!person) throw new Error(`No person "${opts.person}"; there is ${Object.keys(PEOPLE).join(', ')}.`);
const budget = Number(opts.budget ?? person.budget);

const SYSTEM = `You are playing a person who uses a web app for the first time, in a usability test. You reach the app only through your tools: look shows the screen as an accessibility tree and a screenshot; click, fill, press, choose, drag and switch_window act on it. Know nothing about the app beyond what is on the screen, as an ordinary person would: never guess addresses or hidden features.

Who you are: ${person.persona}

Act as that person would. Before each action, write in looking_for what you are trying to find or do, and in expecting what you think will happen, in ${person.language ?? 'Swedish'} as the person would think it. From your second action on, say in last_step_as_expected whether your previous action did what you expected, and if it did not, in surprise what happened instead. Answer false for anything that differed from what you expected, small things too: a dialog that stayed open, an item that landed elsewhere, a word that meant something else. These answers are the test's result, so be honest about doubt and mistakes.

You have at most ${budget} actions (look is free). When you have reached the goal, or when this person would give up, call report once and stop.`;

/** Cloudflare's asset serving in small, as e2e/demo.spec.ts serves the demo: a file, else index.html. */
function assets() {
  return createServer((req, res) => {
    const file = join(DIST, decodeURIComponent(new URL(req.url, 'http://x').pathname));
    void (async () => {
      const at = (await stat(file).catch(() => null))?.isFile() ? file : join(DIST, 'index.html');
      res.writeHead(200, { 'content-type': TYPES[extname(at)] ?? 'application/octet-stream' }).end(await readFile(at));
    })();
  });
}

/** Runs `claude -p` against the browser at `url`; resolves with its result message, or null. */
function agent(url, dir) {
  const tools = ['look', 'click', 'fill', 'press', 'choose', 'drag', 'switch_window', 'report'].map((t) => `mcp__app__${t}`);
  const args = [
    '-p', person.goal(),
    '--system-prompt', SYSTEM,
    '--mcp-config', JSON.stringify({ mcpServers: { app: { type: 'http', url } } }),
    '--strict-mcp-config',
    '--tools', '',
    '--allowedTools', ...tools,
    '--model', opts.model,
    '--output-format', 'stream-json', '--verbose',
    '--no-session-persistence',
  ];
  return new Promise((resolve) => {
    // In the run's own folder, so the repository's CLAUDE.md is not read as the person's context.
    const child = spawn('claude', args, { cwd: dir, stdio: ['ignore', 'pipe', 'pipe'] });
    const transcript = createWriteStream(join(dir, 'transcript.jsonl'));
    let result = null;
    let rest = '';
    child.stdout.on('data', (chunk) => {
      transcript.write(chunk);
      const lines = (rest + chunk).split('\n');
      rest = lines.pop();
      for (const line of lines) {
        try {
          const message = JSON.parse(line);
          if (message.type === 'result') result = message;
        } catch {
          // A line that is not JSON: kept in the transcript, nothing to read here.
        }
      }
    });
    child.stderr.pipe(createWriteStream(join(dir, 'claude-stderr.log')));
    const limit = setTimeout(() => child.kill('SIGTERM'), RUN_LIMIT_MS);
    child.on('close', () => {
      clearTimeout(limit);
      transcript.end();
      resolve(result);
    });
  });
}

async function oneRun(browser, base, out, run) {
  const dir = join(out, `run-${run}`);
  await mkdir(dir, { recursive: true });
  // A visitor of their own: an empty OPFS, so the demo's content as at first start.
  const context = await browser.newContext({ locale: 'sv-SE', timezoneId: 'Europe/Stockholm', ...person.context });
  const page = await context.newPage();
  await page.goto(base + '/');
  await page.getByTestId('demo-band').waitFor({ timeout: 60_000 });
  const was = await before(page, base);

  const log = [];
  const tools = await serveBrowser({ context, dir, budget, log, watch: person.watch });
  const started = Date.now();
  const result = await agent(tools.url, dir);
  const seconds = (Date.now() - started) / 1000;
  await tools.close();

  const check = await person.check(context.pages()[0], base, was, log).catch((e) => ({ presentation: null, criteria: [{ what: `Kontrollen gick inte: ${e.message.split('\n')[0]}`, ok: false }] }));
  await writeFile(join(dir, 'log.json'), JSON.stringify(log, null, 2));
  await writeFile(join(dir, 'report.md'), runReport({ person, budget, run, log, check, result, seconds }));
  await context.close();
  return { run, log, check, result };
}

if (!opts['no-build']) execFileSync('pnpm', ['--filter', '@gp/web', 'build:demo'], { cwd: ROOT, stdio: 'inherit' });
const server = assets();
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({ args: ['--mute-audio'] });
const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
const out = join(ROOT, 'synthetic-runs', `${stamp}-${opts.person}`);
await mkdir(out, { recursive: true });

const runs = await Promise.all(Array.from({ length: Number(opts.runs) }, (_, i) => oneRun(browser, base, out, i + 1)));
await writeFile(join(out, 'summary.md'), summary(person, runs));
await browser.close();
server.close();
process.stdout.write(`${join(out, 'summary.md')}\n`);
