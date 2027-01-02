# Agent guide: the rewrite

The TypeScript, local-first rewrite of Gospel Presenter (pnpm + turbo: `apps/web`, `apps/server`, `apps/desktop`,
`apps/mobile`, `packages/core`, `packages/sync`). The core is `packages/core`: the mutators (`src/mutators/`), the
schema (`org-schema.ts`), sync's client (`sync-*.ts`) and every page's view (`src/views/`), reached through `Core`
(`src/core.ts`); new behaviour is written there. It came back from Rust (ADR 0008, Lars, 2026-11-22;
`docs/core-back-to-typescript.md`); the Rust core, the native shells (SwiftUI, WinUI) and the TUI are at the tag
`native-experiment-end`, not to be extended. `crates/gp-pptx` (the desktop host's PowerPoint drawing) stays Rust.
Read `README.md` here first (packages, commands, and the table of `docs/`, one file per topic); then only the `docs/`
file your task touches, and `docs/look.md` and `docs/assumptions.md` for UI or behaviour work. The decisions are
`adr/0007-rewrite-on-typescript-local-first.md` and `adr/0008-one-gui-core-back-in-typescript.md`; the behaviour spec
is `spec/`.

## Commands (from the repository's root)

```sh
pnpm install
pnpm check:quick                       # typecheck + lint + core/web/server unit tests (server on the node adapter only)
pnpm check:quick -- e2e/drag.spec.ts   # the same, then builds and runs the named e2e specs
pnpm typecheck && pnpm lint && pnpm test && pnpm e2e    # the whole suite; only when a change reaches it ("Which e2e specs")
pnpm build
pnpm e2e -- drag watch                 # only these e2e specs (by file name), built through turbo
pnpm --filter @gp/desktop exec playwright test drag     # the same without turbo; its global setup builds first
SYNC_ADAPTERS=node pnpm --filter @gp/server test        # server tests on one adapter (default node,node-sqlite,workers)
pnpm test:properties                   # the fuzz tests (4000 runs each) and sync properties (500), uncached; only when Lars asks (docs/robustness-testing.md)
pnpm test:mutation                     # Stryker on the core's mutators, about an hour; only when Lars asks (the same doc)
GP_E2E_WORKERS=1 pnpm e2e              # e2e workers (default: half the CPU cores); GP_E2E_VISIBLE=1 shows windows
GP_E2E_BLOCK=1 GP_E2E_WORKERS=2 pnpm e2e   # beside another worktree's e2e: a block of ports (0-3) for each, at most 6 workers in it (without: from block 0 on); about 8 workers in all on Lars's Mac
pnpm --filter @gp/desktop start        # the desktop host on 127.0.0.1:47800 (Google client: docs/sign-in-and-pairing.md)
GP_LAN=1 GP_TLS=self-signed pnpm --filter @gp/desktop start   # on the LAN, over https (docs/lan-https-and-addresses.md)
GP_DEV_PAIR=1 GP_LAN=1 GP_TLS=self-signed pnpm --filter @gp/desktop start   # the same, devices in without a code (development only)
GP_CAPTURE=/tmp/new pnpm --filter @gp/desktop exec playwright test capture   # pictures of every page
GP_CAPTURE_ONLY=setup,login pnpm …     # only the named pictures (docs/look.md, last paragraph)
```

e2e runs the BUILT app (`apps/desktop/dist`, `apps/web/dist`), windows hidden, files side by side: each test
starts its own hosts with their own data dir and port (`testPort()` in `e2e/apps.ts`; use it for any new port).
`pnpm e2e` builds through turbo; outside turbo, `e2e/global-setup.ts` runs turbo's build (0.3 s when unchanged).
Unit/server tests and typecheck are cached by turbo: an unchanged package shows "cached", not a rerun.

## Which e2e specs

Before saying done, and before a commit: `pnpm typecheck && pnpm lint && pnpm test` always (cheap, cached), and
the e2e specs the change reaches, not the whole suite (Lars, 2026-11-06: a whole run is 3 minutes at best, and the
timing specs go flaky under load).

- The specs of the feature changed, by file name: `pnpm e2e -- video audio`. `grep -l` in `apps/desktop/e2e` for
  the page, component or text changed finds them; a spec a `docs/scenarios.md` row names for it counts too.
- `journeys.spec.ts` only when a change crosses features on a Sunday: live, the outputs, sync, presenting.
- `performance.spec.ts` only when a change can change speed: long lists, search, sync, the database, startup;
  `start-performance.spec.ts` the same for the start page's Lista, Tabell and Vecka, `library-performance.spec.ts` for
  the libraries (ui/Library.tsx). These three run only locally: their limits follow Lars's Mac, not GitHub's machines.
- The rest of the suite runs on GitHub (`.github/workflows/e2e.yml`): on every pull request that changes more than text,
  and on each push to it, split over ten machines. Locally only before there is a pull request, and only for a change
  every page shares: `ui/` building blocks, the router, the db schema, sync, the desktop host.
- A test that failed there is written on the run's page; its trace and screenshots are the run's artifacts
  `e2e-failures-…`, kept for 7 days (`pnpm --filter @gp/desktop exec playwright show-trace <trace.zip>`). GitHub tries a
  failed test once more: one that then passes leaves the run green, but is written there all the same and counted as
  "flaky".
- GitHub runs on Linux, with Electron's sandbox off (Playwright's default there), so what is particular to a Mac is
  tried only locally, and so are the few tests skipped there: `grep -rn "skip(process.platform" apps/desktop/e2e` lists them.
- The answer says which specs ran, and which were left out.

## UI rules

- `pnpm lint` enforces: `<button>` only in `AppButton` (`apps/web/src/ui/AppButton.tsx`); never `cursor-not-allowed`
  (use `cursor-default`).
- Every screen works light and dark, desktop and phone (390 px wide).
- Take the old app's Tailwind classes; the look follows the old app (docs/look.md).
- UI strings are in `apps/web/src/i18n.ts`, in Swedish and English; a new text needs both.

## Code rules

- No `_` prefix on fields (`verses`, not `_verses`).
- Comments in English, as dense as the code around them.
- Tests follow Microsoft's unit testing best practices: Arrange-Act-Assert, one behaviour per test, names that
  say the behaviour.
- `packages/architecture` checks the rest in `pnpm test` (under a second, never cached): at most 500 lines in a
  source file and 800 in a test file (the UI texts and the icons are tables, exempt); no 8 lines in a row in two
  places in shipped code; names in the package's style (web: PascalCase components, camelCase modules; elsewhere
  kebab-case); each package imports only the ones below it; every UI text is used, by a key written out; a spec id
  or a file path in code or docs exists; no `console.log` in shipped code; a fixed wait in a test (`waitForTimeout`,
  a sleep of 100 ms or more) says why on its line, and no `.only`; no import cycles between shipped modules
  (type-only imports do not count); every Electron window sandboxed, isolated, without Node, and kept on the app
  (`guardWindow`); and `packages/architecture/api/*.api.md` lists what core, sync and the server export. A change
  to a package's exports changes its report: read the diff, then `pnpm --filter @gp/architecture test -u`. Split a
  file by what its parts do, and move a copy into one shared place; do not raise a limit to pass.
- A new feature a church uses on a Sunday gets its row in `docs/scenarios.md`, naming the e2e test that runs it;
  `e2e/journeys.spec.ts` runs whole Sundays across the features.
- `pnpm lint` runs knip (`knip.jsonc`): no unused file, export, type or dependency. Export only what another file
  imports; an exception in `knip.jsonc` says why.

## The old app: the reference

The Blazor app at the tag `v1-final` (the last of the C# app, before the rewrite replaced it on `main`) is what
the rewrite must match; how to run and compare it: the `old-app-compare` skill
(`.claude/skills/old-app-compare/SKILL.md`). Never build the MAUI iOS/Android targets.

## Workflow

- Ask before changing behaviour; the spec and `docs/` say what the app does.
- A new feature someone can see is off in production until Lars has approved it: a line in
  `packages/core/src/features.ts` and a condition on its name (`docs/new-features.md`). Not a fix, nor a change to the
  database, sync, sign-in or security. Only Lars decides that a line goes.
- A spec change is committed together with the code it describes.
- Commit only after the checks of "Which e2e specs" pass, and only when asked.
- A Stop hook (`.claude/hooks/check-app.mjs`) runs `pnpm check:quick` when the turn changed the app's
  files (a UserPromptSubmit hook saves their state when the turn begins) and sends failures back; it
  does not replace those checks.
