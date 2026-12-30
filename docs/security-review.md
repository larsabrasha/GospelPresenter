# The security review before 2.0

The review docs/not-done-yet.md asks for before a church moves to 2.0 (Lars, 2026-11-08), done on 2026-12-05 at
50317d20 in six areas: sign-in and pairing; permissions in the mutators and on the server; sync and import; what is
reached without signing in; the Worker, the Durable Objects, the Node server and the desktop host; files and media.
Each finding below was traced from its entry point to its effect, and checked again in the code before it was listed;
"run" says it was also made to happen. Every finding was fixed on 2026-12-06, each with a test that failed before the
fix; "Fixed" says how, and where the fix chose otherwise than the finding proposed.

No way was found for one church to read or change another's data, nor for an anonymous visitor to control an output
or read past what it shows.

## High

1. **A session of any age changes the account's address, then recovers the account.** `POST /api/auth/email`
   (apps/server/src/auth/account-routes.ts) asked no fresh sign-in; a stolen session set the address to the
   attacker's, confirmed it, and "Glömt hur du loggar in?" mailed a reset link there. Fixed: the route asks a fresh
   sign-in (`reauth-required`), and a replaced confirmed address gets a notice, in Swedish and English.
2. **An Admin's session of any age makes a reset link for its own account.** user-routes.ts skipped `accountRefusal`
   for oneself. Fixed: a reset link for one's own account (made, mailed or withdrawn) asks what making an Admin asks:
   a fresh sign-in that is not a paired device, or the desktop host's own window.
3. **One anonymous request stops the Node server.** `onUpgrade` rejected on `GET //[` with `Upgrade: websocket`, and
   Node exited (run). Fixed: the upgrade handling (apps/server/src/node-sockets.ts) never rejects and destroys the
   socket on any error, and every accepted socket has an error listener (an oversized frame also stopped the process).
4. **A member wedges the whole church's sync.** A pull page was 5000 changes read whole, and a custom slide could be
   about 20 MB. Fixed: a page also ends at `PULL_BYTES` (4 MB, sizes measured in SQL, at least one row); a slideshow's
   pages and an overlay's content are at most 2 MB, an unknown element's `raw` 50 000 characters; the legacy row
   import refuses a value over 2 million characters.

## Medium

5. **An app sign-in link makes someone else's account join the sender's church.** Fixed: an app's flow that carries
   an invitation to join asks "Gå med i {org}?" in the browser that opened it before Google or the passkey, and goes
   on only in that browser (a link with a proof bound to its cookie).
6. **A tampered export zip makes its sender an Admin.** Fixed: an import invitation is accepted by a Google account
   only when its verified address is the invitation's.
7. **Anonymous links open sync sockets on a church's Durable Object.** Fixed: the object opens a socket only on
   `/api/sync/poke` and `/api/live/socket` for a caller the Worker signed in, and `toOrg` refuses an upgrade on an
   anonymous address.
8. **One link holder fills an output's 500 viewers.** Fixed otherwise than proposed: a cap per address would push out
   the phones on a church's own Wi-Fi, so a full output gives the newcomer the place of the oldest stream of the
   address holding the most; a saved screen is never refused and counts apart (at most 10 streams an address), and
   /display told `full` asks again after a wait that grows.
9. **The church's own Wi-Fi locks /watch and its saved screens out for 15 minutes.** Fixed: displays have a key of
   their own, a malformed code is refused without counting, and a retired code answers 404 without counting for 30
   days (`retired_watch_codes`, global schema 15).
10. **One push of hundreds of thousands of mutations holds the church's queue.** Fixed otherwise than proposed: the
    server runs at most `PUSH_MAX` (1000) mutations of a push and the rest wait for the next (a 413 would leave an
    old client with a long queue stuck); the client sends at most 500; a pull deletes the client's acknowledged
    results.
11. **An SVG of extreme proportions is drawn whole before the pixel limit** (run: 64 s, 4.1 GB). Fixed: the drawn
    height is computed before `render()`, and one past the box or `MAX_PIXELS` is refused.
12. **A video of 8-byte boxes pins a core for hours.** Fixed: `findMoov` walks at most 64 top-level boxes.

## Low

13. **A plain member changes a rental through its presentation.** Fixed: the event a presentation writes or unlinks
    is checked with `requireRentalRight`, every such write through one helper (`updateLinkedEvents`, Lägg i kalendern
    too), and emptying the trash leaves a rental to those who may change it.
14. **The row import turns on Uthyrning.** Fixed: only the known setting ids (`defaultThemeId`, `ccliCollection`,
    `remoteControl`, `timeZone`) are imported, checked as their mutators check them; others are left out.
15. **A removed member's live socket on the Worker stays open while it only pings.** Fixed: an alarm checks the
    sockets due, a timer on Node; signing out, removing a member, changing their role or a reset link used checks
    theirs at once.
16. **A Node WebSocket message may be 100 MB.** Fixed: `maxPayload` is three times `LIVE_MESSAGE_MAX` (a character
    may be three bytes).
17. **Secrets in paths reach the log.** Fixed in what the server writes: `maskedPath` stars them in `server-error`,
    and since 2026-12-30 (issue 67) everything logged is picked from fixed words. Cloudflare's own line for each
    request, which held its address, is turned off (docs/cloudflare.md, "Logs"). **Open again, 2026-12-30:** Cloudflare
    adds fields of its own to each line the Worker writes, and whether the request's whole address is among them
    (`$metadata.url`, `$metadata.trigger`) is not settled. It is checked in the test environment before issue 67 is
    deployed: with the config of this version there, a request with a made-up word in its path and query is made to
    write a line, from the Worker and from an organisation's object, and the line is opened in Workers Logs with all
    its fields and searched for the word. If it is there, what Workers Logs keeps is decided on before the deploy; what
    was found is written here.
18. **Every temporary-screen PIN can be taken.** Fixed: a renewal counts too, and a network (/24, /64) holds at most
    20 unpaired codes; still four digits.
19. **A client's time locks a row.** Fixed: on the server a change's time is at most the server's clock plus 10
    minutes.
20. **A pull answers another client's results.** Fixed: only for the caller's own client.
21. **Two uploads of one video part at once leave other bytes than the hash.** Fixed: a part is claimed in the queue
    before it is written; a second PUT meanwhile gets 409 `part-in-progress`, which the client asks again after.
22. **A small .pptx makes gp-pptx inflate about 2 GB.** Fixed: crates/gp-pptx refuses a deck whose zip declares more
    than 512 MB (ZIP64 read).
23. **Unfinished video uploads have no cap.** Fixed: at most 10 and 10 GiB an organisation, swept when a part
    arrives too.
24. **Floods and throttle rows.** Fixed: an IPv6 address counts as its /64 wherever an address is counted (each
    platform's `clientAddress` gives it so: throttles, open sign-ins, an output's streams), spent rows are deleted,
    and the Worker limits `/exists` and the calendar feeds to 30 a minute per output or feed and address
    (`PUBLIC_LIMIT`, a rate-limiting binding in the wrangler configs; Node has none).
25. **Client-side only.** Fixed: `inflate` stops at 256 MB, and zip entry names lose separators, leading dots and
    control characters.

## Not settled

- Whether production has `SUPER_ADMINS` as a secret; it is not in `[vars]`, and without it the database mark rules.
- A member of any church may pair another church's waiting TV by guessing its four digits (throttled per user).

Settled with the fixes: `GP_DEV_PAIR` is ignored by a packaged app; a replayed OAuth refresh token revokes all of its
key's tokens; a Superadmin's import matches an existing account only by a confirmed address or a membership in the
organisation (so a second organisation's import makes a new account for one who never confirmed theirs).
