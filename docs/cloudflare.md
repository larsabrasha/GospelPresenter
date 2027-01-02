# On Cloudflare

**Cloudflare serves the web app, the Worker only the API** (Lars, 2026-11-02: the app cheap, the data guarded).
`[assets]` in `wrangler.toml` points at `apps/web/dist`, so `pnpm build` comes before `wrangler deploy`, and
`run_worker_first = ["/api/*", "/cal/*", "/.well-known/*"]` starts the Worker for the API alone (with a church's
public calendar, `/cal/`, and MCP's OAuth metadata). Every other request is Cloudflare's own asset
serving, which costs no Worker request: a path with no file gets `index.html` (`not_found_handling =
"single-page-application"`), and `apps/web/public/_headers` gives every file the Node server's headers
(`apps/server/src/static.ts`: the CSP, `no-cache` on everything outside `/assets/`), with the hashed files under
`/assets/` kept for a year. `apps/server/test/static-headers.test.ts` checks the two agree. `html_handling = "none"`,
because the default redirects `/index.html` to `/`: the service worker keeps `/index.html` under that name, and a
kept redirect would break a navigation offline. The data is not among the files: D1 (users, sessions), each
organisation's Durable Object (songs, presentations, the sync log) and R2 (media) are reached only through the Worker,
which asks for a session; the bucket has no public address. The Worker still has its own fallback for the files, for a
config that sends it everything; `apps/server/test/static.test.ts` checks it on Node and in local workerd.

**The first test environment, gp-test (2026-11-02 to 2026-11-24).** A Worker on `workers.dev`, by passkey only,
deployed by a workflow on each push to main. Removed with its config, its workflow, its D1 and its R2 (Lars,
2026-11-24): apptest took its place, and staging rehearses the cutover.

**apptest.gospelpresenter.com (2026-11-08).** The test environment at the church's own domain, before the
current app's `app.gospelpresenter.com` moves (Lars, 2026-11-08): Worker `gp-apptest`, D1 `gp-apptest-global`
(WEUR) and R2 `gp-apptest-media`, named in `apps/server/wrangler.apptest.toml`. Its D1 and its objects migrate on
their first request after a deploy, as the trial's did. The address is a Workers custom domain (`routes`, `custom_domain = true`);
until 2026-11-08 it was the current app's test instance, through a Cloudflare Tunnel to a machine at Lars's home.
Passkeys and Google (since 2026-11-24); the setup token, `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are the
Worker's secrets, and `GOOGLE_REDIRECT_BASE_URL` its var. The Google client is 1.x's (Google Cloud project
514257590171), with a second secret for 2.0 so 1.x keeps its own; its redirect URIs keep 1.x's `/signin-google` and add
`https://apptest.gospelpresenter.com/api/auth/google/callback` and production's. `pnpm deploy:apptest` deploys it;
no workflow does. Its var `NEW_FEATURES`, which no other environment has, turns on the new features not approved yet
(docs/new-features.md).

**staging.gospelpresenter.com (2026-11-24).** A rehearsal of the cutover (Lars, 2026-11-24: an environment that looks
as production does, with 1.x's real data copied there): Worker `gp-staging`, D1 `gp-staging-global` (WEUR) and R2
`gp-staging-media`, named in `apps/server/wrangler.staging.toml`, which is production's config with its own name,
address and storage. Not apptest, because an import adds to the organisation it goes into, and apptest's holds test
data. Passkeys and Google, as production; no mail, so the invitations an import makes reach no one. Its secrets are
`SETUP_TOKEN`, `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` (apptest's client, whose redirect URIs need
`https://staging.gospelpresenter.com/api/auth/google/callback`). `pnpm deploy:staging` deploys it; no workflow does.
It holds the churches' real names and addresses, so it is deleted once the cutover is done (`wrangler delete`, and
the D1 and the bucket).

**app.gospelpresenter.com (prepared 2026-11-11, not deployed).** Production: Worker `gp-app`, D1 `gp-app-global`
(WEUR) and R2 `gp-app-media` (both made 2026-11-11, empty), named in `apps/server/wrangler.app.toml`, set up as apptest is. `pnpm deploy:app` deploys
it; no workflow does. Today the address is the C# app's (1.x), through a Cloudflare Tunnel, and a Workers custom domain
is not made where a DNS record is already there: the deploy fails until that record is removed, so no deploy takes the
address by mistake. Before the first deploy, from `apps/server`, the secrets `SETUP_TOKEN`, `GOOGLE_CLIENT_ID` and
`GOOGLE_CLIENT_SECRET` (`wrangler secret put … --config wrangler.app.toml`, which makes the Worker without an address),
so the setup page is never open without its token. The Google client is apptest's, whose redirect URIs already have
`https://app.gospelpresenter.com/api/auth/google/callback` (2026-11-24), and `GOOGLE_REDIRECT_BASE_URL` is a var.
Mail, if production has it: the secret `RESEND_API_KEY`, and `MAIL_FROM` and `APP_URL` (docs/sign-in-and-pairing.md).
The cutover, rehearsed on staging first: the
churches export from 1.x (docs/import-from-1x.md), 1.x takes no more changes, the tunnel's DNS record for `app` goes,
`pnpm deploy:app` makes the custom domain, and each church imports its zip. Passkeys made on apptest do not work here: their RP ID is apptest's.

**demo.gospelpresenter.com (first deployed 2026-12-19, faae8698).** The demo (docs/demo.md): Worker `gp-demo`, files
only, no Worker code, D1 or R2 (`apps/server/wrangler.demo.toml`), so its requests are free. `pnpm deploy:demo` builds
the demo (`pnpm --filter @gp/web build:demo`) and deploys it; no workflow does. The first deploy made the custom
domain, as apptest's did.

**A trial on a real account (2026-10-28).** With Lars's go-ahead the Worker ran on
`https://gp-trial-gospel.lars-arvidsson.workers.dev`, with D1 `gp-trial-global` (region WEUR) and R2
`gp-trial-media`. It is kept for Lars to try, and deleted afterwards. The repo's `wrangler.toml` was not used:
the trial's own config named the real IDs and put every debug route behind a token. That config (as a
template), the token gate, the trial's tests and the setup and teardown scripts are in `scripts/cf-trial/` (its
README says how to run them). Measured from a Mac in Sweden
(Cloudflare's ARN), with the server suites' remote adapter (`SYNC_ADAPTERS=remote SYNC_REMOTE_URL=<url>`) and a few
trial-only tests:

- **Migrating an existing Durable Object and D1.** The Worker of commit `a383615` (organisation schema 2,
  global schema 2 with `users.password_hash`) was deployed, wrote a song, a part, a label, a presentation and
  an item, and a password hash was set in D1. Then the current Worker was deployed over it. Its first request
  (431 ms) brought D1 from 2 to 6 in one batch, `ALTER TABLE users DROP COLUMN password_hash` included: the
  column is gone, and the users, sessions and memberships stayed. The organisation's object went from schema 2
  to 10 on its first request: every row kept, the new columns null. A current client pulled the old rows, and its
  edits to an old table (`songs`) and a new one (`displays`) were logged by the triggers.
- **Ed25519 passkeys.** Setup with an Ed25519 passkey, then sign-in, both verified by WebCrypto in the Worker;
  invites accepted with ES256 (packed attestation), Ed25519 and RS256 passkeys; a spoiled signature, a counter
  that goes back, a wrong origin and a wrong RP ID refused. A ceremony's finish takes 270–320 ms.
- **R2 as the media storage.** `media.test.ts` passes on R2 (with `MEDIA_GRACE_MS=0` for that run, so the blobs
  of a purge go at once), except its two checks of `mediaKeys()`, which the remote harness cannot read; the
  bucket held the keys. A 10 MiB picture and a 20 MiB sound went up in 1.5–1.6 s and came back byte for byte in
  1.1 s; one byte more is a 413.
- **Live sockets in a hibernating Durable Object.** Two live sockets (an owner and a phone) and a poke socket,
  then 20 s and 70 s with nothing sent: the object was constructed again (it had hibernated), no socket closed,
  a command from the phone reached the owner in 41–46 ms (8–11 ms before the pause), the session was still
  there, and a push poked the poke socket in about 590 ms. An output's page held an SSE stream, with which an
  object does not hibernate; since 2026-12-14 it holds a hibernatable socket instead (LIVE-R35, below). Since 2026-12-05 its alarm wakes it about once a minute
  while it has a live socket, to check the sockets' sessions ([live.md](live.md), "Who keeps a socket"); run in
  local workerd, not yet on Cloudflare.
- **The suites.** `sync.test.ts` 32 passed (twice), and `live`, `screens`, `bibles` and `watch` passed. `watch`
  needs a clean D1 between runs: its output codes are fixed and unique across organisations, and its lockout
  test locks the address that runs it for 15 minutes.

| Measure (hosted, 2026-10-28) | |
|---|---|
| Sync push of 1 mutation, p50 / p90 (20 in a row) | 77–82 / 86–90 ms |
| Sync pull, p50 / p90 | 52–53 / 61–66 ms |
| A client's sync (push, pull, rebase), p50 / p90 | 127–131 / 137–152 ms |
| First request to a new organisation's object (created, schema made) | 487–575 ms |
| First request after a deploy (new isolate) | 431 ms with D1 migrated 2 → 6; 228 ms without |
| `/api/auth/state` after that (D1 only) | 66–230 ms |
| Poke latency, push → row in the other client | 598–788 ms |
| Push of 1,200 mutations in one request | 849–1,014 ms |
| First pull of 1,200 rows (3 pages) | 229–232 ms |
| Full-size Bible: upload; first pull + download and store | 1,343 ms; 54 + 383 ms |

The sync spike measured 588–677 ms, 824–955 ms and 194–248 ms for the last three on 2026-10-26. Wrangler
reported a startup time of 20–43 ms for the bundle.

**What a church costs (2026-12-14, an estimate).** Workers Paid, $5 a month, includes 10 million Worker requests, 30
million CPU ms, 1 million Durable Object requests (20 incoming socket messages count as one) and 400,000 GB-s of
an object awake, billed at 128 MB an object (Cloudflare's pricing pages, read 2026-12-14). Requests and CPU are
small for a church (the load runs below: about 10,000 requests a busy Sunday). What counts is how long an object is
awake: an open SSE stream kept it so, and a TV left on all week was about 330,000 GB-s a month, nearly the whole
allowance for one church. So outputs' pages hold hibernatable sockets (LIVE-R35, docs/live.md), and the check that
lets an idle screen go (LIVE-R43) is on the object's alarm rather than a timer; awake then is the service, and the
alarm's look at the sockets while any is open: each minute at an operator's, each 5 minutes at an output's
(not-done-yet.md). None of it measured on Cloudflare.

**Load (2026-12-14, `wrangler dev` only).** scripts/load/sunday.js is a church's Sunday for k6: 10 devices syncing
(a poke socket each, three editing songs), the operator's live socket changing the slide every few seconds, 3 screens
and 50 phones on `/watch` holding their output's stream (docs/robustness-testing.md, "A Sunday's load on the Worker").
`node scripts/load/run-local.mjs` (after `pnpm build`) starts `wrangler dev` on new data with the debug routes, runs it,
and prints workerd's CPU over the run; `-e CHURCHES=20` runs 20 churches, `-e MODE=ramp -e RAMP=10m -e CHURCHES=100` adds
them one by one to see what fails first. Local CPU is this Mac's, all of workerd (every church's object, D1, the sockets)
shared over the requests and socket messages: Cloudflare's per request is not that, so the 10 ms of the free plan is
not answered here.

Measured on a Mac with 10 cores and 64 GB (wrangler 4.152, workerd 1.20261019, k6 2.4), with other test sessions
running on it (load averages 8–90), so the times are rough. Each run 3 minutes after setup, devices starting within 10 s:

| `wrangler dev`, 2026-12-14 | 1 church | 20 churches |
|---|---|---|
| Requests after setup (HTTP), socket messages sent to the server | 226, 49 | 5,203, 967 |
| Failed requests, closed sockets, refused mutations | 0 | 0 |
| A device's first pull (every row), median / max | 9 / 12 ms | 12 / 58 ms |
| Pull after a poke, median / p99 / slowest | 36 / 57 / 57 ms | 26 / 87 / 132 ms |
| Push of one edit, median / p99 / slowest | 15 / 139 / 157 ms | 13 / 174 / 217 ms |
| Poke to rows on another device | 35 ms median | 27 ms median |
| workerd's CPU over the 3 minutes | 1.7 s (1% of a core) | 31.9 s (18% of a core) |
| That CPU over requests and messages | 6.3 ms | 5.2 ms |

All 50 phones and 3 screens of each church reached its object (the operator's socket counted 50 viewers on the public
output). A church makes about 90 requests a minute in this model, almost all pulls: each edit pokes the ten devices,
which pull (20 churches: 3,820 pulls, 323 pushes, 1,060 streams opened, 220 sockets). The model's three editors changing
a song every 30 s is more than a service has; a 2-hour Sunday at that rate is about 10,000 requests a church. The CPU
per request is workerd's whole CPU, idle and the streams' pings included, so it says the work is small, not that a
request stays under Cloudflare's 10 ms.

Past that, `-e MODE=ramp -e RAMP=10m`, one church more every 6 s:

- To 100 churches (6,400 connections): nothing failed. Pull p99 rose from 70–120 ms up to 60 churches to 240 ms at
  100, the slowest 1.5 s; workerd held about 40 MB a church (4.1 GB at 100) and used 43% of a core on average.
- To 200 churches: what failed first was this Mac. From 110–120 churches (about 7,500 connections) new connections got
  "can't assign requested address": the 16,384 local ports were used up (k6's side and wrangler's proxy's each). Past
  that 72,561 requests failed, pulls waited up to 63 s, and workerd answered `overloaded` three times. So the local
  limit is the machine's, not the Worker's; Cloudflare spreads the churches' objects over machines.
- An earlier ramp to 100, while the machine was loaded to 40–90, had 496 failures from 61 churches on: pulls that took
  over 60 s and requests wrangler's proxy lost ("Network connection lost"), not answers from the Worker.
- In every run with sockets closed by the client, the Worker logged `Uncaught InvalidAccessError: Invalid WebSocket close
  code: 1006` (12 times to 100 churches, 257 to 200): `webSocketClose` in apps/server/src/worker.ts closes with the code
  the client's socket ended with, and 1006 (no close frame) may not be sent. What the socket owned is freed before
  that, so nothing is left behind, but each is an exception in the Worker's logs. Not fixed here.
- Found in the script, not the app: one user's sessions in 20 churches are revoked past `activeSessionsPerUser`, so
  each church has its own users.

**Songs in more languages (2027-01-01, `wrangler dev` only; issue 68).** One church with 200 phones and a slide about every 2 s,
for 1 minute, each run twice (`-e WATCHERS=200 -e LANGUAGES=5 -e DURATION=1m -e SLIDE_EVERY=2000`), other test
sessions beside it (load averages 2–12). Each slide carries a made-up Ukrainian verse of four lines in each language:

| First run / second run | `main` before | Without languages | Five languages |
|---|---|---|---|
| Failed requests, closed sockets, refused mutations | 0 / 0 | 0 / 0 | 0 / 0 |
| A slide to a phone, median | 7 / 14 ms | 7 / 24 ms | 9 / 25 ms |
| A slide to a phone, slowest | 19 / 31 ms | 26 / 33 ms | 37 / 38 ms |
| workerd's CPU over the minute | 2.6 / 2.8 s | 2.8 / 4.1 s | 2.3 / 4.4 s |
| Received by all devices | 1.4 / 1.5 MB | 1.5 / 1.3 MB | 7.6 / 8.8 MB |

The same code differs more between its two runs than five languages add, so the times say only that nothing got slow. The
bytes are the real difference: about 1.2 kB more a slide and phone. All 200 phones were counted. Not tried: 500 phones,
real phones on one Wi-Fi, Cloudflare itself.

What a run on a trial account needs, Lars's to set up: an account (scripts/cf-trial/ as on 2026-10-28) whose Worker has
`SPIKE_DEBUG=1` behind the trial's token gate (sunday.js then needs that token on its debug calls, not written yet); a
paid Workers plan, or the free plan's 100,000 requests a day accepted as a limit of the run (20 churches for 3 minutes
is about 6,000); CPU per request read from the dashboard's Worker metrics or `wrangler tail` (`cpuTime`), not from this
script; k6 on a machine near Cloudflare's ARN, or Grafana Cloud k6, since one Mac's ports stop it near 115 churches;
and the trial deleted afterwards. Never production: the script refuses a gospelpresenter.com address.

**Not proven.** Google sign-in: it needs a real Google client, which only Lars can make. The grace period of
unused blobs on R2 (`media.test.ts` ran with none). Behaviour under load on Cloudflare (`wrangler dev` only: "Load" above), and where the
objects were placed.
The web app in a browser on Cloudflare was tried by hand only: Lars opened the trial, set it up with a passkey
and the setup token, signed in and found it working; no browser test runs against it.

**Deploys and restores (the review, 2026-11-09).** `pnpm deploy:apptest`, `pnpm deploy:staging` and
`pnpm deploy:app` (`scripts/deploy.mjs`) refuse a working tree whose app files have changes, build with `GP_COMMIT` (the page's version is the commit) and
name the Worker version by the commit (`--tag`), so `wrangler rollback` finds the one before; typecheck, lint and the
tests are the deployer's to run first (`app-checks.yml` runs them on each pull request and push to main). A rollback works only for a deploy that changed no schema: the server
refuses a database newer than its code, so after a migration the way back is a fix forward. And a client whose schema
is not the server's stops syncing until it reloads (426), which the quiet swap does only away from live: so no deploy
from Saturday evening to Sunday afternoon, and a commit that bumps a schema says so. Restores: D1 has Time Travel
(`wrangler d1 time-travel restore <db> --timestamp …`, 30 days); a Durable Object's SQLite can be brought back to a
point in time with `ctx.storage.getBookmarkForTime` and `onNextSessionRestoreBookmark`, which no route calls yet; R2 has
no versions, so a purged file is gone, and so is an organisation deleted (`/internal/drop`). The nightly backups
below keep both; Exportera under Organisationen is a church's own copy.

**Backups (2026-11-25).** Each night, every organisation's rows, users and Bible texts, and its files, in a bucket of
their own, bound as `BACKUPS` (`gp-apptest-backups`, `gp-staging-backups`, `gp-app-backups`;
`apps/server/src/backup-r2.ts`). A cron trigger runs each hour (`[triggers]`, minute 17): the Worker lists the
organisations in D1 and asks each one's object, with its name and its users, for `/internal/backup`. The day's (UTC)
first run writes the night, `orgs/{org}/nights/{YYYY-MM-DD}.json`: the export zip's manifest, users and rows in one
file, a few MB. Each file is kept once, `orgs/{org}/files/{hash}`, as long as a kept night names it, so a year of nights
costs about one copy of the files. A copy is a read and a write, and a run may make only so many (50 subrequests on the
free plan), so a run copies at most `BACKUP_BUDGET` files (15) and the next goes on: a first backup of many files takes
some hours. A file a night names that the organisation no longer has is noted in `index.json` and not asked for again.
The nights are thinned as the Docker image's are (`apps/server/src/backup-retention.ts`): every night for two weeks, the
newest of each week for eight weeks, the newest of each month for a year. A run that did something writes a `backup`
event to the logs, a failed one `backup-failed`. To go back to a night: `pnpm backup:zip -- --config
apps/server/wrangler.app.toml --org <id> --night <day>` (`scripts/backup-zip.mjs`) fetches it with wrangler and writes an
export zip, which Importera reads into an empty organisation (or adds to one, as an import does).

**A copy off Cloudflare (2026-12-19).** The backups above live in the same account as what they back up: a lost
account or bucket takes both. So Lars's TrueNAS (25.10) pulls them each day at 06:00 into the dataset
`Data/gp-backups`, with nothing in the Worker changed; the first run, by hand, brought every organisation's nights,
files and Bibles. It was set up over ssh with `midclt` (`cloudsync.credentials.create`, then `cloudsync.create`), as
the steps below do in the web UI. In
Cloudflare, R2 → Manage API tokens → Create API token: permission Object Read only, applied to `gp-app-backups` alone;
keep its Access Key ID and Secret Access Key. In TrueNAS, Credentials → Backup Credentials → Cloud Credentials → Add:
provider Amazon S3, those two keys, endpoint URL `https://<account-id>.r2.cloudflarestorage.com` (the account id is in
`npx wrangler whoami`), region `auto`. Then Data Protection → Cloud Sync Tasks → Add: direction PULL, transfer mode
COPY, that credential, bucket `gp-app-backups`, folder `/`, a dataset of its own as the destination, once a day. COPY,
never SYNC: SYNC deletes on the NAS what is gone from the bucket, so an emptied bucket would empty the copy too (the
old app's mirror had that fault, 5075c667). R2 charges nothing for the traffic out; the reads are Class B operations,
within the free 10 million a month. To restore from the NAS, with no Cloudflare: `pnpm backup:zip
-- --dir <the copied folder> --org <id>` makes the same zip from the folder, its nights the files in it rather than
the index (2026-12-19: byte for byte the zip `--config` made of prod's newest night).

**Thinning the copy (2026-12-19).** COPY keeps every night it ever pulled, about 1.4 MB a day today. So
`apps/server/backup-thin-nas.py` thins it as Time Machine does (Lars, 2026-12-19): within a year what
`backup-retention.ts` keeps, so the next COPY brings nothing back, and after that the newest night of each month for
ever. A night is whole and a file is kept once by its hash, so no night builds on another: a file or a Bible goes once
no kept night names it. A night it cannot read stops it for that organisation, with nothing removed and exit 1.
Python, as the NAS has no Node; `test/backup-thin-nas.test.ts` holds it to `keptBackups`. On the NAS it is
`/mnt/Data/scripts/backup-thin-nas.py`, run by a cron job (`cronjob.create`, as root) each day at 07:00, after the pull;
`--dry-run` says what would go.

**Floods (2026-12-06).** A valid public link fetched again and again would run in the church's object each time, on
the one thread its sync and live share. So the Worker answers an output's `/exists` and a calendar feed with 429
(`retry-after: 60`) once one address (its /64 for IPv6) has fetched the same one more than 30 times in a minute, before
the object is reached: the Workers Rate Limiting binding `PUBLIC_LIMIT`, `[[ratelimits]]` in every wrangler config,
each with a namespace of its own. Its key names the output or the feed, never the secret. A page asks `/exists` only
when its stream failed, and takes a 429 for "still there", so the church's phones behind one address are not held back;
a calendar app fetches a feed every hour or so. Without the binding (Node, a config without it) there is no such limit.
The binding counts per Cloudflare location and roughly, which is enough here. Tested in
`apps/server/test/watch.test.ts` and `calendar-feeds.test.ts` (local workerd).

**Logs (2026-11-04, made again 2026-12-30, issue 67).** The server writes its events as lines of JSON (`console.warn`;
on Node, stderr), each with `event` and, where there is one, `orgId`, the organisation's random id.

| `event` | When | Fields besides |
| --- | --- | --- |
| `server-error` | an error nothing caught on the server (`apps/server/src/server-error.ts`), an MCP call's too | `method`, `path`, for MCP `rpc`; `error`, `code`, `at` |
| `client-error` | an error a client caught nothing for | `message`, `stack`, `where`, `version`, `numbers`, `ageMs`, `paired`, `browser` |
| `sync-stalled`, `sync-resumed` | a device's sync stood still too long, and works again (`packages/core/src/sync-stall.ts`) | as `client-error`; the cause in `message`, `minutes` and `pending` in `numbers` |
| `migration-failed` | a database that would not open (`apps/server/src/migration-log.ts`): an organisation's (`scope` `org`) or the global one | `scope`, `from`, `to`, `error`, `code`, `at` |
| `live-bible-failed` | a Bible slide's verses could not be read in a guest's language, and the slide went on without them (`apps/server/src/live-bible.ts`) | the error's kind, code and place |
| `live-features-failed` | which new features a showing has could not be asked, so they are off until its next slide or guest (`apps/server/src/live-features.ts`) | the error's kind, code and place |
| `live-owner-lost` | the window or kiosk that shows a presentation lost its socket (`apps/server/src/live-owner-log.ts`) | `sessionId`, `kiosk`, `closeCode` |
| `live-owner-back` | it reports again | `sessionId`, `kiosk`, `awayMs`, `by` |
| `socket-failed`, `alarm-failed`, `hourly-failed`, `background-failed` | a socket's event, the organisation's timer, the hourly run or work after an answer failed | `error`, `code`, `at` |
| `new-features-failed` | the choices of new features could not be read, and all of them were off for whoever asked (docs/new-features.md) | `error`, `code`, `at` |
| `passkey-refused`, `google-refused` | a sign-in refused | `reason`, a code |
| `mail-failed` | an e-mail that could not be sent | `error`, `code` (`mail-422`: Resend's status), `at` |
| `bug-report` | someone sent a report (docs/bug-reports.md) | its id |
| `backup`, `backup-made`, `backup-failed` | the nightly backup | counts; a failure's `error`, `code`, `at` |
| `subscriptions`, `subscriptions-failed`, `subscription-unreadable` | the subscribed calendars' fetch | counts, `subscriptionId`; `error`, `code`, `at` |
| `log-capped` | the cap was reached, and after it how many lines were left out | `of`, `code`, `path`, `at` or `rest`; `dropped` |

*What an error says.* `error`, `code` and `at` come from `safeError` (`packages/core/src/safe-error.ts`): the error's
name and a code, both picked from tables, and at most ten places as `file.js:line:column`. The error's own text is only
looked at, never copied, since a text may quote what it was about. An error no table knows is `other`, with its place;
one that comes often gets its own code in the table. The places are the built files'; `version` says which commit to
build to read them.

*What is never logged*: a name, an e-mail address, an IP address, a user's id, any content of an organisation, a
token, a code or a secret address. A path keeps the words of the app's own addresses and has `*` for the rest
(`maskedPath` on the server, `safePath` for a page), a browser is `Safari 27 iOS` (`safeBrowser`). An id a client chose
(a live session's, a subscription's) is there only when it is a random one, `other` otherwise (`loggedId`). A device's
report is trusted with nothing: a file is one of the build's (`BUILT` in `safe-error.ts`, held to the build by
`apps/desktop/e2e/client-errors.spec.ts`), without its hash, or `other`; a version is seven characters of a commit; each
count is a whole number no larger than what it counts can be; a time is told to the second.
`apps/server/test/log-privacy.test.ts` makes the events happen with made-up personal details everywhere and looks for
them in the lines; `packages/architecture/test/logging.test.ts` refuses an error's text in a log line.

*The cap* (`cappedLog`, `apps/server/src/server-log.ts`): ten lines of a kind in ten minutes, a kind being an event of an
organisation's with the same code, address or page, and first place in the code. The eleventh is a `log-capped` instead,
and the first line after the ten minutes is followed by another, with how many were left out (`dropped`). An event has
twenty kinds of its own in each organisation, and as many for its lines of none; past them the rest are counted together
(`rest`). So no organisation, and nobody signed out, can fill the room of another's lines, or of another event's, up to a
thousand pairs of event and organisation at once in a process; past them, those that come new to an event share one room.
It counts in the process's memory, and Cloudflare may run several, so the real cap is a few times higher.

*A migration that failed.* `from` is the version the database stands at and `to` the one this server makes: `from`
above `to` is an older server on a newer database, below it a migration that was rolled back, the two alike something
after the migration (the change triggers, the first labels), and null a database that cannot say. The organisation is
not served meanwhile, and each request tries again; the error goes on with its code alone. Tested in
`apps/server/test/migration-log.test.ts` on Node and in local workerd, where the count of the cap outlives an object
whose constructor threw; whether Cloudflare keeps an isolate then as workerd does here is not shown. A device whose own
database does not open sends a `client-error` as it shows "Appen startar inte" (`apps/desktop/e2e/client-errors.spec.ts`).

*A presenting device that dropped.* The server often notices late, when a Wi-Fi died, so the device measures: `awayMs`
is how long it was without the server, by its own clock (`by` `client`): from when the browser closed its socket, or, when
it had heard nothing for 30 seconds by then, from the last it heard, as one that slept notices only as it wakes. When the
server knew it lost for longer than that, or an older app measures nothing, it is the server's time (`by` `server`). It is
no exact measure: from the last it heard it may be up to 20 seconds too long (a device pings that often; in a tab out of sight, a minute), and from a
socket the browser closed late as much as 30 too short. A device that begins to present while the server is away was never lost, and tells no time. A
`live-owner-lost` with no `live-owner-back` after it did not come back, unless a `log-capped` of `live-owner` or
`live-owner-back` in the same ten minutes says that lines were left out. `closeCode` 1001 is a page closed or loaded
again, which is no fault; 1006 is a connection that broke. A server that restarts writes no `live-owner-lost`, but the device still tells its time. A free kiosk, which shows nothing, is
not told. Ten lines a session in ten minutes, counted in the organisation's database since its object sleeps between
slides, then `log-capped` as above, with the `sessionId`: once at the cap, and once with `dropped` after the first line
when they are over (never, for a session that ended meanwhile). The lines are written after everything is sent to the
outputs, and a failure there stops nothing.

*A sync that stands still.* A signed-in device looks at its sync once a minute (`apps/web/src/syncWatch.ts`) and tells
of a stop once: after 10 minutes when the server wants a newer app (`update-required`), when it is `offline`, when the
server answers every sync with an error (`failing`) and when changes wait and nothing sends them (`waiting`), and after
30 when one sync goes on and on (`busy`), as a large upload may take long. Only time awake counts: more than 3 minutes
between two looks is a computer that slept. Signed out is no fault. One stop an hour and device at most, its tabs
together; offline the line comes later, with its `ageMs`. `sync-resumed` is told by the page that told of the stop: one
loaded again meanwhile, or closed, has forgotten it, so a `sync-stalled` with no `sync-resumed` after it may well be
over. `failing` is read from the sync driver's `failedRuns`, the runs that
failed since one last went all the way; what the user sees of it is spec 06 SYNC-R49. An older server writes these as
`client-error` with the same `message`. A kiosk and a device signed out send neither these nor `client-error`.

*Where they are kept.* `[observability] enabled` in every wrangler config keeps them in Workers Logs, searchable in
the dashboard under the Worker's Observability. Cloudflare's own line for each request holds its whole address, so
`[observability.logs] invocation_logs = false` turns it off, and `[observability] redact_query_string = true` has
Cloudflare remove the query from the request's own address (docs/security-review.md, 17).
`packages/architecture/test/logging.test.ts` holds every Worker's configuration to both. `wrangler tail` still shows
each request's address and IP as it comes: read the kept logs to help someone, not `tail`.

*A client's error* is sent by the app (`apps/web/src/clientErrors.ts`) when the yellow "Ett oväntat fel har inträffat."
bar shows or a page crashes: `POST /api/client-errors` with the report already made of the same fixed words, and the
build's commit, within `CLIENT_ERROR_LIMITS`. The server makes it safe once more (`safeReport`), since an older app
sends the text as it is, and stores nothing. Only a signed-in device sends (the route asks for a session), each error
once and at most five in a page's life. One made without the network is sent later (docs/bug-reports.md, "Errors sent
later"): the log's time less `ageMs` is when it happened. Tested in `apps/server/test/client-errors.test.ts` and
`apps/web/test/clientErrors.test.ts`.
