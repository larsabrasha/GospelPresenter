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

## In the middle of a showing

What those who follow a showing get never changes because a feature is turned on or off, or its start time comes. A
showing is one session that shows one presentation. As it begins, the live hub asks `newFeaturesFor({ orgId })` once and
keeps the answer on the session's row (`live_sessions.features`, `apps/server/src/live-features.ts`), so it holds also
when the server starts again or the organisation's object has slept. The next presentation, or the next session, asks
anew. Nothing waits for the answer: until it has come every feature is off, and then the slide is sent again to the
public outputs, if it changes anything there. A question that fails is asked again at the next slide or guest, and is
`live-features-failed` in the log. Choices that cannot be read are an answer, not a failure: every feature is then off
for the whole showing ("Choices"). A condition in what the hub sends asks `featureOn(row, 'singingFish')`.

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

The web app asks with `GET /api/auth/state`, on every page, signed in or not; with the list empty it asks nothing. Its
`newFeatures` are the names on for everyone on that server now, nothing planned. Anyone may ask, so it must never become an answer for one
organisation or person. The answer is not kept on the device yet (issue 176), only in the page's memory
(`apps/web/src/newFeatures.ts`), and nothing in the address or the browser's storage turns a feature on. So:

- **Without a network.** Every page starts with the features off. One opened without a network has them off until the
  server has answered, in the test environment too. One already open keeps the server's last answer, and asks again when
  the network comes back and when the page is shown again.
- **An app older than the server.** It shows what it has the code for and the server names. A feature approved since is
  no longer named, so the older app hides it until it is updated.
- **An app newer than the server.** The server does not know the name, so the feature is off.

## Choices

A feature can be on for everyone, for some organisations and for some users, at once or from a start time (issue 176).
The server keeps and follows the choices; nothing in the app makes one yet. They are two tables in the global database
(version 21, `apps/server/src/global/schema.ts`): `new_features`, a row per feature with whether it is on for everyone,
and `new_feature_targets`, a row per organisation or user.

- **The rule** (`apps/server/src/global/new-features.ts`). A feature is on when it is on for everyone, for the
  organisation or for the user, and that choice is at once or its start time has come. There is no "off for this one".
  When the choices cannot be read, all of them are off, and the log says so (`new-features-failed`).
- **The setting counts only until the first choice.** Then the feature's row is there, and stays when the last choice
  goes, so removing choices, or deleting whom they were for, never turns a feature on.
- **A guest or a kiosk** has what is on for everyone and for the organisation. A user's own choice follows them to every
  organisation they are in.
- **Times** are kept in UTC, in ms, and compared with the server's clock each time it is asked, so no job runs when one
  comes. 0 is at once; the tables refuse an empty or a broken time, which could otherwise turn a feature on.
- **A deleted organisation or user** takes its choices along (`apps/server/src/global/members.ts`).
- **A name not in this server's list** does nothing, and its choices are kept: the server cannot tell an approved feature
  from a deploy rolled back. So a name is never used again for something else.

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

A name that is misspelt, or not in the list, fails the typecheck.

## Taking it away

When Lars has approved the feature, its line goes, and every condition on its name, which the typecheck then points
out; the code for when it was off goes too, and the tests of it. The typecheck does not find the e2e tests: search for
the name, and for `GP_NEW_FEATURES`, in `apps/desktop/e2e`. That turns it on for everyone at the next deploy. A
feature that is not wanted goes the same way, with its code.

`pnpm lint` tells of a line older than 30 days (`scripts/check-new-features.mjs`), on GitHub as a warning on the run's
page, on every pull request that touches the app and in the Monday run. It never fails: main would turn red by the days
going by, with nothing changed.
