# Robustness and performance testing: the plan

What to add beyond the unit, server and e2e tests, most value for the effort first (Lars, 2026-12-13). Nothing here is
built yet; each step says what it is, where it goes, when it is done, and roughly what it costs. A step built moves its
description to the doc of what it tests, and leaves a line here.

What there is already: a seeded run of random edits on three clients (`random interleavings on three clients converge`
in apps/server/test/sync.test.ts, 40 rounds, five mutators, one seed per adapter); a lost push response
(`loseNextPushResponse` in apps/server/test/sync-fixture.ts); going offline in the browser (apps/desktop/e2e/offline.spec.ts);
timings of the most used flows (docs/performance.md); and the security review of 2026-12-05 (docs/security-review.md).

## 1. Sync as properties, with faults (fast-check)

The thing hardest to see on a Sunday, and the cheapest to test: any order of edits on any devices, with the network
failing in between, ends with every device and the server holding the same rows.

- Turn the seeded run into a fast-check property: a generated list of steps (device, mutator and arguments, online or
  not, sync or not), many runs per adapter, and a failing list shrunk to the few steps that matter.
- More mutators than five: items, song parts, events and their tasks, labels, trash and purge, custom slides.
- More faults in the fixture's network, beside `loseNextPushResponse`: a lost pull response, a push sent twice, a pull
  page cut off, a poke that never comes, the server restarted between two calls (the Node adapters).
- Properties beyond convergence: no pending mutation is lost unless the server refused it, and a refused one leaves
  none of its rows; the change log only grows; undo after sync gives the rows before.

Done when the property runs in `pnpm test` on every adapter in under 30 s, with a seed printed on failure that runs the
same case again. Cost: a day or two; the fixture does most of it already.

## 2. Fuzzing what comes from outside (fast-check)

Everything that reads bytes or JSON someone else wrote must give a clear error, never crash, hang or take unbounded
memory: packages/core/src/ics-read.ts (calendar subscriptions, fetched from any address), packages/core/src/inflate.ts,
packages/core/src/legacy.ts and the export zip's import, packages/core/src/live-protocol.ts (messages from screens and
remotes), packages/core/src/mutator-args.ts (a mutation's arguments, from any client or MCP).

- Two kinds of input per reader: arbitrary bytes, and a valid file with a few bytes changed (the second finds more).
- Each run has a time limit, so a loop that never ends fails the test.

Done when each reader has a property in packages/core's tests, a few seconds each. Cost: a day. `crates/gp-pptx` reads
.pptx files people bring; cargo-fuzz there is a later step of its own.

## 3. Chaos on a Sunday (Playwright)

The app as a church runs it, with things breaking mid-service: the outputs keep showing what they show, and the
edits made meanwhile arrive once things are back.

- During live: the desktop host stopped and started again; the network to the server dropped for 30 s on the
  operator's device and on a screen; a screen's page reloaded; the operator's window closed and opened.
- One spec, built on the Sunday in apps/desktop/e2e/journeys.spec.ts and the offline helpers of offline.spec.ts.

Done when the spec passes 10 runs in 10 on a loaded machine. Cost: a day or two; the timing is the hard part.

## 4. Dependencies in CI

`pnpm audit --audit-level high` in .github/workflows/app-checks.yml, `cargo audit` for crates/gp-pptx, and Dependabot
for npm, cargo and the workflows' actions, grouped weekly so it is one pull request, not twenty.

Done when a known vulnerable version fails the check. Cost: an hour.

## 5. Accessibility (axe)

`@axe-core/playwright` in a helper in apps/desktop/e2e/flows.ts, called on each main page in the specs that already open
them: light and dark, a computer's width and a phone's (390 px). Serious and critical findings fail; the rest are
listed. The first run will find many; fix them page by page, with a list of known ones that only shrinks.

Done when the start page, an event, live, a song and Inställningar pass. Cost: a day, then the fixes.

## 6. A long Sunday (soak)

A run of some hours: the desktop host presents slides, songs, pictures and video, live changes every few seconds, two
screens and a remote connected. Every ten minutes it notes the heap of each window, the number of DOM nodes, the
host's memory and the open sockets. A line that keeps rising is a leak.

Not in `pnpm e2e`: a spec that runs only with an environment variable, and writes its numbers to a file. Done when one
three-hour run is in docs/performance.md. Cost: a day, then the leaks it finds.

## 7. A Sunday's load on the Worker

The README says whether a church's Sunday stays inside Cloudflare's free plan, 10 ms of CPU a request among its limits,
is not measured. k6 (a load-testing tool) against `wrangler dev`, then against a trial account: one church's Sunday
(10 devices syncing, 3 screens, 50 on `/watch`), then 20 churches at once, noting CPU per request and the slowest
pull. Then past that, to see what fails first and how.

Done when the numbers are in docs/cloudflare.md. Cost: a day or two.

## 8. Mutation testing (Stryker), now and then

Stryker on packages/core/src/mutators/ shows where the tests pass whatever the code does. Too slow for each commit:
run by hand a few times a year, and write a test for each surviving change that matters.

Cost: half a day to set up, a run takes an hour or more.

## Not planned

Canary releases and A/B tests: too few churches to split. JMeter and Gatling: k6 does what step 7 needs. DAST and a
pentest: the review of 2026-12-05 traced the entry points by hand, which found more than a scanner would; a new review
before a larger release does the same.
