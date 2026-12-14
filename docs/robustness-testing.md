# Robustness and performance testing: the plan

What to add beyond the unit, server and e2e tests, most value for the effort first (Lars, 2026-12-13). Each step says
what it is, where it goes, when it is done, and roughly what it costs; a step built says so, and what it left out.

What there was already: a seeded run of random edits on three clients (`random interleavings on three clients converge`
in apps/server/test/sync.test.ts, 40 rounds, five mutators, one seed per adapter); a lost push response
(`loseNextPushResponse` in apps/server/test/harness.ts); going offline in the browser (apps/desktop/e2e/offline.spec.ts);
timings of the most used flows (docs/performance.md); and the security review of 2026-12-05 (docs/security-review.md).

## 1. Sync as properties, with faults (fast-check): built

Built on 2026-12-13: apps/server/test/sync-properties.test.ts, its steps in apps/server/test/sync-steps.ts. Each run
is a new church (an Admin and two users, four songs, a presentation with two items) and a generated list of up to 30
steps: an edit on one of the three devices, or a fault. The edits are 27 mutators on a small pool of ids so they
collide: items, presentations and their trash, songs and their parts, labels, events and their fields; texts as people
write them, with the odd emoji, sometimes blank. The faults are a device offline and back, a push or a pull whose
answer is lost, a push sent twice, and on the Node adapters the server restarted on the same data. Two properties:

- After the network is back and every device has synced, every device holds the server's rows and nothing pending; a
  refusal is a mutator's code, never an exception the server caught; the change log's seqs rise; another sync changes
  nothing.
- A push whose answer is lost, or that is sent twice, changes the server's rows as one push does: the same steps run
  without those faults give the same rows, the server's clock left out. Convergence cannot see this, as the devices
  follow the server; a server that ran a retried push's last mutation again passed the first property and failed this
  one in 25 runs, shrunk to four steps.

12 runs per property per adapter in `pnpm test`, 18 s for the three; turbo caches it, so an unchanged package tries no
new seed. `pnpm test:properties` runs only these, uncached, 500 runs per property and adapter (`GP_SYNC_RUNS` for
another count), when asked and never on a schedule (Lars, 2026-12-13). A failure prints the seed and path that
`GP_SYNC_SEED` and `GP_SYNC_PATH` run again; the fix keeps that case as a test of its own. 300 runs on Node and 100 on
node:sqlite and Workers found nothing.

Left out: a pull page cut off and a poke that never comes (the steps do not start the poke socket); custom slides,
templates and media among the mutators; whether undo after a sync gives the rows before; and the second property with
a lost pull, which changes what a device has when it next edits, so the two runs differ for good reason.

## 2. Fuzzing what comes from outside (fast-check): built

Built on 2026-12-13, in packages/core/test/node: fuzz-readers.test.ts, fuzz-mutators.test.ts, and what they share in
fuzz.ts and zod-arbitrary.ts. A reader takes any bytes or text, and a valid file damaged a few bytes at a time, and
must read it or refuse it as it means to (a MutationError, or its own error such as NotACalendarError) within a second;
a TypeError, a RangeError or a database's error is a failure.

- The readers: inflate (and what zlib deflated comes back alike), zips (and a zip made reads back), a translation's
  zip, .xlsx and CSV, calendar text (`readIcs`, `eventsFromIcs`, `readSubscription`, with odd lines such as a repeat
  without end or an interval of 0), stored and 1.x JSON, an export's rows (`upgradeLegacyRows`), ProPresenter files,
  and the sniffing of a file's type. A whole zip of a damaged file goes past the zip to the reader of what is in it:
  of 2000 damaged translation zips, none did.
- The mutators: each on a church with a row of each kind, and a song, a presentation and an event in the trash, any
  role, up to eight calls in one area (songs, presentations, the calendar, the rest). The arguments come from each
  mutator's own zod schema, as random ones were refused at the check (7945 of 8000); now about half run, and 122 of
  140 mutators run at least once (those that never do need media, versions or a time zone the seed has not). Then no
  row may point at one that is gone (`PRAGMA foreign_key_check`). A purge that left a song's parts behind was found in
  under 200 runs once the seed had a song in the trash, and not in 2000 before.

Found: a template saved or used with a copy whose item id was taken failed with SQLite's UNIQUE error instead of a
refusal (in 9771 runs). Now `invalid-args`, before anything is written (templates.test.ts); the app's own clients make
new ids, so only another client or a key over MCP met it.

200 runs per property in `pnpm test` (the mutators about 2 s); `pnpm test:properties` runs 4000, and `GP_FUZZ_RUNS`,
`GP_FUZZ_SEED` and `GP_FUZZ_PATH` as for the sync. 20 000 runs of each found nothing more.

Left out: packages/core/src/live-protocol.ts (the live hub parses with a schema and answers `invalid-message`;
fuzzing its handling of messages that pass is a server test of its own); media, versions and time zones among the
seeded rows; and `crates/gp-pptx`, which reads .pptx files people bring, with cargo-fuzz, a step of its own.

## 3. A random walk through the UI (Playwright)

Steps 1 and 2 stop below the UI, and the e2e specs follow a script: they find again what was known could break, never
what was not (Lars, 2026-12-14). A seeded walk clicks what a page offers, as anyone might: a random button, link or
row, text typed into a field (the odd emoji, very long, blank), Esc, back, a page reloaded. It starts from a few
churches (empty, a full one, a phone's width of 390 px, dark, offline for a while) and runs a given number of walks
of up to a few hundred steps each.

After each step, checks that need no script: no error in the console and no unhandled rejection; the page not blank
and no error page; no i18n key shown as text; nothing interactive outside the viewport at 390 px; the core's
foreign keys hold (`PRAGMA foreign_key_check`, as in step 2). A failure saves its seed and steps, a screenshot and
the console, and `GP_WALK_SEED` and `GP_WALK_PATH` run it again; the steps are shrunk to the shortest walk that still
fails. The fix keeps that case as a test of its own.

Not in `pnpm e2e`: a spec that runs only with an environment variable (`GP_WALK_RUNS` walks), and writes a report
that groups the findings by their error, each with its shortest walk, for fixing one by one. Its findings are crashes
and broken states, not what only reads oddly; Claude driving the app as a volunteer, a technician or an admin could
find those later, at more cost and less repeatably.

Done when 200 walks on each start run clean, or each finding has a fix or a line here. Cost: a day or two, then the
fixes.

## 4. Chaos on a Sunday (Playwright)

The app as a church runs it, with things breaking mid-service: the outputs keep showing what they show, and the
edits made meanwhile arrive once things are back.

- During live: the desktop host stopped and started again; the network to the server dropped for 30 s on the
  operator's device and on a screen; a screen's page reloaded; the operator's window closed and opened.
- One spec, built on the Sunday in apps/desktop/e2e/journeys.spec.ts and the offline helpers of offline.spec.ts.

Done when the spec passes 10 runs in 10 on a loaded machine. Cost: a day or two; the timing is the hard part.

## 5. Dependencies in CI

`pnpm audit --audit-level high` in .github/workflows/app-checks.yml, `cargo audit` for crates/gp-pptx, and Dependabot
for npm, cargo and the workflows' actions, grouped weekly so it is one pull request, not twenty.

Done when a known vulnerable version fails the check. Cost: an hour.

## 6. Accessibility (axe)

`@axe-core/playwright` in a helper in apps/desktop/e2e/flows.ts, called on each main page in the specs that already open
them: light and dark, a computer's width and a phone's (390 px). Serious and critical findings fail; the rest are
listed. The first run will find many; fix them page by page, with a list of known ones that only shrinks.

Done when the start page, an event, live, a song and Inställningar pass. Cost: a day, then the fixes.

## 7. A long Sunday (soak)

A run of some hours: the desktop host presents slides, songs, pictures and video, live changes every few seconds, two
screens and a remote connected. Every ten minutes it notes the heap of each window, the number of DOM nodes, the
host's memory and the open sockets. A line that keeps rising is a leak.

Not in `pnpm e2e`: a spec that runs only with an environment variable, and writes its numbers to a file. Done when one
three-hour run is in docs/performance.md. Cost: a day, then the leaks it finds.

## 8. A Sunday's load on the Worker

The README says whether a church's Sunday stays inside Cloudflare's free plan, 10 ms of CPU a request among its limits,
is not measured. k6 (a load-testing tool) against `wrangler dev`, then against a trial account: one church's Sunday
(10 devices syncing, 3 screens, 50 on `/watch`), then 20 churches at once, noting CPU per request and the slowest
pull. Then past that, to see what fails first and how.

Done when the numbers are in docs/cloudflare.md. Cost: a day or two.

## 9. Mutation testing (Stryker), now and then

Stryker on packages/core/src/mutators/ shows where the tests pass whatever the code does. Too slow for each commit:
run by hand a few times a year, and write a test for each surviving change that matters.

Cost: half a day to set up, a run takes an hour or more.

## Not planned

Canary releases and A/B tests: too few churches to split. JMeter and Gatling: k6 does what step 8 needs. DAST and a
pentest: the review of 2026-12-05 traced the entry points by hand, which found more than a scanner would; a new review
before a larger release does the same.
