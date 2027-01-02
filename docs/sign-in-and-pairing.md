# Sign-in, membership and pairing

Sign-in is with Google or a passkey, and nothing else: no passwords and no generic OIDC provider
(ADR 0007 decision 12). A user has one or more logins in `user_logins`: a Google account, linked by
its `sub`, and passkeys, by their credential id. One user may have both kinds, and signing in either
way lands on the same user. The email is only filled in, and never used to find a user (spec 01,
AUTH-R4). There is no self-registration: a Google account or passkey that is not linked is refused.

**The desktop app's first start** (D8; Lars, 2026-11-26) has two choices and nothing to read, in the middle of the
window as Apple's setup does: Logga in, with one's account on our cloud (app.gospelpresenter.com), and under it in
text Använd utan konto, for a church that does not want to depend on the internet, or has none; what that means is
said on its own step, with the two names. Another server, a church's own or another computer used without an account,
is chosen where one signs in: a server's sign-in and pairing pages in the app have Annan server…, back to this
computer's start at the address (Avbryt is the start); the start offers it too when our cloud does not answer, and
once the computer is set up. A server is taken only once it answers (`/api/pair/status`), and the app then opens it,
as a client of it: its sign-in, or pairing with a code when it is another desktop app. The choice is kept for the next
start (`connection.json` in the app's data folder, `apps/desktop/src/connection.ts`; `GP_SERVER` in the environment
wins, and `GP_CLOUD` stands in for our cloud in the e2e tests). Each origin keeps its own data (D3). Only the computer's own page may send the app to a server, never a server's page. A server that does not answer
when the app opens it gets a dialog: try again, or this computer. The UI never says host or server for this computer.

**From this computer to an account** (issue 153; Lars, 2027-01-02; spec 06 DESK-R19). The computer's own window says that
it is used without an account: "Bara på den här datorn" on the start page and in the picture's menu, and "Sparat på den
här datorn" where others read Synkad. Its dialog leads to our cloud's sign-in. Nothing is moved: the computer's own data
stays in its data folder, and an admin brings it along by hand with a copy (the same zip as Exportera). The import adds
by id, so what was made on both sides by hand becomes two, and it invites the copy's users who have an address
(`POST /api/import/users`; no mail is sent). The sign-in page has "Använd utan konto" back. The window may
never have signed out on the computer, so that leads straight into the app, and "Annan server…" opens the address all
the same (`main.tsx`, `Boot.tsx`). The main process answers `presenting`, and changes nothing, while an output is open
or, on the computer itself, any device presents through it; only the person's choice to end it goes on
(`useServerChange.ts`). The page asks the main process once more after that choice, and ends the presentation only when
the server still answers; then nothing but the change is left to do. `connection.json` is written as the sign-in page opens, not once signed in.

**Used without an account**, the computer's own window never signs in (Lars, 2026-11-26): whoever sits at the
computer is its owner. The first time, the person names themselves and the church, and Kom igång posts them to
`POST /api/auth/host-window` (`apps/server/src/auth/sign-in-routes.ts`), which answers only the computer's own window
(its host token, below): it sets up the church with that person as its first Admin and Superadmin, keeps them as the
owner (`host_owner`, `apps/server/src/global/desktop-owner.ts`), and answers with a session. Setup is then done, with
no login linked. Later the same route takes the window back in as the owner, also after signing out: the start page
says Välkommen tillbaka! with Fortsätt på den här datorn, and Logga in som någon annan här for another member, by
Google or a passkey. A computer set up before the owner was kept lets its first Superadmin in. The owner may link
Google or a passkey under Inloggning, to sign in elsewhere. A church's own server keeps the setup below.

The first start of a server shows "Välkommen!": the person names themselves and the church, and setup
answers with an invite for its first Admin, who has the Superadmin mark, and who accepts it by making a passkey or
signing in with Google. Setup is done when that link exists; until then it can be done again, and finishes the same
person rather than making a second church. A server without a setup token prints one (`Setup token: …`) and the
setup form asks for it (D19).

After that the account is the person's ([accounts-and-roles.md](accounts-and-roles.md)): an organisation invites an
address, and the person accepts with an account they have or makes one. Användare → Bjud in takes an address and a role
(`POST /api/invitations`); the list shows the address under Inbjudna until it is accepted, with Dra tillbaka. Where the
server sends mail the link goes only by mail, and is not answered, so that opening it confirms the address; elsewhere
the dialog shows the link once, to copy (AUTH-R13: the server keeps only its hash). It is valid for 7 days and once
(AUTH-R1); a new invitation to the same address replaces the old. The person opening it signs in with Google or a
passkey they have, and that account gains the membership and nothing else; or makes an account: Google (whose
account is new here), or a new passkey under the name they type. Accepting never replaces a login and never ends a
session. A link that replaces someone's logins (`invites`, a reset link) is made only by setup, by "Glömt hur du
loggar in?" to a confirmed address, and by a Superadmin in superadminläge; on a desktop host also by an Admin, for
someone whose only membership is the host's (below).

Under Inloggningsmetoder (in the menu behind the user's picture in the top bar) a signed-in user sees their own logins, adds
a passkey, links a Google account, renames a passkey and removes any login but the last. Adding needs
a sign-in from the last 10 minutes, made by the user themselves (not by a pairing); otherwise the page
asks them to sign out and in again. Linking a Google account that is already another user's is
refused (`login-taken`). No one adds a login to another user. Someone who lost every login gets back in through a
reset link: "Glömt hur du loggar in?" mails one to their confirmed address, or a Superadmin makes one.

Mina inställningar has the person's own name (`PATCH /api/auth/me`) and address. A new address gets a link
(`POST /api/auth/email`, `/confirm-email#{token}` → `POST /api/auth/email/confirm`, 24 hours, once), and replaces the
old one, confirmed, only when the link is opened; an unconfirmed address can be confirmed the same way. Google
vouches for the address of the Google account one signs in with. Only a confirmed address is unique, and no answer
tells whose an address is; the rules are in [accounts-and-roles.md](accounts-and-roles.md). Without mail (a desktop
host) a new address is set at once, unconfirmed.

**E-mail** (decided on 2026-10-31; the current app sends none) goes through Resend (`apps/server/src/mail.ts`): an
invitation, a link that confirms an address, and reset links. On a user's page a Superadmin (or a host's Admin, for
someone only the host has) presses "Skicka inbjudan till {e-post}" (`POST /api/users/{id}/invites/email`): a reset
link, mailed, whose link shows on the page too. On the sign-in page "Glömt hur du loggar in?" takes an address
(`POST /api/auth/recover`); if a user has confirmed it, a reset link to their oldest organisation is mailed to it. The answer is
the same either way, and the mail goes after it, so neither the answer nor its time tells whether the address has an
account. Every ask counts against the asking address and the e-mail address: five an hour each, then an hour's lock.
The link is a reset link, so using it replaces the user's logins and ends their sessions; nothing changes before
then. Links point at the configured app address, never at the request's Host header. Configuration: the
Worker reads `RESEND_API_KEY` (a secret), `MAIL_FROM` (`Gospel Presenter <noreply@example.org>`, on a domain verified
at Resend) and `APP_URL`; Node hosts read `GP_RESEND_API_KEY`, `GP_MAIL_FROM` and `GP_APP_URL` (`GP_RESEND_URL` points
the tests at a fake). Without all three there is no mail: `/api/auth/state` says `mail: false`, the button and the
link are not shown, and the routes answer 503 `mail-disabled`.

**Organisations** (decided on 2026-10-31; D1 as changed then). A Superadmin in superadminläge makes, renames and deletes
them under Alla organisationer (`/admin/organizations`, `POST`/`PATCH`/`DELETE /api/orgs`), and acts as Superadmin in
any of them without being a member (`MemberService.roleIn`), so they are in no organisation's user list. A user is in
several when they accept an invitation from each. The switcher in the top bar (in the account menu on a phone) lists
the organisations the user may act in (every one in superadminläge); choosing one asks `POST /api/auth/switch` for a
new session there, keeps it, and loads the start page, so the database worker opens that organisation's database (D3).
The old session stays, since another tab may still sync the old organisation with it; the new one keeps the sign-in
time and superadminläge. The next sign-in opens the organisation switched to last (`users.last_org_id`, only one the
user is a member of), else the first by name. Ta bort användare removes the membership; a user in no other
organisation goes for good. Deleting an organisation (its name typed) removes its memberships, invitations, invites,
sessions, codes and screens, the users in no other organisation, its database (the file, or the Durable Object's
storage) and its files; it is refused while it is a Superadmin's only organisation (`super-admin-home`), so no
Superadmin is left without one.

**Superadmins and superadminläge** ([accounts-and-roles.md](accounts-and-roles.md)). A Superadmin is a mark on the
account, not a role: on a server whose configuration names them (`GP_SUPER_ADMINS` on Node, `SUPER_ADMINS` on the
Worker, comma-separated addresses) an account that has confirmed one of the addresses; elsewhere (the desktop app,
a server with neither Google nor mail to confirm an address with) the mark setup gave (`users.super_admin`).
Their powers wait behind superadminläge, a switch under Mina inställningar (`POST /api/auth/superadmin`): it needs a
sign-in of their own from the last 10 minutes, lasts an hour (`sessions.super_until`), and shows a violet line at the
top with Avsluta. Turned off in an organisation they are no member of, the page opens their own. What a Superadmin does
to someone else's account is logged (`audit_log`; nothing shows it yet).

Användare lists the members and, under them, the invitations not yet accepted; each member's row opens their page
(`/admin/users/{id}`, as UserDetail.razor). There an Admin changes the role and removes the member. An organisation
always has at least one Admin (`last-admin`), and making someone Admin asks for a sign-in from the last 10 minutes
(`reauth-required`). The name and e-mail (saved 500 ms after typing, `PATCH /api/users/{id}`), the logins (`GET`/`DELETE
/api/users/{id}/logins[/{provider}/{id}]`; another user's last login too, after which only a reset link lets them in,
spec 01 E9; never your own last, and never the last on the server), and the reset links (`POST`/`DELETE
/api/users/{id}/invites`) are a Superadmin's in superadminläge; on a desktop host an Admin's too for someone whose only
membership is the host's and who is no Superadmin. Removing a login ends no session. The rules (PERM-R5, R6 and
`accountRefusal`) are in `packages/core/src/accounts.ts`, which the server and the UI share.

**On a desktop host**, which sends no mail and where only the host's window signs in, an Admin makes people rather than
inviting them: Användare → Skapa takes a name, maybe an address (unconfirmed) and a role (`POST /api/users`, refused
elsewhere), and the person's page makes a link they sign in with at the host ("Logga in som … här"), or a device is
paired as them.

How the sign-in runs (`apps/server/src/google.ts`, `auth/sign-in-routes.ts`): the authorization code flow with PKCE
(S256), `state` and `nonce`, and `prompt=select_account`. A sign-in in progress is a row in
`login_flows`: single use, 10 minutes, and bound to the browser that started it by a cookie, so a
callback from another browser, a forged `state` or a replay is refused. A page's own sign-in is bound when the page
begins it (`POST /api/auth/google/begin` sets the cookie), so its start link goes on only in that browser: sent to
someone else, it signs nobody in, nor makes their account join an invitation's organisation (the review, 2026-11-09).
An app's sign-in begins in the app and goes on in the system browser, so the browser that opens its link first is bound
then, as before. One that carries an invitation (`invitations`, not a reset link) therefore asks there first, "Gå med i
{organisation}?" ("Join {organisation}?" for a browser that prefers English), and goes on to Google only from that
page's Fortsätt, whose link holds a hash of the browser's cookie and the flow: an Admin who sends such a start link to
someone else gets no account joining unasked (the review, 2026-12-05). A passkey ceremony an app began with an
invitation asks the same on its page (`/api/auth/passkey/start`) and starts only from its button. The app keeps its
invitations in the flow rather than accepting them after sign-in, since a person without an account makes theirs from
the invitation. The ID token is checked with
Web Crypto: RS256 only, against Google's published keys (cached, fetched again for a new key at most
once a minute), then `iss`, `aud`, `exp`, `iat`, `nonce`, `sub` and `email_verified`. Why a sign-in was
refused goes to the server log; the user sees one generic error (spec 01), but for a Google account that is linked to
no one (`not-linked`, issue 154): it says so, and what one can do. It says the same whether or not the account's
address is someone's here, so never add a word that depends on a lookup of the address. A browser comes back to
`/signed-in`, and the page collects its session with a one-time cookie (`POST /api/auth/google/finish`),
so no token is in a URL.

The desktop app never shows Google in its own windows. It opens the server's `/api/app-login?device=…&
callback_scheme=…` in the system browser (spec 01 device sign-in), or, to accept an invite, a flow its
window began; the server hands the token back on the app's callback scheme in the URL fragment. The
schemes are `gospelpresenter`, `gospelpresenter-test` and `gospelpresenter-local`, compared exactly;
any other is refused before a sign-in even starts, and no token is minted (AUTH-R10). The app waits 5
minutes for one callback and ignores any other. Refused as `not-linked`, the app gets `{scheme}://auth#error=not-linked`
the same way, and goes back to its sign-in with the reason; after any other refusal it waits on, and the person goes
back with Avbryt. A development build uses `gospelpresenter-local` and
registers it with the operating system only with `GP_REGISTER_SCHEME=1`, so a dev run does not take
over the scheme; on macOS it then arrives as `open-url`, elsewhere as a second launch.

Signing in needs the internet once. After that the host opens straight into its own database with
its session, with no network. On a host, the system browser's sign-in is answered only from the host
machine itself (loopback): a device on the LAN never signs in with Google against the host.

A sign-in gives the device a session token (`gpdt_…`, only its SHA-256 stored). Every request reads
the session and the user's role from the global tables (D22): a demoted user's next pull starts over
with the new role, and a removed user's next request gets 401. A signed-in device opens straight into
its own database with no network; when the server refuses it, sync stops, local edits wait, and a
strip under the top bar asks it to sign in again (SYNC-A15).

**Inloggade enheter** (D23; Lars, 2026-12-11), on one's account page (the row at the top of Mina inställningar; Lars,
2026-12-13): the person's devices, another device tapped asking to sign it out, one row per sign-in
(`GET /api/auth/sessions`, `apps/server/src/global/sessions.ts`). Switching organisation makes a new session of the same
sign-in (`switchOrg`), named by `sessions.sign_in_id` (global schema 17), so a device shows once, with the organisations
it acts in. A sign-in is listed while a session of it still lets the device in: not ended, used within the idle limit,
and in an organisation the person is a member of or visits in superadminläge while that is on. The one asking comes
first as Den här enheten, then the latest used, each with the name its device gave at sign-in and the days it signed in
and was last used. Logga ut on another (`DELETE /api/auth/sessions/{id}`) ends every session of that sign-in, as signing
out there would: its next request gets 401 and its live sockets are checked at once; an open poke socket stays until
it closes. A device paired at a desktop host is disconnected too, as Enheter's Koppla från does, so it pairs again
rather than staying listed as connected. This device signs out from the profile menu, as before.

Who may: only a sign-in of the person's own, from the last ten minutes or a desktop host's own window, as making an
Admin (`reauth-required` otherwise), so a stolen session cannot keep the owner's new sign-ins out. A paired device signs
no other out (`forbidden`; the list says so, `mayEnd`): it was signed in by whoever paired it, and could otherwise sign
the host's own window out, which then needs Google or a passkey again. Not built: an Admin ending anyone's in the
organisation (D23's second half; Lars, 2026-12-12: a Superadmin's only, below).

**Everyone's sessions, for a Superadmin** (Lars, 2026-12-12), in superadminläge only (`ManageOrganizations`), on three
levels: Sessioner on a user's page, on an organisation's page (the sign-ins with a session there, the keys acting there)
and under Alla organisationer (all, with Bara aktiva). `GET /api/admin/sessions?user=|org=` lists the sign-ins as
above, a paired device marked Parad enhet, and the assistants' MCP keys marked Assistent; the active first, then the
latest used. Active is used within `ACCOUNT_LIMITS.activeMs`, ten minutes: a session's use is written at most every
five. Alla organisationer gives each organisation its number of members active now, and an organisation's page names them
under Aktiva nu. The lists are drawn as far as they are seen (`useGrowing`). Logga ut
(`DELETE /api/admin/sessions/{id}`) ends a sign-in as above, its pairing too, in every organisation it acts in (the row
says so when they are more than one); never the Superadmin's own
(`current-session`). Logga ut överallt (`DELETE /api/admin/users/{id}/sessions`) ends all of one user's; the keys stay.
Ta bort (`DELETE /api/admin/assistants/{id}`) deletes a key. Each is logged in the Superadmins' log (`session-ended`,
`sessions-ended`, `assistant-removed`). Only the server's own sessions: a desktop host's paired devices are under
Enheter as well.

The desktop host refuses every API request from a device it has not paired, on localhost too: only
the static app and `/api/pair/status`, `/api/pair/claim` answer (and the sign-in above, from the host machine).
Its own window's requests carry a host token that the Electron main process adds and no page sees. On
the host, Enheter i nätverket → Anslut enhet asks who the device signs in as (the admin, or a member whose account they may
reset: one only the host has, and no Superadmin), and shows a six-digit code (10 minutes, one use, dead after five wrong guesses); the
other device types it and gets a device token (`gppd_…`) and a session as that member. Pairing is how
a device signs in to a host, also after its session ends. Enheter also disconnects a device, which
stops it and ends the session its pairing made. `pnpm --filter @gp/desktop serve` has no pairing
unless `GP_LAN=1`.

**For development only, `GP_DEV_PAIR=1`** lets a device in without a code: `/api/pair/status` says `dev`,
and the pairing page asks `/api/pair/dev` at once, which pairs the device as the first organisation's
first Admin (a Superadmin before another). Anyone on the network then gets in as that admin, so it is
never on by itself, and a packaged desktop app ignores it (`devPairing` in `apps/desktop/src/host.ts`); without it the
route does not exist. Before setup there is no admin, and the page
shows the code form.

**Configuration of passkeys.** An explicit RP ID and the exact origins ceremonies may come from;
without both, passkeys are off and `/api/auth/state` says so. Node: `startNodeServer({ passkeys: { rpId,
origins } })`, and `GP_PASSKEY_RP_ID`, `GP_PASSKEY_ORIGINS` (comma-separated) for `serve`. The Worker:
`PASSKEY_RP_ID`, `PASSKEY_ORIGINS` (vars, not secrets; e.g. `app.example.org` and
`https://app.example.org`). The desktop host always has RP ID `localhost` and origin
`http://localhost:{port}`. A wrong configuration stops the server at start: an IP address as RP ID, an
origin that is not on the RP ID, or plain http anywhere but localhost.

**Configuration of Google.** Node (`startNodeServer({ google })`, and `GP_GOOGLE_CLIENT_ID`,
`GP_GOOGLE_CLIENT_SECRET`, `GP_GOOGLE_REDIRECT_BASE_URL` for `serve`): the client id and secret, and
the public origin the redirect URI is built from (`{origin}/api/auth/google/callback`; without it, the
origin of the request). The desktop host reads `GP_GOOGLE_CLIENT_ID` and `GP_GOOGLE_CLIENT_SECRET`;
its redirect is `http://127.0.0.1:47800/api/auth/google/callback`. The Worker reads `GOOGLE_CLIENT_ID`,
`GOOGLE_CLIENT_SECRET` (a secret) and `GOOGLE_REDIRECT_BASE_URL`. Without a client id and secret,
Google is off: `/api/auth/state` says so, and its sign-in is refused (503 `google-disabled`). With neither
Google nor passkeys, setup is refused too. Paired devices and sessions already made keep working.

**The fake Google** (`apps/server/test/fake-google.ts`) is an OIDC issuer with its own key, JWKS,
authorization and token endpoints, for the server tests and the e2e. A server uses it only through
`GoogleConfig.testIssuer` (`GOOGLE_TEST_ISSUER`, `GP_GOOGLE_TEST_ISSUER`), and only in a build that
defines `GP_TEST_ISSUER` as true: the Vitest config, the Miniflare harness and the development
desktop build. `pnpm --filter @gp/server build:worker`, `wrangler.toml` and a desktop build with
`GP_RELEASE=1` define it false, and such a build refuses to start with a test issuer set (tested for
the Worker deploy bundle and for `google.ts` bundled with and without the definition). A packaged
desktop app (`app.isPackaged`) also never reads `GP_GOOGLE_TEST_ISSUER`.

## Passkeys

How a ceremony runs (`apps/server/src/webauthn.ts`, `auth/passkey-routes.ts`): `POST /api/auth/passkey/begin` with
`mode` `signin` (with an invitation, which the account accepts) or `register` (with a reset link, with an invitation and
`personName` for a new account, or for the caller's own session) makes a row in
`passkey_flows` with a fresh 32-byte challenge: single use, 5 minutes, bound to the browser by a
cookie, and to its kind, so a registration's challenge never signs anyone in. `POST
/auth/passkey/finish` finds the flow by the challenge in the client data, uses it up, and verifies with
Web Crypto, no library: the client data's type, origin (exactly one of the configured origins) and
`crossOrigin`, the RP ID hash, the user-present and user-verified flags (verification is required), the
signature over the authenticator data and the client data hash, and the user handle (the owner's
random user id). Keys: ES256, EdDSA (Ed25519) and RS256 of 2048 bits or more. Attestation "none" is
asked for and nothing is trusted from a statement; a packed self-attestation is checked. Passkeys are
discoverable, so sign-in names no user. The signature counter: 0 that stays 0 is fine (synced passkeys
keep none); otherwise it must grow, or the sign-in is refused as a possibly cloned passkey. A passkey
row keeps its COSE public key, counter, transports, a name the user chose, and when it was made and
last used. At most 20 unfinished ceremonies per address, as for Google; at most 5 logins per user
(ORG-R13).

**A passkey is bound to its RP ID.** One made for the cloud's domain does not work on a desktop host,
whose RP ID is `localhost`, and one made on a host works only on that host's machine. LAN devices still
join a host by pairing; a page from the host over `http://192.168.…` is not a secure context and could
not use a passkey anyway.

**The desktop app** runs every ceremony in the system browser, through the same `/api/app-login` device
flow (`?method=passkey`) or a flow its window began (`/api/auth/passkey/start?flow=…`), and the server
hands the token back on the callback scheme, as for Google. Not in Electron: its support for platform
authenticators (Touch ID, iCloud Keychain) is unreliable, and in the e2e a sign-in with a discoverable
passkey failed in an Electron window while it works in Chromium. The window's origin, `127.0.0.1`,
could not be an RP ID either: browsers refuse IP addresses. So the system browser opens the host at
`http://localhost:47800` for passkeys, while Google's sign-in stays on `127.0.0.1`, where its redirect
URI is registered; each sign-in stays on one host name from start to end, so its cookie holds. Adding
a passkey from the desktop opens the system browser too; the page then watches its list for the new
one. A passkey on the host needs no internet.

## Schema versions

A database records its schema version in `_schema`. The organisation database's migrations were dropped
before the first release (2026-10-29): it is made from one DDL, `orgDdl`, which is version 11
(`SCHEMA_BASELINE`; the numbering goes on, so an older file is never taken for a current one). A server or a
client refuses an organisation database older than that, with "delete it and start again": on a device,
clear the site's data. A change after the
baseline is a migration in `orgMigrations` again, run when the database is opened; a client then pulls
everything again, because the schema is part of the pull cookie. The server's global database has
its own version (`GLOBAL_SCHEMA_VERSION`, now 21): the placeholder memberships of milestones 1 and 2
are dropped when it migrates, so data made by the old desktop host belongs to no account afterwards.
Version 3 drops milestone 3's passwords and its per-account lockout, and adds `user_logins` and
`login_flows`; users, memberships and sessions stay. Nobody has a linked login after it, so setup opens
again and finishes the existing Superadmin and church; other users need a new invite, or on a host a
new pairing. Version 4 adds passkeys: columns for the key, counter, transports and name in
`user_logins`, the link columns in `login_flows`, and `passkey_flows`. Every login and session stays.
Version 10 is the account model of [accounts-and-roles.md](accounts-and-roles.md): `invitations`, `email_links` and
`audit_log`; `users.email_confirmed` (an address a linked Google account has counts as confirmed), unique only when
confirmed; a `superAdmin` membership becomes the mark (`users.super_admin`) and an Admin membership;
`sessions.super_until`; and an unused reset link of someone who can sign in is deleted.
Version 21 adds whom the new features are on for ([new-features.md](new-features.md), "Choices"). The versions between
are told beside each in `apps/server/src/global/schema.ts`. The global database keeps its migrations, and a server
refuses one newer than its own, so a deploy that raises the version cannot be rolled back.
