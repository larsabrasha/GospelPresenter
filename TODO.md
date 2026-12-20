# TODO

Smaller things decided or wished for, not yet built. The larger steps are in docs/next-steps.md.

## Themes of our own (from Lars 2026-11-04; started 2026-11-04)

Two built-in themes, Mörkt and Ljust, and the organisation's own, made in an editor like the slideshows': fonts of
the app's four, colours, a picture behind, the texts' boxes and placement, capitals, an outline, and text made
smaller to fit (docs/themes.md). Not yet: a video behind, fonts of the church's own, one change for song and Bible
text at once.

## Export and import of an organisation (from Lars 2026-11-04; not started)

Organisationen has "Importera från version 1" alone today. As Apple keeps moving data in one place, a group Data
with two rows: Exportera organisationen… and Importera…, the import telling a 1.x export from a 2.0 one by itself so
no one chooses, and Fjärrstyrning left where it is (a setting, not data). There is no 2.0 export yet: it needs a
format of its own holding everything (songs, presentations, templates, Bibles, media, themes, overlays, outputs,
labels, users), an import that reads it beside the 1.x one (docs/import-from-1x.md), and, with the media, a zip
large enough that it is likely made and fetched in parts, as a video's upload is. Not decided: whether users and
their logins go with it, and whether an import into an organisation with data merges as the 1.x import does.

## Printing (from Lars 2026-11-05; not started)

Things should be printable. Not decided which: likely a presentation's running order (with times and who does
what), a song's text (for the band or the choir), and the CCLI report. A print stylesheet (`@media print`) per page
may be enough, with Skriv ut in the page's … menu; on a phone the share sheet prints. Ask Lars which pages first.

## Shortcuts in the admin dialog (from Lars 2026-10-31; not started)

The admin pages have no keys of their own yet. Keys that go straight to an admin page (Sånger, Bilder, Användare
and the rest) inside the dialog, and are listed in the keyboard help.

## Rotating and scaling in the slideshow editor (from Lars 2026-12-20; not started)

An element on a slideshow's page (a text, a picture, a shape, a line) turned by a handle, as Keynote's, and scaled.
Today it is moved and sized by react-moveable's handles (`apps/web/src/pages/custom-slides/EditorCanvas.tsx`), the
ratio kept for a picture alone, and no element has an angle: the page's format needs one, drawn by `CustomPageView`
on every output, and the guides and the nine points of Ordna must reckon with a turned box. Not decided: what
scaling is beyond sizing by the handles today (the ratio kept for every kind, ⇧ as Keynote's; or a text's size
growing with its box), whether Ordna gets the angle as a number, and whether a turn snaps to 15°.

## A background and a theme per item and per slide (from Lars 2026-12-20; not started)

An item in a running order, and a single slide of it (a song's verse, a Bible text's page, a picture), given a
background of its own, and another theme than the presentation's. Today the theme is the presentation's alone
(`theme_id` on presentations, chosen in its details, docs/themes.md), each kind's background from it; a slideshow's
page sets its own background already (docs/custom-slides.md). Lars hesitates over the background (2026-12-20): it
must not make the app complicated, and a slideshow of one's own already lets every slide be changed in every way, so
it may be left out or kept to choosing a theme. Not decided: whether a background of its own is a
colour and a picture as a theme's (a picture from the media library), or only a theme chosen; whether a slide's
choice is kept on the item's arrangement or apart from it, and what becomes of it when the arrangement or the song
changes; whether it is the presentation's alone or follows the song into the next one; and how the running order and
the live view show that an item or a slide looks other than the rest.

## MCP and a CLI (from Lars 2026-10-31; MCP's first round built 2026-11-25, the second 2026-11-26)

MCP is built as an experiment a Superadmin turns on per person, with 18 tools (docs/mcp.md): reading, making
presentations and changing their running order. Left of the current app's: `get_bible_books`, `get_bible_chapters`
and `search_bible` (`reorder_item_parts` and `remove_item_part` are an arrangement's in the new app). Next, as Lars
chose on 2026-11-26: songs (built 2026-12-08, `mcp-tools-songs.ts`) and media (the media library's files and own
slides into a presentation), then overviews (when a song was last sung) and the Bible's search; templates; OAuth for claude.ai's
connectors.

A CLI is new, as `cli/` in Lars's bygg app: the same operations from a terminal (and scripts), with the same API
keys. One set of operations behind both, so MCP and the CLI cannot drift apart. Not decided yet: its name and how it
is installed, whether it also uploads media (a video in parts, see below), and whether the keys page names it.

## Presentations in the phone's calendar (from Lars 2026-10-31; not started)

The current app's calendar subscription (spec 01 "Calendar subscription", "Calendar feed", AUTH-R14, AUTH-R15,
E19, AUTH-A17): a personal secret link `{base}/api/calendar/{token}.ics` (`gpcal_` + 43 characters, stored as its
hash, shown once, at most 10 per user, last fetched shown) that the iPhone's Calendar, Google Calendar or Outlook
subscribes to, with "Lägg till i kalender" as a `webcal://` link. The feed holds the organisation's presentations
from 30 days back, not templates or trashed ones, each with its name, place, time (an hour) or all day, its items
as lines with an icon, and a link to `/presentations/{id}`. The current app keeps the links on the profile page,
which the rewrite has not; Mina inställningar is the place. Time and place are in the feed from the start (Lars,
2026-10-31); the rewrite's presentations have both already. A phone's calendar fetches the link from wherever the
phone is, so the link must work over the internet, also for an organisation on a desktop host: see the next part.

## A phone works everywhere, on the church's network and over the internet (from Lars 2026-10-31; not started)

A phone (the calendar, the Capacitor app, a browser) works over the internet and on the church's network alike,
and the user never chooses between them or knows which it uses (Lars, 2026-10-31). Today an organisation lives
either on the cloud or on a desktop host (ADR 0007 (6), D8), and a desktop host is reached only on its network.

How (Lars, 2026-10-31): it stays as now, the desktop host hosts, and its state is mirrored in the cloud. A phone
controls through the cloud, or straight on the church's network; which is chosen by itself, the fastest and best:
most likely the church's network first when it answers, the cloud otherwise, and over again when that changes. The
mirror also gives the calendar one link that works everywhere. The cloud holds everything, the whole organisation
and its media (Lars, 2026-10-31): before the rewrite the cloud was all there was. The rewrite also lets a church run
on its own network only, with no cloud; it then goes without what the cloud gives (reaching it from anywhere,
sharing, users who sign in from home, the calendar link).

Decided (Lars, 2026-10-31), for the ADR to write before building:

- **The host off:** the cloud takes changes as usual, and the host syncs them in when it starts. They are
  mutations, so they merge as today; phones work while the host computer is off.
- **Control through the cloud:** the host keeps a connection out to the cloud, which relays control and the live
  state between phones and the host. No port is opened at the church; the same code on Node and Workers.
- **Signing in:** once, against the cloud. The session is good on the host too, which checks it without the
  internet since the sessions sync to it. Pairing by QR code stays for churches without the cloud and for TVs.
- **Finding the host and choosing the way:** nothing complicated for now (Lars). A page from the cloud over https
  may not call an `http` address on the church's network, so a browser goes through the cloud; the apps (the
  desktop app, the Capacitor app), which have no such rule, try the host on the church's network first and the
  cloud after. Later, if it is needed: Plex's model, a name per host under gospelpresenter.com pointing at its LAN
  address with a real certificate (Let's Encrypt through the cloud's DNS), so browsers can go the local way too;
  some routers refuse such names (DNS rebinding protection), and they need the internet to resolve.
- **How an app finds the host** (Lars, 2026-10-31): the cloud tells it. The host knows its LAN addresses (it works
  them out for the pairing QR code today) and sends them to the cloud over its connection out whenever they change;
  a signed-in app gets them, tries them, and keeps them for when the internet is down. mDNS (Bonjour) beside it:
  the host announces a Gospel Presenter service with its id on the network, so an app finds it with no internet
  and after the router gave the host a new address (Node libraries in the desktop app, a Zeroconf plugin in
  Capacitor; iOS needs the service declared and the local network permission). Many church networks block it
  (guest networks, Wi-Fi that keeps clients apart, VLANs), so it only adds to the list. Whichever way an address
  came, the app checks it reached the right host: the host answers with its id and proves it with something only
  it has (signing a challenge with its key), so another computer that got the old address is not taken for it.
  No local address answering quickly means the cloud; on a blocked network it is only a little slower.

A smaller step toward this, an idea (Lars, 2026-11-26; not decided): a desktop app signed in to the cloud also lets
the church's phones and screens in over its network, as one used without an account does (Enheter i nätverket, the
switch, pairing with a code), so live and remote control go on when the internet is down. The desktop app keeps the
cloud's data and the live state; the devices on the network would go through it, and it through the cloud. Open:
whose session a paired device gets, how its changes reach the cloud (through the desktop app's sync, as its own), and
whether it is more than the mirror above.

## Offline: what a device keeps that the server has not (from Lars 2026-10-31; not started)

On a phone people expect everything to happen on the server; that a device can hold something of its own is new
to most, and it confuses when something added seems never to reach the cloud (Lars, 2026-10-31). So:

- **Text changes** (songs, presentations and the rest) are saved on the device and synced as now, but while the
  device is offline a clear line says so: "Du är offline. Ändringar sparas när du är ansluten igen." (Lars), as
  Google Docs does; it goes when the device is back and its changes are synced. The sync icon's dot alone is too
  easy to miss.
- **Files are not limited, they are made clear** (Lars: "dumt att begränsa bara för att folk inte fattar"):
  pictures, audio and PDF slide decks can still be added offline on every device and wait there, as today
  (docs/media-and-files.md), and the offline line counts them ("2 bilder väntar på att laddas upp från den här
  enheten"). A waiting file is marked where it shows on its own device, and other devices, once the item has
  synced, show it as waiting for its upload from that device (by the device's name), not as missing. A browser
  tab that is closed with files still waiting asks first, as a page with unsaved changes does; what it holds stays
  in its storage and goes up the next time the app opens there. Video stays the exception, needing a connection
  on every device: up to 2 GB kept twice on the device is a real cost, not a matter of understanding. In the host's
  own window the server is on the same computer, so everything always works there.

## Video, and which files a device fetches (from Lars 2026-10-31; done 2026-10-31 but where files are kept, YouTube and WebM)

**Done (2026-10-31):** the video item end to end. A `videos` library row and a `video` item, with their mutators
(add, trash, restore, purge, add to a presentation) and ViewVideos/ManageVideos as for audio; the import from a new
Video tab in Lägg till (Ctrl/⌘+6), MP4 and MOV with H.264 or HEVC read from the file's `stsd` box, anything else
refused with a hint to export as MP4, length, size and a still from one load in a `<video>`, a hash in steps; the
upload in parts (R2 multipart, a file written at offsets on Node) that goes on from the last part, by itself within
the page and by picking the file again after it closed; streaming with Range and a short-lived token in the URL for
`<video src>`, `no-store` so the host keeps the file once; the editor's preview that streams when played; live, the
sound on the presenting window, the output window following it, the next video buffered when the item before goes
live, a paired screen streaming it muted from the state in its canvas (the still where it cannot play the codec),
and a public output showing the still. See docs/media-and-files.md ("Video"), docs/live.md ("Video on the outputs")
and the choices in docs/assumptions.md ("Video").

**Done too (2026-10-31, second pass):** `blobUrls` lets go of a URL 30 s after nothing shows it; Starta
presentation fetches that presentation's files at once and quietly, looking around fetches only thumbnails (tiles
show them where the full picture is not here), and what presenting fetched stays as cache; keeping a presentation
offline by its icon in the list and the editor (not kept, a filling ring, all here), its videos whole too, in OPFS,
replacing the ⋯ menu's choice and the "Offline" badge; "Spara kommande presentationer offline" under Mina
inställningar; "Lagring på den här enheten" with Sparat offline, the cache, its limit as a slider and "Rensa cache";
a Videor page among the admin pages; play, pause and seek of a video from remote control and the stage view. Lars's
answers of 2026-10-31: black pauses a live video and showing it again resumes it; a reloaded presenting window
resumes it where it was; the still is taken at 1 s or a tenth of the length.

**Not done yet:** where the files are kept, as a choice (later, as said below), YouTube, WebM. Open with Lars: whether
a video import can be queued offline (today it needs the server).

A video can be shown in a presentation, as an item of its own (as audio and pictures are). The picture goes to the
outputs; the sound plays on the presenting device, as an audio item's does (LIVE-R6), not on the outputs. It is
added from a new tab in Lägg till, and the files are kept as audio and pictures are today (a library row and a
media blob, docs/media-and-files.md). Only video from a file for now (Lars, 2026-10-31): showing a YouTube video
is often wanted, but not now.

Formats (Lars, 2026-10-31): MP4 and MOV with H.264 or HEVC; WebM later. HEVC from the start, since an iPhone films
HEVC by default ("Hög effektivitet"), and whether iOS converts to H.264 when a video is picked in a browser is not
checked. Nothing is converted, as with slide decks (PDF only). The import reads the codec from the file (`avc1`,
`avc3`, `hvc1` or `hev1` in the `stsd` box) and refuses anything else with a hint to export as MP4. A device that
cannot play a video (HEVC on Linux or an old browser; `MediaCapabilities` or `canPlayType` tell) says so in the
editor and live, and a paired screen that cannot shows the still. The same load in a `<video>` gives the length,
size and a still from the start (the thumbnail). The server trusts the file's signature, not the type the client
claims, as for pictures.

Size (Lars, 2026-10-31): at most 2 GB a video; mostly short clips, but they can be large. `PUT /api/media` takes 10
MiB in one request today, and one request on Cloudflare is at most 100 MB on the usual plans, so a video goes up in
parts: R2's multipart upload on Cloudflare (parts of at least 5 MiB), a file appended to on Node, and an upload that
was cut off goes on from the last part (Lars: good on a phone above all). A dropped network within the page goes on
by itself; after the page was closed (a phone locks the screen, the browser is left) the page no longer holds the
file, so it is picked again and goes on where it was, known by its hash; the phone does not keep a copy to resume
from, which would store the video twice there. A blob is named by its SHA-256, which `crypto.subtle.digest` makes
only from the whole file in memory, so a large video needs a hash made in steps.

A video takes much room, so the desktop host must keep it once: on disk by the server, never also in its window's
storage (Lars, 2026-10-31). The window already keeps no media ("The host's own window"), but three things in how it
gets media today do not fit video: `fetchMedia` reads the whole file into memory (the worker, then a Blob), where a
video should stream from the server (`/api/media/{hash}` has no Range support yet, and its token goes in a header a
`<video src>` cannot send); `/api/media` answers `private, max-age=31536000, immutable`, so Chromium's HTTP cache in
Electron's profile may keep a second copy on disk (not checked); and `blobUrls` in `db/queries.ts` never lets go.

Which files a device fetches, for every kind of file (Lars, 2026-10-31). Every client does the same, with no machine
set apart (the church's computer is a laptop that moves around, and the church's network is good). Looking around
the app fetches no heavy file: not the coming seven days ahead, and not on opening a presentation. Thumbnails stay
as now, and a video gets a small still the same way; the editor's preview of audio or a video streams from the
server when it is played and is not kept. Only presenting needs the files: Starta presentation fetches that
presentation's pictures, audio and slide deck pages at once, quietly, so a live slide change never waits (they are
small; the icon does not change for it). A video is not fetched: it streams from the server, and the start of it
buffers when the item before it goes live, so it starts at once. The whole video file is fetched only when someone
keeps the presentation offline (Lars, 2026-10-31: stream video, fetch the rest). Keeping a presentation offline is
a choice someone makes themselves; its state shows clearly on the presentation everywhere it appears (the start
page's list, the editor), not hidden in the ⋯ menu as now: an icon, as OneDrive's, Apple's cloud with an arrow
or Spotify's download button, that says not kept, fetching (with progress) or all here, and starts keeping it
offline. This replaces the "ahead of time" and "on demand" rules of docs/media-and-files.md ("Which files a device
keeps") and the ⋯ menu's "Tillgänglig offline på den här enheten" and the list's "Offline" badge. What presenting
fetched may stay after Avsluta as a cache (Lars): within the limit, the oldest dropped first, as files nothing needs
are now; it does not make the presentation "kept offline". A video in the cache counts in its limit as any file
does.

Video on the outputs (Lars, 2026-10-31): the output window, on the presenting computer, plays it. A paired screen
plays it too, streamed by itself and muted: the live pointer the screens already get carries the playback state
(which video, playing or not, the position and the moment it was at), and the screen works out where to be and
seeks when it drifts more than a fraction of a second. A public output (the phones in the pews) shows a still of
the video only: a hundred phones streaming it would cost their data and the server, and the sound is in the room
anyway; video there can come later with the same state.

One choice per device under Mina inställningar (Lars, 2026-10-31), off at first, as the theme is: "Spara kommande
presentationer offline", with "Presentationer de närmaste sju dagarna hämtas till den här enheten, även video."
under it. Switched on, every presentation dated from today to seven days ahead is kept offline on this device,
video included, as if each had been chosen by hand, and their icons show it. Once a date has passed, its files
are ordinary cache again. Any device may switch it on (the church's computer would), so no machine is set apart in
the code; seven days rather than today, so a large video is already there on Sunday morning if the computer was on
during the week.

Old presentations never pile up: once a date has passed, its files are cache, and the cache has a limit, the oldest
dropped first. Only what someone kept offline by hand stays until they undo it. So Mina inställningar gets a part
"Lagring på den här enheten" (Lars, 2026-10-31), as Spotify's and the iPhone's storage pages: how much the app uses
here, "Sparat offline" (each presentation with its date and size, and a button to stop keeping it), and "Cache" (its
size, and "Rensa cache"). Never cleared by it: files waiting to be uploaded, those of a presentation shown now, and
the thumbnails the library needs offline. A file is kept once however many presentations use it (a blob is named
by its hash), so the total counts it once, and a presentation's size there counts the files it shares with others
too. The cache limit is a choice there, not fixed (Lars): it is 2 GiB today
(MEDIA-R14, `DEFAULT_MEDIA_POLICY.budget` in `packages/sync/src/client/media.ts`, already a parameter). It is a
slider whose range follows the disk (Lars): in the desktop app the disk's size and free room (Node's `fs.statfs`);
in a browser only the share the browser grants (`navigator.storage.estimate()`), as a page cannot see the disk.
What is kept offline (by hand, or by the choice for the coming presentations) is outside the limit, and neither the
limit nor "Rensa cache" ever drops it (Lars, 2026-10-31), as Spotify's downloads and OneDrive's "Behåll alltid på
den här enheten": what someone chose is never dropped on its own; it is bounded by the disk only, and the storage
part shows its size. A desktop host's own window keeps no files, so there the
part says so or is hidden.

Later, not with the rest (Lars, 2026-10-31): where the files are kept as a choice, for another disk or folder; only
in the desktop app, as a browser decides that itself. Today everything of the desktop app (its window's storage,
and on a host the server's database and `media` folder) is under Electron's `userData`, which only `GP_DATA_DIR`
moves (`apps/desktop/src/main.ts:30`). A choice in the app would keep the folder in a small file outside it, move
what is there, and restart. On a host it is the server's data, every video of the organisation, so that is where
another disk matters most.

## Code review, second list (from Lars 2026-10-30; not done)

One at a time, with a test that shows the fault first where one can; do not commit; show the diff and what is
verified, and run `pnpm check:quick`. The first list (1-5: AutoSave's queued save, StageView's Enter/Space and
modifiers, SongEditor's skipped name or year, a refused arrangement write) is done (8650cee, 630db3c, 0cbe8d8,
8d00f1f, 654c9ff, c6c811b).
6. `apps/web/vite.config.ts:51`: GP_COMMIT is baked into the build, but turbo caches `build` on the sources only:
   a cached dist shows an old commit on the sign-in page, and a rebuild after a new HEAD gives a new service
   worker hash, so every device fetches the app again. Proposed: the version from the server at run time, so a
   commit alone does not change the build (rather than the commit in turbo's `env`, which rebuilds every commit).
   _Done 2026-10-30; Lars chose: a build takes the commit only from `GP_COMMIT` (in turbo's
   `env`), for a release build to set; local and e2e builds show no version; the dev server still asks git._
7. `apps/desktop/e2e/apps.ts:14`: `testPort` uses `TEST_PARALLEL_INDEX % 10`; with more than 10 workers two
   share a port range and may collide (EADDRINUSE). Make the ranges unique per worker, or cap the workers.
   _Done 2026-10-30: `e2e/ports.ts`, 29 ranges of 1 000 below macOS's ephemeral ports, and at most
   29 workers (`test/ports.test.ts`)._
8. `.claude/hooks/check-app.mjs` (then `check-rewrite.mjs`): the Stop hook runs `pnpm check:quick` every turn while rewrite/ had
   uncommitted changes, also when the turn changed nothing. Run it only when the turn changed files under
   rewrite/ (compare with a state saved when the turn began). Start here: it costs a minute every turn.
   _Done 2026-10-30, not committed: `check-rewrite.mjs turn-start` (UserPromptSubmit) saves a fingerprint._
9. `apps/web/src/db/queries.ts:224`: Bible texts the device does not keep stay in the Map `texts` for good; the
   memory grows per translation. Keep a few (the last two or three translations).
   _Done 2026-10-30: the last three used, stored or not (`test/bibleBooks.test.ts`)._
10. `apps/server/src/live-hub.ts`: `showing()`/`shown()` read live_bindings and live_sessions two or three times
   a call and parse JSON again per picture request; use the row already read. Only if it stays simple.
   _Done 2026-10-30: `slideOf`/`canvasOf` take the row; a picture request reads the binding and
   the session once and parses once (was twice each). No new test: it changes no behaviour._

## Performance (decided with Lars 2026-10-29; done 2026-10-30)

Measured before and after, normal and with the CPU slowed 4×, with limits in `e2e/performance.spec.ts`; the
numbers and what changed are in [Performance](docs/performance.md). Decided with Lars on 2026-10-30: no snapshot
for the host window's start (0.7 s once per start is fine); the server pokes the first change at once (SYNC-R38).

## The small differences from the current app

Lars wants every small difference between the rewrite and the Blazor app (now the tag `v1-final`) fixed (2026-10-29),
such as dropping files. Next, in a session of its own: go through the current app page by page and dialog by
dialog (behaviour, dragging and the keyboard, texts, look; the `old-app-compare` skill), and write the
differences here as a checklist per page, each marked small, medium or large. No code in that session, and no
decision on behaviour without asking Lars. Then one session per item, or per page.

Start from [Not done yet](docs/not-done-yet.md) and [Look](docs/look.md), but check them against the current app.
Known already: dropping files onto the add dialog and the overlay page; an overlay saving 500 ms after typing
with "Sparad"; the 500 ms fade of the black screen; Idag/Kommande and "last changed" order on the start page;
the `n` shortcut and the keyboard in the template picker; the templates page ordered by last changed; event
time, place and description; multi-select removal; the keyboard help dialog; the song editor inside the add
dialog; the clash warning of D18; `?stage=true` in the remote link; a saved screen whose session ended showing
its name rather than black. Larger, and not small differences: the labels page, song history, CCLI, profiles.
_Done 2026-10-30: the song editor inside the add dialog, also for a new song (docs/assumptions.md)._
_Done 2026-10-29: the keyboard help dialog (`?`, docs/look.md; `?` in the add dialog lists its keys, where the
old app did nothing, PRES-A10: to confirm), the clash warning of D18 (only for the one still typing, docs/look.md),
the 500 ms fade of the black screen, `?stage=true` (the link a phone gets is unchanged, as the old dialog's; the
address takes it), and a saved screen whose session ended drawing black._

### The inventory (2026-10-29)

From reading the code of both apps, page by page; S small (under an hour), M medium (hours), L large (a day,
or a model or sync change). **ask**: Lars decides before it is built. Old paths are under
`GospelPresenter/GospelPresenter.Shared/` at `v1-final`, its Swedish texts in
`Resources/Localization/SharedResource.sv.resx`. The known items above are not repeated. Left out as
deliberate (docs, spec decisions or code comments): the song editor as a page, PDF-only
slides, D13, D15 (the dialog never closes), D17, D24 (Bibles and templates for admins), the popup instead of
the Presentation API, the remote link's path, the overlay picture from Bilder, the host's Enheter page, the invite as `#token`, passkeys, the Församlingen page.

**Lars's answers (2026-10-29).** These settle the **ask** marks they touch; the rest are still open.
- Texts and look follow the old app as they are, with no question per text: "Radera", "Nu visas", "Avsluta
  presentation", "Sök...", Skärmar by when created, and so on.
- What the new app has and the old lacks stays: the search in Bilder and Ljud, the "Offline" badge, the device
  name in "Visas just nu", e-mail and invite state on a user's row, the import toast, the organisation in the
  account menu.
- Keys follow ProPresenter, not the old app: ↑ ↓ change item anywhere on the editor and the live page (not only
  with focus in the list); ← → and Space step slides live. The start page's list and the Bible pickers get
  arrows, Home and End with focus in the list. Then a session of its own: good shortcuts with ProPresenter as
  the starting point (letters to jump to a song's parts, such as C for chorus; `b` for blank would move).
- An image item holds several pictures, as in the old app (Bilder picks several, the editor reorders and
  removes them). L
- Audio keeps playing while you look at other items, and stops when another slide is shown live, or on
  Avsluta.
- The stage view controls everything, so you never have to leave it; an audio item shows itself properly there
  with its controls.
- One output window is enough: no "Lägg till utgång" menu, no several windows.
- Avsluta closes the output window, as in the old app (look.md's "as before" is wrong and is fixed with it).
- The conflict toasts come back, those that fit the new sync. M–L
- A user detail page as in the old app: name, e-mail, role, logins, invite, delete. L
- The editor selects the live item on open, or else the last selected; a red pulsing live dot on its row; a
  toast "Presentationen har uppdaterats" when another session changes it.
- The start page shows 20 at a time with "Visa fler"; the trash link only when there are presentations; a live
  row opens the presentation, presenting; taking a screen from another session still asks.
- A Bible start verse alone stays one verse, as now.
- The desktop updater ("Starta om för att uppdatera") waits for the packaging of the desktop app.

- Skärmar shows each section only when the host can (`PairedDisplays`, `PublicOutput`), as in the old app.
- Töm empties the trash in one change, not one per entry.
- Spara som mall waits for the write, as now (a local write is too quick to notice).
- The add dialog's song list is not virtualised (measured, then decided 2026-10-30).

- Skapa on Sånger stays visible always, as now.
- The add dialog's footer shows always, as now. Only Ctrl/⌘+Enter adds; Shift+Enter goes (the dialog no longer
  closes, so one key is enough), and plain Enter stays inert, since a new user may press it to search. The tip
  becomes "Ctrl+Enter lägger till…" (⌘ on a Mac). Spec D15 changes with it.
- The Bible tab keeps its preview.
- Unhandled errors: "Ett oväntat fel har inträffat." with Ladda om, as in the old app; the raw text only in the
  console.
- An audio item in the stage view: its name as title, the big box shows the audio icon with the player (play and
  pause, seek bar, times, Tona ut), and the strip and Nästa show as usual, so you can go on from there.

**A bug, fixed.** Ta över (`live.takeOverText`) had its names swapped: the old text is `"{presentation}" sänder
till "{output}"` (LivePanel.razor:483).

**Shell, top bar** (Layout/MainLayout.razor, Components/SyncStatusIndicator.razor → `Shell.tsx`)
- [x] The sync icon is a button, a click syncs now; new: a plain div. S
- [x] A spinner after 1.5 s of syncing; new: none, and `useDbStatus` has no syncing state. M _`DbStatus.syncing`,
  from `SyncClient.busy`/`onBusy`._
- [x] Tooltip "Synkad / Synkar… / Offline / Logga in igen för att synka / Synkfel · N ändringar väntar · Synka nu";
  new: "Ansluten"/"Offline", no "Synka nu". S _"Logga in igen för att synka" also for an unpaired device (the
  strip under the bar says "Anslut igen"); "Synkfel" when the server wants a newer app. A failed sync over the
  network reads "Offline", as there is no other error state._
- [x] The pending dot at `-top-0.5 -right-0.5`, hidden while spinning; new: `top-0.5 right-0.5`. S
- [x] Five conflict toasts (merged, output code replaced, song version saved, server version kept, change
  rejected); new: one yellow line with the server's raw error code. M–L, **ask** _Only "En ändring kunde inte
  synkas.", as a warning toast (the old app showed it with the green tick), once per refused change; the yellow
  line is gone. The rest have no counterpart: the server reruns each change on its rows, so offline edits always
  merge and nothing is worth a "merged" toast; there are no song versions; a taken output code is refused
  (`code-taken`), not replaced. The nearest to "server version kept" is a change to a presentation purged
  elsewhere, refused as `not-found`, but a refusal does not say which row was missing, so it gets the generic
  text. Lars, 2026-10-30: the generic text is enough._
- [ ] "Starta om för att uppdatera" (UpdateAvailableIndicator.razor), hidden while presenting; new: none. L, **ask**
  (needs an updater in Electron)
- [x] Unhandled errors: a yellow bar at the bottom, "Ett oväntat fel har inträffat." with Ladda om; new: the raw
  text in the top bar, no reload. S, **ask**
- [x] The account menu adds the organisation as a third line, and the button has a tooltip; old: neither. S, **ask**
  _Kept: Lars's answer keeps what the new app adds (the organisation in the account menu)._

**Dialogs, menus, buttons, toasts** (Dialog.razor, Modal.razor, Dropdown.razor, AppButton.razor,
ToastContainer.razor, utils.js → `ui/`)
- [x] A click on the backdrop closes a dialog (utils.js:270); new: nothing. S
- [x] Focus is trapped (native `showModal`); new: Tab leaves the dialog. S–M
- [ ] Dialogs fade out in 200 ms; new: gone at once. S _Not done: a close that waits 200 ms undoes the page opening the dialog again meanwhile; dialogs fade in only._
- [x] Delete confirmations: title "Radera", the name in bold, "Raderar..." while working
  (ConfirmDeleteDialog.razor); new: a title per page, no bold, no busy text. Every page that deletes. S
- [x] A dropdown flips up or shrinks when it does not fit (utils.js:563); new: always down, always `right-0`. M
- [x] One toast at a time, 3 s, 200 ms fade out; new: stacked, 4 s, no fade. S
- [ ] Cancel and Danger buttons have no disabled style in the old app; new: every pill dims. S _Left as is: a disabled Avbryt or Radera that does not look disabled reads as a bug._
- [x] "Laddar..." while a list loads (start page, Bilder, Ljud, Overlays, Mallar, Skärmar, Användare, Papperskorg, _Done on the start page, Mallar, Bilder ("Laddar bilder..."), Ljud ("Laddar ljudfiler..."), Overlays and one overlay, Skärmar, Användare, Papperskorg and a song; in the add dialog Bilder and Ljud, as the old tabs (Sånger and Bibeltexter show none there either). Not in e2e: the text shows only until the local read answers._
  the add dialog's tabs, a song); new: nothing. S
- [x] The keyboard rules of utils.js:1269 (no auto-repeat, not during IME, in a text field only Ctrl/Cmd keys and _Built as `ui/shortcuts.ts` (`usePageKeys`), used by the start page and the editor._
  Esc, Cmd = Ctrl) as one shared mechanism; needed with `n` and `?`. M

**Start page** (Components/Dashboard.razor, PresentationRow.razor → `pages/Presentations.tsx`)
- [x] ↑ ↓ Home End move through the whole list, one tab stop (roving tabindex); new: every row a tab stop, no
  arrows. M
- [x] "Visa fler", 20 at a time; new: all. S, **ask** (local data)
- [x] Skapa's tooltip "Skapa (N)". S
- [x] A live row links to the editor; new: to the live page. S, **ask**
- [x] The date tooltip has no year in Kommande; new: always a year. S
- [x] "Visas just nu": sorted by name, "Aktiv presentation" when the name is unknown, no Ta kontroll without an
  id; new: server order, no fallback, and an extra line with the device name. S, **ask** (device name)
- [x] The trash link only when there are presentations; new: always (a comment says on purpose). **ask**
- [x] New: a grey "Offline" badge on kept presentations; old: none. **ask**
- [x] The template picker's close button: `top-4 right-4 size-8`, no background, X `size-5`. S

**Create and details dialogs** (PresentationDetailsDialog.razor, TemplateDetailsDialog.razor, NameDialog.razor)
- [x] `max-w-2xl`, `space-y-3`, no close button; new: `max-w-md`, `space-y-4`, a close button. S
- [x] Name with a hidden label (placeholder "Namn"); new: a floating label. S
- [x] Date as a grey pill with a calendar icon on one row with time and place; new: a full-width floating
  field. Goes with the known time and place. S
- [x] Tema: label above, `SimpleSelect w-fit`; new: a full-width floating select. S
- [x] "Skapar..." on the button while saving (presentations, songs, overlays, templates); new: only disabled. S
- [x] Enter submits only from the name field, and only when it is not empty; new: from any field. S
- [x] Mallar's create dialog: day, time and place as plain selects and inputs; new: floating fields. S
- [x] Spara som mall closes at once; new: waits for the write. New also selects the name on focus. S, **ask**

**Presentation editor** (Pages/Presentation.razor, Sidebar.razor, PresentationHeader.razor, SlideGrid.razor →
`pages/presentation-editor/`)
- [x] ↑ ↓ act only with focus in the list, focus follows the selection, Home End, one tab stop; new: ↑ ↓ on the
  whole page (outside text fields), so ↓ in the right pane changes item. S, **ask**
- [x] The selected row scrolls into view and the right pane scrolls to the top on select. S
- [x] Arrow keys also close the phone menu. S
- [x] On open, the item shown live is selected, or else the last selected; new: none. S, **ask**
- [x] A toast "Presentationen har uppdaterats" when another session changes it; new: silent. S, **ask**
- [x] A red pulsing live dot on the row being shown (and its 8 px slot); new: none. S, **ask**
- [x] Row icon `size-3` with `space-x-3`; new: `size-4`, `gap-3`. The ⋯ menu `w-56`; new `w-64`. S
- [x] The date line shows "2026-11-01 10:00" with `mb-3`; new: "lör 1 nov. 2026". S, **ask**
- [x] Not found: "Presentationen hittades inte" in the sidebar, the page stays; new: a line over the page. S
- [x] The title is clickable only from `lg`; tooltip "Byt namn" (new: "Byt namn på programpunkten"); "Redigera"
  stays while renaming. S
- [x] Below `lg` the title floats over the grid with a gradient (`h-20`, `pt-16` on the grid). M
- [x] Starta presentation is hidden while this session presents, and has a title. S, **ask**
- [x] Nothing selected: a random quote or Bible verse (37 of them); new: "Välj en programpunkt i listan.". S
- [x] The empty text names images, audio and PowerPoint, with **Lägg till** in bold. S
- [x] Slides in the editor show no credits; new: credits. S
- [x] One column below 768 px, three to 1024; new: two from 640. S
- [x] An image item holds several pictures: Redigera/Klar to reorder, remove one ("Vill du ta bort den här _Redigera lays the pictures one under the other while it is on: the drag reorders a column._
  bilden?"), "Lägg till bilder"; removing the last removes the item. New: one picture per item. L, **ask**
- [x] The delete confirmation `max-w-sm` with a bold title. S

**Audio** (AudioPlayer.razor, utils.js:943 → `pages/live/AudioPlayer.tsx`, `audio.ts`)
- [x] Its own player: round play/pause, a thin sky seek bar with a knob on hover, "0:00" left and the length
  right, Tona ut always clickable with a spinner; new: `<audio controls>` in the editor, `input type=range` and
  "0:00 / –:––" live. M
- [x] Audio keeps playing when you change item, and after Avsluta; new: stops on both. M, **ask** _The live audio plays on until Avsluta; the editor's preview, which is not live, stops when the item is left._

**Add dialog** (AddItem/AddItemModal.razor → `AddItemDialog.tsx`)
- [x] Tabs are hidden, not unmounted: search, selection and scroll survive a tab change; new: reset. M
- [x] Tab tooltips "Sånger (Ctrl+1)" / "⌘1". S
- [x] Ctrl/⌘+1–5 work wherever focus is, and block the page's `a` and Delete behind the dialog. S
- [x] The search field gets focus only from 768 px, so phones get no keyboard; new: always. S 
- [x] A guard against double adds (double click, held Enter); new: none in Sånger, Bibeltexter, Bilder, Ljud. S

**Add dialog, Sånger** (Song/SongTab.razor → `SongTab.tsx`)
- [x] Empty library: "Hantera sånger" next to Skapa, centred over the whole tab, no preview. S
- [x] Clearing the search selects the first song; the arrows scroll the row into view; a new search scrolls both
  panes to the top. S
- [x] The list is virtualised (`Virtualize`, 56 px). M, **ask** _Not virtualised: measured with 3 000 hymn-sized
  songs (`e2e/performance.spec.ts`), a keystroke took about 400 ms, nearly all of it search preparing every
  song's text again. Search now keeps that per song (`searchSongs`, and `searchableSongs` gives an unchanged song
  as the same object), and the tab prepares it in steps on load. Now, from keystroke to the list laid out: the
  first letter (all 3 000 hit) about 105 ms, the next letters 20–35 ms, back to one letter 75 ms, cleared 65–80 ms;
  a scroll step 5 ms. With the CPU 4× slower: 80–150 ms per letter, but 260–420 ms where the whole list is
  drawn (one letter, cleared): that is where virtualising would help. Lars, 2026-10-30: not virtualised._
- [x] The preview highlights the search terms in title, author and slide text. S–M _The slide text through
  `SlideView`'s `highlight`, only in the add dialog's preview (not the phone sheet, as in the old app)._
- [x] The footer only when a song is selected (D15 shows the tip always). **ask**

**Add dialog, Bibeltexter** (Bible/*.razor → `pages/BibleTab.tsx`)
- [x] Book, chapter and verse pickers: roving tabindex, arrows (chapters a grid), Home End. M
- [x] Verses listed with their whole text (`px-3 py-2`, number in sky); new: number buttons only. M
- [x] The whole chosen range is marked, across chapters; new: only the last verse. S
- [x] The book name in the crumbs reopens "Välj bok"; an orange "_" placeholder ("Joh 3 : _", "3:16 — 3 : _"). S
- [x] Search and the translation select hide while browsing; the select shows the name, not the abbreviation. S
- [x] Start and end verse are both needed (click a verse twice for one); new: the start alone. S, **ask**
- [x] The book picker has `mt-4` and its own scroll box. S
- [x] No preview in the old tab. look.md keeps the new one; listed only to confirm. **ask**

**Add dialog, Bilder and Ljud** (Image/ImageTab.razor, Audio/AudioTab.razor)
- [x] Bilder: several pictures selected (click toggles) become one item "N bilder", toast "{0} bilder har lagts
  till"; new: one picture. Goes with the editor's image item. L, **ask**
- [x] Importera inside the tab, "eller släpp filerna här", "Importerar {0} av {1}...", the failure line. M, **ask**
- [x] A ⋯ menu per picture or file with Radera (to the trash, with a toast). S–M
- [x] Bilder: arrows in the grid, Ctrl/Shift+Enter adds; new: no keys at all. S (Enter), M (arrows)
- [x] Ljud: select a row (sky check, `ring-sky-500 bg-sky-50`), add with "Lägg till <namn>" in the footer, arrows,
  Home End, Enter, Ctrl/Shift+Enter; new: a "+ Lägg till" per row, no keys. M
- [x] Texts: "Inga bilder än", "Inga ljudfiler än", "Lade till {0}". S
- [x] New has a search field in both; old has none. **ask**

**Dropping files** (DropZone.razor, utils.js:1355 → `ui/DropZone.tsx`)
- [x] The frame only when the drag holds files; new: also for dragged text. S
- [x] A file dropped outside a zone does not navigate away from the app. S
- [x] Filter by `accept`, one file for a single target, toast "Den filtypen kan inte användas här". S
- [x] Default label "Släpp filerna här"; `dropEffect = copy`; no frame when disabled. S

**Songs and the song editor** (Pages/Admin/Songs.razor, SongEditor.razor and its parts → `Songs.tsx`, `SongEditor.tsx`)
- [x] Skapa only when the list has hits (new: always, on purpose while import is missing). **ask**
- [x] `maxlength` on every field (AppConstraints); Year a number field with min and max. S
- [x] "Lägg till del" scrolls to the new part. S
- [x] A missing song redirects to the list; new: "Sången finns inte.". S, **ask**
- [x] An empty part's chip is an empty pill; new: "...". S

**Live panel and outputs** (LivePanel.razor → `pages/live/LivePanel.tsx`, `OutputsPanel.tsx`)
- [x] "Nu visas"; new "Visas nu" (assumptions.md uses the new one). S, **ask**
- [x] "Avsluta presentation" with a title, outside the scroll area so it always shows; new: "Avsluta", inside. S
- [x] An overlay row has its title as tooltip. S
- [x] "Ta över" with an unknown name has its own text (TakeOverMessageUnknown); new can show `""`. S
- [x] Order: Extern skärm, saved screens, public outputs, windows, temporary screens; new: mixed. S
- [x] A public output has a QR icon. A saved screen offline: struck-out icon in neutral-300, no switch; new: a
  disabled switch and "Offline". S
- [x] A saved screen used by another session is taken without asking; new asks. S, **ask**
- [x] "Lägg till utgång" menu with Fönster and Anslut tillfällig skärm; several windows "Fönster (n)" each with ✕;
  new: one window. M, **ask**
- [x] ✕ on a temporary screen: "Koppla från". S
- [x] Wake lock while presenting. S

**Live page** (the editor presenting, `pages/presentation-editor/PresentationEditor.tsx`; was its own page until 2026-10-30)
- [x] The old page has no global step keys: arrows move focus between slides, Enter shows one; new: → ↓ PageDown
  Space and ← ↑ PageUp step across items, `b` blanks. **ask** (keep the new keys?)
- [x] A reload while presenting goes on presenting, as the old app (its tab's `session-id` in sessionStorage); only
  Avsluta presentation stops it. Lars confirmed 2026-10-31; tested in `e2e/editor.spec.ts`.

**Output window** (Pages/Live.razor → `pages/Output.tsx`)
- [x] A click asks for full screen; wake lock; the title from `?title`. S
- [x] Avsluta closes the window (utils.js:331); new: black. look.md says "as before", which the old code
  contradicts. S, **ask**

**Stage view** (StageView.razor → `pages/StageView.tsx`)
- [x] An audio item: its name as title, the icon and "Ljud spelas" over the picture, Rensa, Nästa and the strip
  hidden, the audio not started; new: plays it but keeps the previous item's title, strip and Nästa. M, **ask**
- [x] When blank, Nästa still shows the next slide and the strip marks the part (`ring-2 ring-sky-400`); new
  says "Inget mer i den här programpunkten", which is wrong then. S
- [x] Nästa with nothing next is an empty box; new: a text. S
- [x] "Välj" as the picker's title; tooltips "Visa/dölj overlays", "Byt", "Rensa". S
- [x] A click on the dark backdrop closes a sheet; keys step even with a sheet open. S
- [x] The strip scrolls smoothly; the wake lock is taken again when the page shows; an item without slides
  still goes live at part 0. S

**Paired and public screens** (Display.razor, PublicWatchPage.razor → `Display.tsx`, `Watch.tsx`)
- [x] A temporary screen with `?name=` shows the name above the code; `webkitRequestFullscreen` fallback. S
- [x] `/watch`: `theme-color #000`, Apple web-app metas, black `html`/`body`; Bible text without
  `whitespace-pre-wrap`. S _The output and tiles' Bible text lost its `pre-wrap` too, as BibleTextSlide.razor._

**Remote control** (Presentation.razor remote part → `RemoteLive.tsx`, `RemotePanel.tsx`)
- [x] The hint under the button when the presenting computer is gone ("Om datorn inte kommer tillbaka…"), and
  that state checked before "inte aktiverad". S
- [x] Status text colours swapped; session picker Primary Filled; "inte bekräftat" as a warning toast. S

**Bilder, Ljud, Biblar** (Pages/Admin/Images.razor, Audios.razor, Bibles.razor)
- [x] ⋯ menu "Radera"; new "Ta bort". Search "Sök..."; new "Sök". S _"Radera" was there already; "Sök..." is the placeholder, the field's name stays "Sök"._
- [x] New adds a toast "{n} bild(er) importerade"; old has none. S, **ask** _Kept by Lars's answer._
- [x] The drop zone has no `min-h-[60vh]` in the old app. S
- [x] Ljud: a too long file name gives an image error text (`images.failedName`, `images.failedOther`). S
- [x] Biblar: `<code>.zip</code>`; verse count "31102" (new "31 102"); delete title "Radera"; order undefined in
  the old app, new by name. S _"Radera" was there already; the order by name is kept by Lars's answer. The count without a space is in the import message too; e2e's sample Bible has 15 verses, so the space is not tested._

**Overlays** (Pages/Admin/Overlays.razor, OverlayDetail.razor)
- [x] The create field is "Namn"; new "Titel". The list shows the whole text cut short; new: the first line. S
- [x] Unknown id goes back to the list; new: "Overlayen finns inte.". A delete shows no toast. S, **ask**
- [x] Known: saving 500 ms after typing with "Sparad" (OverlayEditor.razor), and a picture dropped on the picture's
  area. S _The dropped picture is imported into Bilder and chosen, as the picture comes from Bilder; a choice from the
  picker or "Ta bort bild" shows "Sparad" too._

**Mallar** (Pages/Admin/Templates.razor)
- [x] The trash button is Neutral (grey background); new `cancel`. S

**Skärmar** (Pages/Admin/Displays.razor → `Displays.tsx`)
- [x] Ordered by when created; new by name. S
- [x] The explanations only inside the empty card, other words; new: always above the card. S, **ask**
- [x] The add button "Lägg till"; new "Skapa". Row delete "Radera"; new "Ta bort". S _The screen dialog is "Lägg till skärm" with "Lägg till", as the old one; the rest was there already._
- [ ] Each section only when the host can (`PairedDisplays`, `PublicOutput`). M, **ask** _Open: the new app has no
  knowledge of what a host can (no capabilities in the web app, the server or `/api/auth/state`); every host now
  serves both screens and `/watch`. Needs the host to say so, and the outputs panel to use it too._

**Användare** (Pages/Admin/Users.razor, UserDetail.razor → `Users.tsx`)
- [x] Name and e-mail of an existing user cannot be changed in the new app. L, **ask** _The user page
  (`/admin/users/{id}`, `pages/UserDetail.tsx`) as UserDetail.razor: name and e-mail, role, logins, invite, Radera
  användare; the rows link to it, and the role select and buttons moved there from the row. Left out: the profile
  picture with cropping (profiles are a later piece). The invite link shows only right after Skapa (AUTH-R13);
  creating a user still shows the link dialog rather than opening the page. Lars, 2026-10-30: an admin removing
  a superadmin's logins keeps the old app's rule._
- [x] All three role texts with bold labels, and other words; new: only the chosen role's. S, **ask** _Superadmin's only for a SuperAdmin, as the old one._
- [x] The empty text "Lägg till användare i din organisation…". "E-postadressen används redan…" checked
  before creating. S _The server refuses a taken address before it creates anyone; that and "Ogiltig e-postadress"
  now show under the e-mail field, as the old ones._
- [x] New shows e-mail, invite state and "Du kan inte ändra din egen roll" on the row. **ask** (keep?) _E-mail and invite state kept by Lars's answer; "Du kan inte ändra din egen roll" moved to the user page with the role, as the old one._

**Papperskorg** (Pages/Trash.razor)
- [x] "Radera permanent" with "Raderar..."; new "Radera". S
- [x] Permanent delete texts for a presentation and a picture differ. S, **ask** _They are the old ones already (Trash.ConfirmPurge.*)._
- [x] Återställ locks only its own row; new: all. S _Radera permanent and Töm no longer wait on it either, as the old page. Not in e2e: a local restore is too quick to see._
- [x] Töm is one call; new: one mutation per entry. M, **ask**

**Mina inställningar, Setup, Inbjudan, Logga in**
- [x] Settings: "Om" with the app version. S (moved to Om Gospel Presenter in the admin menu, 2026-10-31)
- [x] Setup: the description ends in a list of three; other help text under the code; one error at a time and
  "Installationskoden måste fyllas i.". S, **ask** _The line on how the superuser signs in stays under the list. A wrong
  code says "Installationskoden är inte korrekt.", as the old one._
- [x] Invite: "Välj hur du vill logga in", the first way with the rest behind "Fler alternativ", the
  organisation line only when known. S, **ask** _"Välj hur du vill logga in" replaces the longer text on passkeys and Google._
- [x] Sign-in: `pt-16` above the version; new `pt-12`. S

**Seen in the pictures** (`scripts/compare-old-app.mjs`, light, desktop and phone, ten pages looked at)
- [x] Stage view: the old current slide is smaller with more room around it, and its label is upper case
  ("VERS"); the strip's tiles show their labels. S _Nästa shows its label too, as the old one (the same render)._
- [x] On a phone the add dialog's song preview is a sheet over the dimmed page; new: full screen white. S
- The label texts differ ("Vers" against "Verse 1") because the old mock data is Swedish; not a code difference.

**Not settled by reading:** the pages not looked at side by side (dialogs, admin pages, dark mode); whether a deleted
display or a new code drops its viewers at once, as the old `DisconnectOutput` does; whether the old trash
filters by role; whether the server's taken e-mail error is `email-taken`; whether the new song search ranks
as the old `ScoreMatch`.
