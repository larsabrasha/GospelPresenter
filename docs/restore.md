# Restoring an organisation from a backup (a plan, set aside)

Lars, 2026-12-20: a restore must bring an organisation back as it was, with its own id, its people and their ways in,
not move it as Importera does. This is the plan. What Lars decided, and what is open, is at the end.

**Set aside the same day (Lars, 2026-12-20: "Resten kan vi skippa").** Only the gap was closed: the backups and
Exportera hold the planning (format 10, below). Steps 1 to 5 are not built and not planned: no global rows in a
night, no encryption, no restore generation in sync, no restore command, no nightly restore test. Today's way back
stays `pnpm backup:zip` and Importera, a move into a new organisation (docs/cloudflare.md). The plan is kept as it was
written, for a day it is needed.

## What is wrong with today's backups

The nightly backup (docs/cloudflare.md, "Backups"; `apps/server/src/backup-r2.ts`) is shaped as the export zip
(docs/import-from-1x.md, "From 2.0 itself"), so the only way back is `pnpm backup:zip` and Importera. Tried on
2026-12-20 with prod's newest night in the Docker image (docs/self-hosting.md, "How it is built"): every row and file
came back, but as a move, not a restore.

- **The organisation gets a new id.** Importera writes into the organisation the importer is in. Every device knows
  the old id, so none syncs with the new one, and every saved TV, calendar link and kiosk points at the old one.
- **The people come back as invitations.** A night holds each user's name, address, role and Google ids, not their
  account: not the user's id, their passkeys, their sessions or their devices.
- **Nothing of the global database for the organisation is kept**: screens and their tokens, kiosks, calendar links
  and the public calendar, MCP keys, invitations, the audit log, bug reports.
- **The planning was not backed up (closed 2026-12-20).** A night held the import's 18 tables; nine synced ones were
  left out: `calendars`, `rooms`, `events`, `event_fields`, `event_rooms`, `event_versions`, `presentation_versions`,
  `calendar_subscriptions` and `subscribed_events`, so a backup lost every event, room and calendar, and Exportera the
  same. Format 10 of the export zip (`LEGACY_TABLES` in `packages/core/src/legacy.ts`) holds every synced table, and
  a test holds it to them; a night of format 9 or older imports with the planning empty. What stays out is not the
  church's: the device's own choices (`pinned_presentations`, `kept_bibles`, `video_files`), the server's record of
  what it has (`media_blobs`, `bible_blobs`, `bible_texts`, whose files and texts the night carries) and the sync
  tables. Prod's nights hold the planning from the first night after the deploy that brings format 10. Format 12 (2026-12-31) added the songs' translations,
  and format 14 (2027-01-02) the slideshows' and overlays', and a slideshow's seconds for each page.

The Docker image's own backup (`apps/server/src/backup-node.ts`) has none of these faults: it copies every database
file whole, and a restore is putting the files back (docs/self-hosting.md, "Backups"). The plan gives Cloudflare's
backup the same content, as rows, since a Durable Object's database cannot be copied as a file.

## The plan

**1. A night holds the whole organisation.** Every table of the organisation's database, every row, read through
`sqlite_master` rather than a list, so a table added later is backed up without anyone remembering to; left out only
the sync tables (`sync_change`, `sync_client`, `sync_mutation_result`), which describe the clients rather than the
church, and `_schema`, whose version goes in the night instead. Then the organisation's part of the global database:
its `orgs` row, its `memberships`, the `users` those name with their `user_logins` (Google ids and passkeys: a
passkey's public key, which is no secret), and the rows with its `org_id` in `watch_codes`, `kiosks`,
`calendar_feeds`, `public_calendars`, `mcp_keys`, `invitations`, `audit_log`, and `bug_reports` with their
`bug_report_messages`. Not `sessions` (Lars, 2026-12-20: after a restore everyone signs in again, so a session revoked
after the night cannot come back), and not the short-lived rows: sign-in and passkey flows, codes, throttles, play
tokens, OAuth codes, `retired_watch_codes`, and the temporary screens (`screens`, `screen_tokens`), which a TV pairs
again; a saved output is the organisation's `displays` row and comes back with it. Every secret a night holds is a
hash, as the server keeps it: a kiosk's, an MCP key's, a calendar link's, an invitation's. The watch codes and the
public calendar's token are addresses meant to be shown (a QR code on the screen, a link on the church's website),
kept as they are so that they still work after a restore. The night says both
schema versions. Its files are the ones `media_blobs` names, its Bible texts those `bible_blobs` names, each still kept
once by its hash. `pnpm backup:zip` keeps working: the export's tables are among the night's. The Docker image's
backup is unchanged.

**1b. A night is encrypted (Lars, 2026-12-20).** Whoever reads the bucket, the NAS's copy or a stolen disk must not
read the church's data: names, addresses, notes. So every night, file and Bible text the Worker writes to `BACKUPS`
is encrypted with [age](https://age-encryption.org) to public keys only, X25519 recipients in a Worker variable, which
is no secret: the Worker can write a backup and cannot read one. Two recipients, either of which decrypts: Lars's key
in his password manager and a second kept offline (on paper), since a lost key loses every backup. The private keys
never reach Cloudflare or the repository; `age-keygen` makes them. The library is `age-encryption` (typage, by age's
author, on `@noble` ciphers, as WebCrypto lacks ChaCha20-Poly1305), and `age -d` reads what it writes. Left in the
clear only what holds no personal data and must be read without the key: `index.json`, and beside each night the
hashes of the files and Bibles it names, so the bucket's thinning and the NAS's (`apps/server/backup-thin-nas.py`)
work without the key. Files keep the name of their content's hash, so each is still kept once; a hash tells only
whether a file someone already has is there. `pnpm backup:zip` and the restore take the private key's file. The
nights written before stay as they are until thinned away: in R2 within a year; the NAS keeps its monthly ones, so
those are encrypted there once with `age`, or removed. Not encrypted: the Docker image's own nights, on the same disk
as the data they copy. To verify first: that typage encrypts a stream, so a video larger than a Worker's 128 MB of
memory is copied in parts.

**2. Sync learns that its server went back in time.** A restored organisation has older rows than its devices, and a
lower `seq` than their cookies: a device would ask for changes after a number the server has not reached, get none,
and keep its newer copy. So the organisation's database gets a restore generation, and the sync scope a client's
cookie names (`scopeOf` in `packages/sync/src/server/engine.ts`) includes it: after a restore every client's next pull
is a reset, as after a change of schema, and its copy becomes the server's. Its unsent changes are pushed on top as
usual; what it had sent after the night is lost, as a restore means.

**3. A restore on the Node server, for Docker and the desktop host.** A command beside `backup`, run with the app
stopped: it takes a night from a folder (a copy of the bucket, as the NAS's, or the Docker image's own nights after
step 1), builds the organisation's database at the night's schema version, writes its rows, migrates it to the
server's version, writes the global rows and copies the files missing. It refuses a night newer than the server, and
an organisation that is already there unless told to replace it; replacing drops the organisation's own global rows
first. A user who is already on the server (one in two organisations) is kept as the server has them, and their
membership written; a Google id or passkey that belongs to another user on the server is left out and named.

**4. The nightly restore test on Lars's homelab.** The Docker image at an address of its own, holding a private key
of the backups (a third recipient of its own, so that it can be removed without the others): each night it restores
the newest night from the NAS's copy, replacing the one before, and checks that every table has the night's number of
rows and every file is there; a failure is reported. Passkeys do not work there (their RP ID is
`app.gospelpresenter.com`), Google sign-in does once its redirect address is added, and the rest is the church's as it
was. It is also where to read the data if Cloudflare is gone.

**5. A restore on Cloudflare.** The same as step 3 into a Durable Object and D1, through an internal route only a
script with the Worker's secret reaches, reading the night from the `BACKUPS` bucket. Before it, for a mistake of the
last 30 days with the account intact, the better restore is D1's Time Travel and the Durable Object's bookmarks
(docs/cloudflare.md, "Deploys and restores"), which go back to any minute; a route for the bookmarks is part of this
step.

Steps 1, 1b and 2 first, in one change: 1 and 1b fix the backups that are being made now, and 2 must be there before any
restore meets a device. Then 3 and 4, then 5.

## How it is tested

Unit tests on the Node adapter: a night of an organisation with rows in every table and global rows of every kind,
restored into an empty server, gives the same rows, the same ids and the same files; into a server with other
organisations and a shared user, keeps theirs; a night older than the schema is migrated, a newer one refused. A sync
test: a client synced before the restore gets a reset after it and ends as the server. An e2e test on the desktop host:
a device signed in before the restore is asked to sign in after it, and then shows the restored presentation. The
encryption: what the backup writes holds none of the night's names or addresses in the clear, decrypts with either
recipient's key and not with another, and a file larger than a part is encrypted in parts. Step 4 is its own test,
every night, on real data.

## Decided, and open

1. **No sessions** in the backup (Lars, 2026-12-20): everyone signs in again after a restore.
2. **No secret in the clear**, on disk or in a backup (Lars, 2026-12-20: a good principle anyway). A credential is
   hashed, as the server keeps it, and the backup is encrypted besides (step 1b). The live databases are not
   encrypted field by field: the server must read names and addresses to send and sign in, so the key would sit beside
   them in the Worker; Cloudflare encrypts D1, Durable Objects and R2 on its disks, and what guards against someone
   with the account is the account's own sign-in. Two credentials are still kept in the clear on disk: a temporary
   screen's id, its TV's only credential (`apps/server/src/screens.ts`), and the pairing QR's token, single-use for
   ten minutes; both are the key of their rows. Hashing them is a change of its own, outside this plan.
3. **The homelab's address**, for step 4, and whether it should also take over if Cloudflare is gone, which would need
   the devices pointed at it: today an address change is a new server to them (docs/phone-app.md). Open.
