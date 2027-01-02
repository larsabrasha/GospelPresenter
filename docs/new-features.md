# New features: on in the test environment, off in production

A new feature can be merged to main and tried in the test environment before Lars has approved it, without the churches
seeing it in production (issue 173). Until then its name is a line in `packages/core/src/features.ts`, and the code
that shows it asks whether that name is on.

## When, and when not

For a new feature someone can see: a page, a button, a menu row, a text, an answer from the server, an MCP tool. Not for a change to the database, the sync, the sign-in or the security, which must be the
same everywhere, and not for a fix, which should reach everyone at once. A feature that needs a new column adds the
column for everyone, and has only what is seen behind its name.

The name hides the way in (buttons, pages, making something new), never what has been made already: that is shown, and
played on a Sunday, for everyone. Two people in one organisation may have a feature on and off ("Choices"), and
they share its data.

## Who has them on

The server decides. A feature somebody has made a choice for is on for whom the choice says ("Choices"); any other is as
the server's setting says, where only the exact value `on` counts: a missing, empty or unknown one is off.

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

## What the app is told

With the list empty the web app asks nothing. Else (`apps/web/src/newFeatures.ts`) it asks at its start, every ten
minutes while it is shown, when it is shown again and when the network comes back. Each answer has only names that are
on now, never a plan, nor whom a feature is on for:

| Who | Asks | Has what is on for |
|---|---|---|
| Someone signed in, a paired device and the desktop app too | `GET /api/auth/me` | everyone, the organisation they are in, and them |
| A Superadmin visiting an organisation | the same | everyone, that organisation, and them |
| A kiosk | `GET /api/kiosk/me` | everyone and its organisation |
| A kiosk's guest, Följ med, a saved screen, a paired one | `GET /api/new-features?kiosk=`, `watch=`, `display=`, `screen=` | everyone and that organisation |
| A screen not paired, the sign-in page | `GET /api/new-features`, which a desktop host answers a device not paired too | everyone |
| An MCP key | nothing: the server's own code asks | everyone, the key's organisation, and its owner |

- **Kept with the sign-in.** Someone signed in has the answer with their session on the device, so the app opens as it
  was, without a button that comes late and moves the rest, also without a network. It is asked for with the page's own
  session and kept only while that is the session the device has, so a late answer is never another account's; signing
  out takes it away. A page nobody is signed in on keeps nothing, and has the features off until the server answers.
- **While it is open.** What is turned on shows at once; what is turned off goes at the next move to another page. In a
  window that presents, or controls another's presentation, neither happens before it has ended, and a reload meanwhile
  opens the same. The server's own parts follow the choices at once, so a button may for some minutes lead to a 404.
- **To solve before the first feature seen on a screen is released.** Only the window that presents or controls waits, so
  a paired or saved screen, a TV and Följ med can lose a feature in the middle of a presentation when it is turned off.
- **An app older than the server.** An app from before the choices asks `GET /api/auth/state`, which still answers with
  what is on for everyone. An app shows what it has the code for and the server names. A feature approved since is
  no longer named, so the older app hides it until it is updated.
- **An app newer than the server.** The server does not know the name, so the feature is off.

## Choices

A feature can be on for everyone, for some organisations and for some users, at once or from a start time (issue 176).
A Superadmin in superadminläge makes the choices under Inställningar › Nya funktioner (`/admin/new-features`,
`apps/web/src/pages/NewFeatures.tsx`), on every server, a desktop host too. They are two tables in the global database
(version 21, `apps/server/src/global/schema.ts`): `new_features`, a row per feature with whether it is on for everyone,
and `new_feature_targets`, a row per organisation or user.

- **One change a call** (`/api/new-feature-choices`, `apps/server/src/auth/new-feature-routes.ts`), each refused without
  superadminläge. It is written in one batch with the feature's own row and its line in the Superadmins' log
  (`audit_log`), which has whom it was for by their id alone. The feature's page shows the latest five, with the names
  looked up as it is read: one deleted since is "en raderad användare" or "en raderad organisation" (ORG-R12).
- **The rule** (`apps/server/src/global/new-features.ts`). A feature is on when it is on for everyone, for the
  organisation or for the user, and that choice is at once or its start time has come. There is no "off for this one".
  When the choices cannot be read, all of them are off, and the log says so (`new-features-failed`).
- **The setting counts only until the first choice.** Then the feature's row is there, and stays when the last choice
  goes, so removing choices, or deleting whom they were for, never turns a feature on. Where the setting has it on, as in
  the test environment, the first choice for an organisation or a user therefore turns it off for all others, and with a
  start time for that one too until it comes.
- **A start time turns off what is on.** A choice that is on, for everyone or for one, goes off at once when it is given
  a start to come. The sheet says above its button what a start turns off, and that a time that has been is at once.
- **A user's own choice** follows them to every organisation they are in, and never counts for a guest, a kiosk or a
  screen there.
- **Times** are written in the device's own zone, which the page names, kept in UTC, in ms, and compared with the
  server's clock each time it is asked, so no job runs when one comes. At once is the word `now` in a call and 0 in the
  tables. A call with an empty time, one in seconds or a year outside 2020–2100 is refused, and the tables refuse an
  empty or a broken one, which could otherwise turn a feature on.
- **A deleted organisation or user** takes its choices along (`apps/server/src/global/members.ts`).
- **A name not in this server's list** does nothing, and its choices are kept: the server cannot tell an approved feature
  from a deploy rolled back. The page lists it apart, where its choices can be removed. So a name is never used again for
  something else.

## Adding one

1. A line in `packages/core/src/features.ts`, with what it is called in both languages:
   `singingFish: { title: { sv: 'Sjungande fisk', en: 'Singing fish' }, issue: 123, added: '2027-01-31' },`.
2. In the web app, `useNewFeature('singingFish')` (`apps/web/src/newFeatures.ts`) around everything that shows it: its
   links and menu rows, and its page, which a typed address also reaches. A view in `packages/core` is given the answer
   as an argument.
3. On the server, if it answers anything new, one question on Node, in the Worker and in its objects alike:
   `(await accounts.newFeaturesFor({ orgId, userId })).has('singingFish')` (`apps/server/src/global/accounts.ts`),
   without `userId` for a guest or a kiosk. Turned off, the route answers 404 to those it would otherwise have answered;
   an address that needs a sign-in still answers 401 to someone not signed in.
4. Tests of both: on as it is, and off with `launch({ env: { GP_NEW_FEATURES: 'off' } })` in e2e.

It is then on the page Nya funktioner by itself.

A name that is misspelt, or not in the list, fails the typecheck.

## Taking it away

When Lars has approved the feature, its line goes, and every condition on its name, which the typecheck then points
out; the code for when it was off goes too, and the tests of it. The typecheck does not find the e2e tests: search for
the name, and for `GP_NEW_FEATURES`, in `apps/desktop/e2e`. That turns it on for everyone at the next deploy. A
feature that is not wanted goes the same way, with its code.

`pnpm lint` tells of a line older than 30 days (`scripts/check-new-features.mjs`), on GitHub as a warning on the run's
page, on every pull request that touches the app and in the Monday run. It never fails: main would turn red by the days
going by, with nothing changed.
