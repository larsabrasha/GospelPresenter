# New features: on in the test environment, off in production

A new feature can be merged to main and tried in the test environment before Lars has approved it, without the churches
seeing it in production (issue 173). Until then its name is a line in `packages/core/src/features.ts`, and the code
that shows it asks whether that name is on.

## When, and when not

For a new feature someone can see: a page, a button, a menu row, a text, an answer from the server, an MCP tool. Turned
off, nothing of it shows. Not for a change to the database, the sync, the sign-in or the security, which must be the
same everywhere, and not for a fix, which should reach everyone at once. A feature that needs a new column adds the
column for everyone, and has only what is seen behind its name.

## Who has them on

The server decides, from one setting, and only the exact value `on` counts: a missing, empty or unknown one is off.

| Where | The setting | New features |
|---|---|---|
| The test environment, apptest | `NEW_FEATURES = "on"` in `apps/server/wrangler.apptest.toml` | on |
| Production, staging, a church's own Worker | none in their wrangler configs | off |
| Development: `pnpm --filter @gp/desktop start` and `serve`, `dev:worker` | the scripts set it | on; `GP_NEW_FEATURES=off` before the first two turns them off |
| The e2e tests | `apps/desktop/playwright.config.ts` sets `GP_NEW_FEATURES` | on, and off for the test that asks |
| The packaged desktop app as a host | ignored | off |
| A server of one's own in Docker | not read | off |
| The demo | it has no server | off |

The desktop app connected to a server, and the phone app, have what that server has on. The phone app talks to the
test environment unless it is built with another `GP_APP_SERVER` (docs/phone-app.md), and shows the new features there.

The web app asks with `GET /api/auth/state` (`newFeatures`, the names that are on), on every page, signed in or not;
with the list empty it asks nothing. It keeps the answer in the page's memory only (`apps/web/src/newFeatures.ts`),
never in the browser's storage, and reads nothing from the address. So:

- **Without a network.** Every page starts with the features off. One opened without a network has them off until the
  server has answered, in the test environment too. One already open keeps the server's last answer, and asks again when
  the network comes back and when the page is shown again.
- **An app older than the server.** It shows what it has the code for and the server names. A feature approved since is
  no longer named, so the older app hides it until it is updated.
- **An app newer than the server.** The server does not know the name, so the feature is off.

## Adding one

1. A line in `packages/core/src/features.ts`: `singingFish: { issue: 123, added: '2027-01-31' },`.
2. In the web app, `useNewFeature('singingFish')` (`apps/web/src/newFeatures.ts`) around everything that shows it: its
   links and menu rows, and its page, which a typed address also reaches. A view in `packages/core` is given the answer
   as an argument.
3. On the server, if it answers anything new: `deps.newFeatures?.has('singingFish')` in an auth route,
   `opts.newFeatures` in `apps/server/src/node.ts` and `newFeaturesOf(env)` in the Worker and its objects for the rest. Turned off, it answers 404, as for an address that is not there.
4. Tests of both: on as it is, and off with `launch({ env: { GP_NEW_FEATURES: 'off' } })` in e2e.

A name that is misspelt, or not in the list, fails the typecheck.

## Taking it away

When Lars has approved the feature, its line goes, and every condition on its name, which the typecheck then points
out; the code for when it was off goes too, and the tests of it. That turns it on for everyone at the next deploy. A
feature that is not wanted goes the same way, with its code.

`pnpm lint` tells of a line older than 30 days (`scripts/check-new-features.mjs`), on GitHub as a warning on the run's
page, on every pull request that touches the app and in the Monday run. It never fails: main would turn red by the days
going by, with nothing changed.
