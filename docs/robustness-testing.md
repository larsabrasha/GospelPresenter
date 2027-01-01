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

## 3. A random walk through the UI (Playwright): built

Steps 1 and 2 stop below the UI, and the e2e specs follow a script. A seeded walk clicks what a page offers, as anyone
might: a random button, link or row, text typed into a field (the odd emoji, very long, blank), Esc, back, a page
reloaded. It starts from a few churches (empty, a full one, a phone's width of 390 px, dark, offline for a while) and
runs a given number of walks of up to a few hundred steps each. After each step, checks that need no script: no error
in the console and no unhandled rejection; the page not blank and no error page; no i18n key shown as text; nothing
interactive outside the viewport at 390 px; the core's foreign keys hold (`PRAGMA foreign_key_check`, as the fuzz tests
in `packages/core/test/node/fuzz-mutators.test.ts`). A failure saves its seed and steps, a screenshot and the console;
`GP_WALK_SEED` and `GP_WALK_PATH` run it again; the steps are shrunk to the shortest walk that still fails. Not in
`pnpm e2e`: a spec under `apps/desktop/e2e` that runs only with an environment variable (`GP_WALK_RUNS` walks), and
writes a report (Markdown) grouping the findings by their error, each with its shortest walk. Avoid destructive steps
that leave the walk with nothing (signing out, deleting the church) or that leave the app (external links, downloads).

Built: `apps/desktop/e2e/random-walk.spec.ts`, with `e2e/walk/` (the churches, the steps, the checks, the report).
`GP_WALK_RUNS=50 pnpm --filter @gp/desktop exec playwright test random-walk.spec` walks 50 times from each start (the
filter needs `.spec`: a worktree's path can hold `random-walk` and match every spec); `GP_WALK_STARTS`, `GP_WALK_STEPS`
(200), `GP_WALK_SHRINK` (30 replays), `GP_WALK_BASE` (the seeds' base, by default the run's temp directory) and
`GP_WALK_OUT` (by default `apps/desktop/walk-report/<run>/`, ignored by git) as the spec's head says. The steps a walk
may take come from what the page offers that is shown and not covered; those that sign out, delete the church,
download, export or print are left out by their texts in `i18n.ts`, and links that leave the app. The full church is
pushed into the host's server as another device would: 40 songs, 14 presentations, 6 events, labels, a room, a
calendar and overlays. The offline start is a second computer paired with the host; the host is closed for the walk's
middle third and started again on the same port and data, as milestone1.spec.ts does (Chromium's offline does not
reach the hosts' own requests). A step that takes over 90 s (`GP_WALK_STEP_MS`), or a walk over 20 min (`GP_WALK_MS`),
ends the walk with a `hang` finding instead of stalling the run, and an app that does not close is killed; an app that
quits before it is ready fails `launch()` (e2e/apps.ts) instead of waiting. About 0.2 s a step; 250 walks took about
an hour with five workers.

Found, in 250 walks and 38 117 steps over 43 pages: on a second computer without its host, changing the language in
Mina inställningar reloads the page (`i18n.ts`), which the host serves, so the window is left on Chromium's error page
behind the app's Servern svarar inte dialog until Försök igen, with the host back. 3 of the 50 offline walks; shrunk
to 5 steps. Not changed: it is behaviour, for Lars to decide (the same holds for every `location.reload()`). Nothing
else: no console error, no blank or error page, no i18n key, nothing off screen at 390 px, no broken foreign key. The
walk's own false alarms, found on the way and fixed in it: a walk that switched to English and signed out (the texts
it skips are now in both languages), a page blank for a moment while it reloads (blank only if it stays so for 3 s),
network errors while the host is starting again, and a first run whose offline start was not offline at all.

Left out: the second computer's own database (the foreign keys checked are the host's server's); dragging, file
uploads (the file chooser is cancelled), output windows and live presenting; what the left-out steps do; the
console's "Failed to load resource" lines, as each failed request is also its own error elsewhere; on the offline
start, reloads and back (a load the second computer cannot make without the host, by design). The checks were proven
once on planted faults (a console error, a rejection, an i18n key, a button off screen, an error page, a blank page),
in a spec not kept.

## 4. Chaos on a Sunday (Playwright): built

The app as a church runs it, with things breaking mid-service: the outputs keep showing what they show, and the
edits made meanwhile arrive once things are back.

- During live: the desktop host stopped and started again; the network to the server dropped for 30 s on the
  operator's device and on a screen; a screen's page reloaded; the operator's window closed and opened.
- One spec, built on the Sunday in apps/desktop/e2e/journeys.spec.ts and the offline helpers of offline.spec.ts.

Done when the spec passes 10 runs in 10 on a loaded machine. Cost: a day or two; the timing is the hard part.

Built on 2026-12-14: apps/desktop/e2e/chaos.spec.ts, a spec of its own as it takes about 2 minutes (two drops of
30 s, and the reconnects after them, up to 30 s apart by LIVE-R51). The church computer is the host; the operator
presents from a paired laptop with its projector window, and the TV in the hall is a saved screen in a browser. The
laptop and the TV each reach the host through a TCP proxy of their own (apps/desktop/e2e/network.ts) that the test
cuts: every open connection breaks and new ones are refused, as when a device's Wi-Fi goes, until it is restored. In
order:

1. The host stops: the TV keeps its slide, the laptop goes on alone and takes an item out. The host starts again on
   its port and data: the TV shows the laptop's slide, and the host has the edit.
2. The laptop's network drops for 30 s: it goes on alone while an item is added at the host. Back, the TV shows the
   laptop's slide and the laptop has the host's item.
3. The TV's network drops for 30 s: it keeps its slide meanwhile. Away longer than `SCREEN_GRACE_MS` (15 s), it is
   switched off as a closed page; back within `SCREEN_REJOIN_MS` (5 minutes), it is bound to its session again
   (LIVE-R24): it shows the laptop's slide, and the laptop has it switched on.
4. The TV's page reloads: it shows the slide again.
5. The laptop's window closes, which quits the app, and the app starts again. Its session is frozen (LIVE-R50) and
   the TV keeps its slide; the app asks "Fortsätta presentationen?", and Fortsätt opens the presentation with the TV
   still its own, so nothing asks "Ta över" (LIVE-R23).

Passed 10 runs in 10 together with journeys and offline (`--repeat-each 10`, 50 tests on the default 5 workers of
a 10-core Mac, 7.3 minutes), while other worktrees' e2e runs loaded the machine too (load average 26 to 54). Of 30
earlier runs under the same load, one failed: the TV was back, yet for 30 s the laptop did not hear that it was
online and would not switch it on. Not seen again, the cause not found; since the screen now comes back by itself
(below), the step no longer switches it on by hand, and waits up to 45 s for it to show as on.

The first runs found two places where the app did not do the plan's wish: after a drop longer than 15 s a screen did
not come back to the slide by itself (step 3), and an operator's app that restarted did not resume its session (step
5). Lars chose on 2026-12-14 to change both (spec 04 LIVE-R24, LIVE-R50, LIVE-R23); the spec checks the new
behaviour. The 10-in-10 count above is from before that change; after it, the spec passed with screens, live-order,
remote and journeys once and with journeys three times more, and 10 runs in 10 with journeys and offline again (50
tests, 5.7 minutes) on a machine less loaded than before (load average about 6). Left out: a network that drops packets without breaking connections (a socket then
waits for the ping timeouts, `STREAM_SILENT_MS` on a screen), a public output (`/watch`) and the phones, video and
audio on the outputs, a drop of the host's own network, and the host and the operator on the same computer.

## 5. Dependencies in CI: built

Built on 2026-12-14. The job `audit` in .github/workflows/app-checks.yml runs `pnpm audit --audit-level high` and,
in crates/gp-pptx, `cargo-audit audit` (cargo-audit itself, as `cargo audit` there would first fetch the crate's
pinned toolchain), on the workflow's pull requests and pushes and on Mondays at 05:00 UTC, for advisories
published while nothing changed. A job of its own, so it does not hide the checks' result. .github/dependabot.yml asks
for newer versions of npm, cargo (crates/gp-pptx) and the workflows' actions on Mondays: since 2026-12-30 the minor
and patch versions as one pull request for each of the three, and each major version as its own (Lars; the first
one, 63, mixed them across the three and could not be merged). While a major version of a package waits, its minor
and patch versions wait too, a fix among them: Dependabot looks only at the newest version, and leaves the package
out of the small ones when that is a major. So take a major soon, or raise the package by hand meanwhile (on
2026-12-30: hono, miniflare, fast-check and Capacitor's). Capacitor's majors come together. DeckCraft's crates
are left out, as they are pinned to a commit by hand, and so are @types/node's majors, which follow the Node the app
runs on.

A known vulnerable version fails, seen locally on its own: a project with only lodash 4.17.20 fails `pnpm audit`
(GHSA-35jh-r3h4-6jhm) and passes with 4.18.1; a crate with only serde_json 1.0.154 fails cargo-audit
(RUSTSEC-2026-0650) and passes with 1.0.157.

On 2026-12-14 both failed on the repository's own dependencies; upgraded the same day (Lars), both pass:

- npm: cross-spawn 7.0.6 (critical), tar 7.5.22, undici 7.28/7.29.1, ws 8.21/8.22 and sharp 0.34.5/0.35.2/0.35.5.
  The newest electron-builder still takes tar ^7, @capacitor/cli 8 and miniflare 4 the old ones, so `overrides` in
  pnpm-workspace.yaml set tar 8.1.8, cross-spawn 7.1.2, undici 7.30.5, ws 8.23.2 and sharp 0.35.6, each line to go
  once what brings it takes the patched version itself; apps/server's ws and apps/legacy's sharp moved too. No
  major step of electron-builder, wrangler, miniflare, Capacitor or Electron. tar 8 is a major step under
  electron-builder, node-gyp and @capacitor/cli, which only call `extract({ file, cwd, strip })`, unchanged in 8.
  The line for undici went on 2026-12-30: miniflare 5 takes undici 8, and @electron/get's ^7 finds the patched 7
  itself. miniflare 5 still pins ws 8.23.1 and sharp 0.35.5, so theirs stay.
- cargo: serde_json 1.0.154 to 1.0.157 (`cargo update`). zip 3.0.0, six advisories, comes only through DeckCraft's
  pinned commit; crates/gp-pptx/.cargo/audit.toml ignores them, each with its reason on its line: DeckCraft reads a
  deck in memory through the central directory, never extracts to disk, and has no AES. A newer DeckCraft commit
  with zip 9 removes them (Lars decides that).

Left out: moderate and low npm advisories (11 moderate, 1 low on 2026-12-14); cargo-audit's warnings (chrono
unmaintained, yanked serde and pin-project-lite), which do not fail it; Dependabot's security
updates, a switch in the repository's settings; and a run of Dependabot's config as it is since 2026-12-30, only
checked locally against GitHub's docs and SchemaStore's schema for it (Insights → Dependency graph → Dependabot
shows an error once it is on main, if a key is wrong).

## 6. Accessibility (axe): built, the fixes left

Built on 2026-12-14: `checkAccessibility(page, name)` in apps/desktop/e2e/flows.ts runs `@axe-core/playwright` on the
page as it stands, light and dark (the class theme.ts sets, then its transitions run out), at 1440 and 390 px, and puts
the size and the theme back; legacy mode, as the other mode opens a blank page beside, which Electron cannot.
apps/desktop/e2e/axe-known.ts judges: a serious or critical finding fails unless its list `KNOWN` has the page's rule,
with the most elements any one run found; more fails, and a rule no longer found fails until it is taken off, so the list
only shrinks. The rest (moderate, minor) are the test's annotations, and every finding with its element's html is
attached to the test. Called at the end of a test that has the page open: the start page (start-page.spec.ts, Lista),
an event and its presentation (calendar.spec.ts, Ny händelse), live (live-order.spec.ts), a song (milestone2.spec.ts,
Sparad), Inställningar with Mina inställningar open (settings.spec.ts) and Följ med, waiting and with a song
(watch-text.spec.ts, 2026-12-31: the credits' colour is the one finding). About 3 s a page.

The first run, serious only, nothing critical (most elements in one run; light, unless dark is said):

- Contrast, on every page. Grey captions and notes (`text-stone-500` on the grey page, 4.1–4.4 of 4.5); `text-stone-400`
  (Utkast, Hela dagen: 2.3–2.6; 3.1–3.7 dark); the logo's Gospel and Presenter (2.5, 2.0) and Beta (white on orange,
  2.9, dark too); the sky text buttons (`text-sky-600`, 4.0 on white, 3.1–3.6 on their sky pill); Ta bort's red row
  (3.8); Starta presentation (white on green, 2.5) and Avsluta presentation (white on red, 3.8); a selected row's white
  on `sky-500` (2.7: the running order, Inställningar's account row, its Mina inställningar 2.2).
  Start page 7, event 11, presentation 4, live 6, song 7, Inställningar 10.
- A visible text not in the accessible name (label-content-name-mismatch): a slide tile in live (named Sång B 1, shows
  the slide's text, a picture of the slide rather than what the button is called; some 120 places in the e2e tests find
  a slide by that name). Inställningar's account row and the start page's Presentation button are done (issue 82): they
  are named as they read, "Anna Mina inställningar" and "Presentation Söndag".
- Moderate, listed: no `<main>` landmark, content outside landmarks, no `<h1>` on an event, a heading level skipped in live.

Left: the fixes, each a change to the look or the names, for Lars to decide; the libraries, the editor of a slide, the
themes, sign-in and `/watch`, not yet checked. At 390 px axe found nothing in a presentation or live; why (the drawer
over the page, or nothing to find) is not looked into.

## 7. A long Sunday (soak): built

A run of some hours: the desktop host presents slides, songs, pictures and video, live changes every few seconds, two
screens and a remote connected. Every ten minutes it notes the heap of each window, the number of DOM nodes, the
host's memory and the open sockets. A line that keeps rising is a leak.

Not in `pnpm e2e`: a spec that runs only with an environment variable, and writes its numbers to a file. Done when one
three-hour run is in docs/performance.md. Cost: a day, then the leaks it finds.

Built on 2026-12-14: apps/desktop/e2e/soak.spec.ts, skipped unless `GP_SOAK=<file>` (a TSV, one row a sample);
`GP_SOAK_MINUTES` is its length (180) and `GP_SOAK_EVERY` the minutes between samples (10), so a run of 2 and 0.5
proves it in three minutes. The running order is a song of three parts, a picture, a video, a slideshow and a song
of two; a step every 3 s, the host's window on the keys and tiles and Bo's computer, which has taken control, on a
tile and Släck once a round. The output window and a saved screen (Playwright's Chromium) show it. Each window's
numbers are Chrome's own after a garbage collection (CDP `Performance.getMetrics`); the host's are its main process,
where the server runs (`process.memoryUsage()` after a collection, every process of the app, and `lsof` for its
TCP connections and open files). Run it by its path, `playwright test e2e/soak.spec.ts`: a worktree whose folder
has "soak" in its name matches every spec by the bare word. The three-hour run is in
[docs/performance.md](performance.md#a-long-sunday-2026-12-14). Not covered: a /watch phone, audio, a sync of edits
during the run, a paired temporary screen.

## 8. A Sunday's load on the Worker: built on `wrangler dev`, the trial account left

The README says whether a church's Sunday stays inside Cloudflare's free plan, 10 ms of CPU a request among its limits,
is not measured. k6 (a load-testing tool) against `wrangler dev`, then against a trial account: one church's Sunday
(10 devices syncing, 3 screens, 50 on `/watch`), then 20 churches at once, noting CPU per request and the slowest
pull. Then past that, to see what fails first and how.

Built on 2026-12-14: scripts/load/sunday.js (k6) and scripts/load/run-local.mjs, which starts `wrangler dev` on new
data and notes the CPU the local runtime spent. A church: 10 devices with a poke socket each, pulling on each poke and
once a minute, three of them changing a song part every 15–45 s; the operator's live socket sending a new slide every
3–9 s to three screens and a public output; the three screens and 50 phones holding their output's stream. `CHURCHES`
sets how many at once, `MODE=ramp` adds them one by one over `RAMP`. How to run it, and the numbers: docs/cloudflare.md,
"Load". In short: one church and 20 at once ran without a failure, the slowest pull 57 and 132 ms; to 100 churches
nothing failed either (slowest pull 1.5 s); past about 115 the Mac ran out of local ports, which is the machine's limit,
not the Worker's. Found: the Worker throws on a socket closed without a close frame (code 1006, `webSocketClose` in
apps/server/src/worker.ts), logged as an uncaught exception; not fixed.

Since 2027-01-01 `WATCHERS` sets how many phones a church has, `LANGUAGES` how many languages each slide is also sent in
(issue 68), and how late a slide reaches a phone is measured, as k6 reads the sockets that took the streams' place.

Left out: pictures, video and media uploads, sign-in (the sessions come from the debug route), and the run on a trial account,
which is Lars's to set up (docs/cloudflare.md, "Load", says what it needs).

## 9. Mutation testing (Stryker), now and then: built

Stryker on packages/core/src/mutators/ shows where the tests pass whatever the code does. Too slow for each commit:
run by hand a few times a year, and write a test for each surviving change that matters.

Built (2026-12-14): `pnpm test:mutation` runs Stryker 10 with its vitest runner on the 30 files of
packages/core/src/mutators/ (packages/core/stryker.config.mjs), never in `pnpm test` or CI. Each mutant runs only the
core's tests that reached its line (`coverageAnalysis: 'perTest'`); the report is
packages/core/reports/mutation/index.html, not in git. The config works around two things, each said on its line:
Stryker's rewrite of tsconfig.json needs the `typescript` package's JavaScript API, which TypeScript 7 no longer has,
and pnpm keeps the vitest runner out of Stryker's sight, so it is named by its path.

Only the core's own tests count: the server's (apps/server/test) run the mutators too, through sync, and cover some
of what survives here (the refusals of importBible, deleteBible, the themes and the CCLI report to a member, for
one). A low score in a file is a place to look, not proof that nothing tests it.

The first run, 2026-12-14, 22 minutes on 9 processes: 2764 mutants, 1172 killed, 12 timed out, 893 survived, 293
reached by no core test. Score 50.0 % of all, 57.0 % of those a test reached. Highest: registry.ts, rentals.ts and
presentation-versions.ts (90 % or more); lowest: media.ts, trash.ts, bibles-and-themes.ts, song-materials.ts
(under 21 %). Most survivors are an error's message emptied (StringLiteral) or an optional field always or never
set; neither changes what a church sees. The ones that matter, by Stryker's mutator:

- StringLiteral, a `requirePermission` emptied, which refuses everyone: no core test had an Admin change an output
  (newDisplayCode, deleteDisplay), a room (renameRoom), a calendar (updateCalendar) or a template (updateTemplate,
  restoreTemplate, purgeTemplate). **Tested now** in packages/core/test/node/admin-only.test.ts, with the other side:
  each of these, and the ones that make an output, a room or a template, refused to a member. (Stryker does not
  remove a call by itself, so a `requirePermission` deleted would not show as a mutant; those tests guard it.)
- ConditionalExpression: `changePresentation`'s check that only an Admin edits a template's running order
  (presentations.ts:165), and `emptyTrash` purging event templates only for an Admin (trash.ts:50), either way.
  **Tested now** (admin-only.test.ts; calendar.test.ts, "the trash").
- EqualityOperator: `deleteCalendar` moved the events to a calendar that does not exist (calendars.ts:85).
  **Tested now** (calendars.test.ts).
- A run of only the files these tests touch, after them: calendars.ts 56 → 67 %, displays.ts 21 → 57 %, rooms.ts 68 →
  82 %, templates.ts 64 → 77 %, trash.ts 18 → 28 %; every mutant named in the three items above killed.
- EqualityOperator, `>=` made `>` at every limit (songs, parts, items, events, calendars, rooms, outputs, labels,
  overlays, materials, custom slides, calendar subscriptions): no core test fills one to the brim. Left for Lars:
  an off-by-one lets one more in, so one test per kind of limit, or one shared one, if it is worth it.
- EqualityOperator on a cutoff, `<` made `<=`: event-versions.ts:54 and presentation-versions.ts:40 (whether an
  event on the cutoff day keeps versions) and events.ts:258 (the trash's purge at the cutoff itself). Left.
- ConditionalExpression and LogicalOperator: events.ts:213–214 (a date on a template, a weekday on an event,
  refused), event-history.ts:23 and presentation-history.ts:36 (no history of a template or of one in the trash),
  history.ts:51/69/76 (no song history without a clock). Left.
- No coverage: most of media.ts (pictures in an item, audio, video), moving and removing an arrangement's parts
  (arrangements.ts), renaming and merging labels (labels.ts). Left; check the server's and e2e tests first, as they
  may run these.

Left: the survivors above marked Left; a second run once those have tests, to see the score move; and, if the
server's tests should count, a Stryker config in apps/server that mutates the core's files (slower: its tests take
far longer than the core's).

## Not planned

Canary releases and A/B tests: too few churches to split. JMeter and Gatling: k6 does what step 8 needs. DAST and a
pentest: the review of 2026-12-05 traced the entry points by hand, which found more than a scanner would; a new review
before a larger release does the same.
