# The kiosk (being built)

A computer at the projector that does one thing: shows what someone presents from their own phone (Lars,
2026-12-15). It starts, shows a QR code on the screen, a member scans it, the phone offers today's presentation as
one clear choice with Visa fler under it, and the phone then controls the kiosk as a remote control. The aim is a
threshold low enough that anyone who helps on a Sunday can do it with the phone they already know.

Steps 2, 3 and 4 are built (Order of work, below). The behaviour is in the spec: spec 01 has the kiosk as a device (its concept, PERM-R11,
AUTH-R20 to AUTH-R22, AUTH-A19 to AUTH-A21, PERM-A3), spec 04 the kiosk as an owner (its concept, §11 and §12,
LIVE-R53 to LIVE-R60, LIVE-A47 to LIVE-A54).

## The way chosen: the kiosk presents, the phone controls

Two ways were weighed (Lars, 2026-12-15, chose the second):

- The phone presents and the kiosk is a saved screen (`/display?id=…`, [live.md](live.md)). Nearly built, but a
  screen plays no sound, a video is shown muted, and the phone's window owns the session, so a locked phone or a
  call freezes it.
- **The kiosk runs the desktop app and owns the session; the phone is a controller.** Sound and video come from the
  kiosk (it is the primary output), the slide stays whatever the phone does, and the phone talks to our cloud over
  its real certificate, never to a LAN address. Remote control already does most of what the phone needs (the
  controller's live page: parts, black, audio and video). New: the kiosk's identity, the kiosk mode, a command that
  opens a presentation, and ending from the phone.

## The machine

An HP ProDesk G5 Mini (Lars's): x86, Intel UHD 630 (well supported by Linux, hardware video decoding, sound over
DisplayPort and HDMI), NVMe. Some G5 Minis have DisplayPort only; HDMI is an option, else an adapter.

- **BIOS:** Fast Boot on, network boot (PXE) off, the HP logo off, After Power Loss: Power On (it starts when the
  power strip is switched on), optionally a scheduled power-on before the service.
- **System:** Debian 13 minimal, automatic login of an unprivileged user, no desktop. cage (a Wayland compositor
  that runs one app, full screen) runs the desktop app's AppImage in kiosk mode, Electron on Wayland, started again
  whenever it quits. GRUB stays, its menu not waiting (systemd-boot was the plan; it would save little once the menu
  does not wait). The AppImage updates itself ([desktop-app.md](desktop-app.md), "Updates"), on a free kiosk (below).
- **Network:** a cable in step 1; Wi-Fi only as set in the image. Later, for a church without Lars at hand: a kiosk
  that finds no network opens one of its own ("GospelPresenter-Kyrksal"), and a phone joined to it picks the
  church's Wi-Fi on a page, as a Chromecast or Sonos is set up (balena's wifi-connect does this).
- **Start time:** guessed at 12–20 s from power to the QR code, most of it the BIOS. Not measured.

`scripts/kiosk/setup-debian.sh` sets up a fresh Debian 13 (or a chroot that is to become an image): run as root
after installing Debian with SSH and no desktop, `--server` for a church's own server. It installs cage, the
AppImage's libraries, the UHD 630's video driver, PipeWire, fonts, security updates and the clock; makes the user
`kiosk`, logged in on tty1 without a password (refusing root or an account it did not make); downloads the newest
stable release's AppImage into its home (a prerelease's only when no stable one has any); not in the group `input`,
as cage gets the keyboard through logind; and makes GRUB not wait (in a chroot only its settings). Run again, it keeps the
AppImage. tty1's login becomes a loop (`/usr/local/lib/gospel-presenter-kiosk`) that starts cage with the app
whenever it quits, ignores Ctrl+C, Ctrl+\ and Ctrl+Z (a keyboard plugged in finds no shell between two starts), and
keeps the last two starts' logs. Under it the app runs with `GP_KIOSK_SUPERVISED=1`: Starta om only quits
(`restartKiosk`), as cage ends with its app, and the updater does not start the new version itself (`runAfter`).
A kiosk installs a downloaded version once it has stood free for a minute, asking again each minute while the app
refuses (an output open) (`useKioskUpdate`), and Starta om installs one if it is downloaded: no one quits a kiosk, so
installing on quit, as on a person's computer, would never come. Wi-Fi is not in the script: a cable, or Wi-Fi set up
in Debian's installer.

The BIOS, by hand (F10 at power on, HP Computer Setup; the names as HP's manuals give them for the G5, not yet
checked on Lars's machine):

1. Advanced → Boot Options: Fast Boot on, Network (PXE) Boot off, POST Delay none. The HP logo: off where the BIOS
   offers it (some G5 BIOSes do not).
2. Advanced → Power-On Options: After Power Loss: Power On, so the kiosk starts when the power strip is switched on.
3. Optionally Advanced → BIOS Power-On: the days and time to start before the service.
4. Secure Boot stays on: Debian boots signed (shim).

## The kiosk's identity

A kiosk is a device of the organisation, not a person (Lars, 2026-12-15: its own kind of device, not an Admin's
account left signed in on a computer that stands open in the church).

- **Adding one.** Started for the first time, the kiosk shows a QR code and a code to type, Anslut till Gospel Presenter:
  single use, 10 minutes, renewed while shown, as a temporary screen's ([live.md](live.md), "Paired screens"). An
  Admin scans it, signed in, names it ("Kyrksal") and confirms. The server keeps the kiosk in the global tables (its
  organisation, name, who added it, when it was last used, the hash of its token) and hands the kiosk its token.
  A wrong code counts against the address as the other pairing codes do.
- **Not a member.** A kiosk is not a user: it is never under Användare, never counts as a member, and signs in to
  nothing else. Every request with its token acts with a role of its own, `kiosk`.
- **What the role may.** Read what presenting needs (presentations, songs, Bibles, themes, pictures, audio, video,
  overlays, events), record a song shown for the CCLI report (the window that presents records it, SONG-R51), and
  own one live session. Nothing else: the server refuses every other mutation, and the kiosk's app changes nothing.
- **Seeing and removing it.** Fasta utgångar lists the organisation's kiosks with Online or Offline and when each was
  last used; an Admin renames one, starts its app again (Starta om) or disconnects it (Koppla från), which ends its token at once and closes its
  sockets, as signing a device out does. A Superadmin's session lists show it as Kiosk.
- **No idle limit.** A kiosk may stand untouched for weeks, so its token does not run out from disuse; disconnecting
  is the way out. On Linux without a keyring, Electron's safeStorage keeps the token in plain text, so whoever takes
  the disk has a token that only reads the organisation and presents. Disconnect it then.

## The kiosk mode in the desktop app

Started in kiosk mode (an argument the image passes), the desktop app never shows its first start, its menus or
its bar. It has one window, full screen on the only display, and that window is the output (the slide as an output
window draws it), with the cursor hidden. It is in one of four states:

- **Not added:** the QR code to add it (above).
- **Free:** the QR code to control it, Skanna för att presentera, and its name small. The QR code shows only here,
  never over a slide.
- **Presenting:** the slide, black between, as any output. It plays audio and video with their sound.
- **Back to free** when the phone ends the presentation, or when the slide has not changed for 4 hours (as LIVE-R43
  lets a screen go).

It keeps the organisation's data on the device and fetches ahead the files of the presentations of the next seven
days, so a presentation opens at once and a song added from a phone at the last minute arrives through sync.

**No way out in the app** (Lars, 2026-12-15). Esc and the keyboard do nothing, and there is no hidden key: behind
the app there is nothing to reach. cage shows one program and has no shortcut to leave; when the app quits or
crashes, cage ends too, and systemd starts both again within seconds. The ways out are outside the app, at three
levels:

- **From a phone,** for any Admin: Koppla från under Fasta utgångar (the kiosk shows Anslut till Gospel Presenter again,
  to move it or add it anew) and Starta om (the kiosk's app starts again).
- **At the machine,** for whoever looks after it: Ctrl+Alt+F2 switches Linux to a text console, where a Linux user
  with a password set in the image signs in; Ctrl+Alt+F1 goes back. The user the kiosk runs as has no password and
  may do nothing, so pressing the keys alone leads nowhere.
- **From afar:** SSH, through Tailscale so that no router in the church is touched. Optional: the app updates
  itself, and Debian installs its security updates by itself (unattended-upgrades).

## The phone

- **The QR code** links to the kiosk's page in the web app, `/kiosk/{kioskId}?code={code}`, with a code the kiosk
  renews every 2 minutes while it shows it. The QR code is on the screen the whole room sees, so it gives nothing without signing in as a member, and
  the kiosk opens a presentation only with a code it showed in the last 10 minutes: a photo of the screen does not
  let someone open presentations from home next week.
- **Not signed in:** the sign-in, then back to the kiosk's page. Signed in but not a member: a line to ask an Admin
  for an invitation. Only a member controls a kiosk; the QR code alone gives a guest nothing (Lars, 2026-12-15).
- **The choice.** The presentation of today's event nearest in time, as one large button with its name and time;
  Visa fler under it opens the presentations, upcoming first. A presentation with a date is always an event's
  ([planning.md](planning.md)). The kiosk opens it on black (Lars, 2026-12-15), and the phone lands on the controller's live page that
  exists.
- **A kiosk already presenting:** the page says what it shows and offers Ta kontroll (as remote control does), Byt
  presentation and Avsluta.
- **Ending.** On a kiosk's session the controller's page has Avsluta, where a person's session says "Bara datorn som
  presenterar kan stoppa presentationen."; the kiosk goes back to free. A phone that just goes away leaves the slide
  as it is, and the next person who scans takes over.
- **Handing over from Visning** (Lars, 2026-12-15). Someone already presenting, on a computer or a phone, chooses the
  kiosk under Utgångar in Visning, where each kiosk of the organisation is a row, and types the six digits the free
  kiosk shows under its QR code. The kiosk takes over the presentation where it stood (the item, the slide, black
  and the overlay), the window it came from stops presenting and lets its outputs go, and lands on the controller's
  live page of the kiosk's session, as after a scan. Only a free kiosk takes it: a presenting kiosk shows no code;
  its row says what it shows, and its own page ends it first. Typing is the way on a computer, which seldom scans. The
  digits, not the QR code's 22 characters, which no one types; six as the code that adds a kiosk, not four: with the
  kiosk's limit of five wrong tries a minute, four digits would be guessed in a few hours. The digits are never in
  the session's list of hashed codes, where a member could try all million. Scanning stays the way to open a
  presentation from the kiosk's own page; a button there to hand over what this person presents elsewhere is not
  built: it would have to stop a session in another window, which no command does (a controller cannot end a
  person's session, LIVE-R56).

## The live protocol

- The kiosk reports a session while free, with no presentation, marked as a kiosk's, so the sessions list can say
  "Kyrksal · ledig".
- A new controller command, `open` (session, presentation, the code from the QR code or the six digits), which only
  a kiosk's session takes; the kiosk checks the code, that the presentation is the organisation's, and opens it. A
  hand-over from Visning adds `at`, the slide to open on (item, slide, black, overlay); without it the kiosk opens on
  black.
- `end` from a controller, taken only by a kiosk's session, which then goes free rather than off.
- `restart` from the server, never from a controller: an Admin's Starta om; the kiosk's app starts again, free. The
  server's 200 says only that a socket of the kiosk was there to send it to: one already dead but not yet noticed
  takes it too. So Fasta utgångar is to show "Startar om…" until the kiosk's session comes back under a new id, and
  "Kiosken svarade inte" if it has not within a minute; the button waits (Lars, 2026-12-15), see step 4.
- The organisation's policy for remote control holds for kiosks too (Lars, 2026-12-15): under "Presentatören
  väljer" and "Alltid" a kiosk always allows it, since its window has no one to switch it on; under "Aldrig" no
  phone controls a kiosk, and the kiosk shows, in place of its QR code, that remote control is off in the
  organisation's settings.

## Without the internet: a local remote (sketched, not built)

Lars, 2026-12-15: controlling the computer right beside you should not need the internet. Today it does: the phone
reaches the kiosk only through our cloud. The sketch below is not built; Lars answered its questions the same day.

The phone needs no copy of the app for this. The kiosk already holds the presentations of the next 7 days and their
files (step 3); a remote only sends what to do (this item, this part, next, previous, black) and gets back what is
shown. So the phone does not run the web app against the kiosk, with its database, its sign-in and sync, which is
what made "the kiosk as a desktop host on the LAN" look large ([lan-https-and-addresses.md](lan-https-and-addresses.md)):
it opens a small page the kiosk itself serves, as a Chromecast or an Apple TV is reached.

- **The server on the kiosk.** In kiosk mode the desktop app's main process listens on the LAN (port 47800, as the
  desktop host does) and serves the remote's page and one WebSocket. The main process passes each command to the
  kiosk's window over IPC, where the live owner takes it as it takes a controller's command from the cloud; what is
  shown goes back the same way. The kiosk's window stays the one owner, so the cloud's controllers and the local
  ones see the same slide.
- **One remote, two ways to send.** The remote's page is built in apps/web from the controller's live page and its
  components, not written apart: one remote that sends its commands either through the cloud or to the kiosk on the
  LAN, so the two cannot drift apart in look or behaviour. Its build goes into the AppImage, as it must work without
  the internet; a change to it reaches a kiosk with a new AppImage, not with a deploy. It needs no OPFS and no Web
  Crypto, so plain http is enough.
- **Plain http** (Lars, 2026-12-15: http, not https). Someone on the same Wi-Fi could read the token, but it gives
  only what the digits on the screen give anyone in the room; https would need a certificate the phone trusts, which
  on a LAN needs the internet. Safari shows the address as not secure and is not expected to stop the page: the
  desktop host's tablets already use plain http (lan-https-and-addresses.md, "A tablet over plain http"); not tried
  on an iPhone for the kiosk.
- **The kiosk's window without the internet at start.** Today it loads the web app from the server, and from the
  service worker's copy when the server is silent for 3 s; a kiosk that never reached the server since it was
  installed has no copy and stays black. The window is to load the web app the AppImage carries when the server
  does not answer, so a kiosk starts with no internet at all. The server's build stays the first choice, so a deploy
  still reaches a kiosk that is online.
- **Reaching it.** The kiosk's screen always shows, under its digits, its local address, with the internet or
  without (Lars, 2026-12-15), so the same way works every Sunday (`http://192.168.1.220:47800`, or its `.local` name
  where the phone resolves it). The phone must be on a network that reaches the kiosk: a guest Wi-Fi with client
  isolation does not.
- **Who may control it.** Whoever types the six digits on the screen, member or not, with the internet or without
  (Lars, 2026-12-15: "Alla vid skärmen"): seeing the screen is the proof, as with a Chromecast. The same digits and
  the same limit of five wrong a minute (`kioskCodeCheck` in packages/core/src/kiosk-codes.ts). The cloud's way, the
  QR code to the kiosk's page in the web app, still asks for a member (above, The phone). The kiosk answers with a
  token that the phone keeps for that address until the kiosk goes free.
- **What the remote does.** The presentations the kiosk holds, upcoming first, and today's as one button, as the
  kiosk's page in the web app offers; then the items and their parts, next and previous, black, play and pause for
  sound and video (Lars, 2026-12-15), and Avsluta. Not editing, not songs added on the spot, not the overlays' text.
- **With the internet back.** Nothing to merge: the remote changes nothing in the database, only what is shown.

Guessed at a few days' work, not measured against the code.

A proposal beside it, set aside for now (Lars, 2026-12-15): **a presenter clicker**, one with a USB receiver, for next, previous and black,
with no network at all. The kiosk swallows every key today (kiosk mode in the desktop app, above); it would let
through only the keys such clickers send (Page Up and Page Down, often B or a period for black) and take them as the
live page's keys. It cannot choose a presentation, but covers what is done most during a service.

## Not in step 1

- **Without the internet.** The phone reaches the kiosk through our cloud, so with no internet there is no control.
  A local remote served by the kiosk is sketched above, not built.
- **Wi-Fi set from a phone** through the kiosk's own network (above, The machine).
- **More than one screen** on the kiosk, or saved screens it drives. A kiosk's session drives saved screens as any
  session does, if switched on from the phone's Utgångar; nothing more is planned.
- **A church's own server and the desktop host as servers for kiosks.** The cloud first.

## Order of work

1. Spec 01 and spec 04: the kiosk as a device and its role, the commands, the states (written 2026-12-15).
2. The server and the core: the kiosks' table, adding one by code, the `kiosk` role (refused mutations, the CCLI
   record allowed), disconnecting; tests on the three adapters. Built 2026-12-15 (global schema 18, `Present` beside
   `ManagePresentations` for owning a session and the CCLI record, the routes `/api/kiosk/start`, `/api/kiosk/me` and
   `/api/kiosks`). A Superadmin's session lists do not show kiosks yet.
3. The desktop app's kiosk mode and its four states. Built 2026-12-15: `--kiosk` (`GP_KIOSK=1` in development and
   the e2e tests; `apps/desktop/src/kiosk.ts`) gives one window, full screen, no menu, every key swallowed, a client
   of our cloud unless a server is saved or `GP_SERVER` names one, and a page that failed to load loads again by
   itself. The page (`apps/web/src/pages/kiosk/`) is the web app's: not added, it asks `/api/kiosk/start` every 2 s
   and shows the code with a QR code to `/kiosks/add?qr=…`; the token, kept the moment it comes, becomes the app's
   session with the role `kiosk`, so sync and the local database are a person's. Added, it owns its session
   (`useLiveOwner` reports it free between presentations), shows its QR code with a new code every 2 minutes
   (`kiosk-codes.ts` in the core: a code good for 10 minutes), opens a presentation on black from `open-command`, goes
   free on `free`, starts again on `restart`, and goes back to its code when sync answers 401 (Koppla från). The token
   lives in the web page's storage, as a person's session, not in Electron's safeStorage: in plain text on the disk
   either way on a Linux without a keyring. `kiosk.spec.ts` runs it against `serve`. Not built: fetching ahead the
   files of the next 7 days (LIVE-R60: the files come as on any device, when shown; the presentation opened is fetched
   whole as it opens, as Starta presentation does, since a picture on the ProDesk showed as its 400 px thumbnail
   until it was, 2026-12-15, `usePresentedFiles`), and anything for the Admin's
   Starta om confirmation (step 4b). A downloaded update is installed by a free kiosk since step 5.
4. The protocol (`open`, `end` from a controller, the free session) and the phone's page with the choice. The
   server's half built 2026-12-15: the kiosk's sockets (poke, live) over its token; its session free with no
   presentation and `kiosk` set to its id, which is also how Fasta utgångar will show it online; `open` and `end`
   from a controller, relayed as `open-command` and `free`; `free` too after 4 hours on one slide; Starta om as
   `restart` (`POST /api/kiosks/{id}/restart`); Koppla från closes its sockets. The pages built 2026-12-15
   (`apps/web/src/pages/kiosk/`): the kiosk's page `/kiosk/{id}?code=` (KioskControl) with the choice (`kioskChoice`
   in the core: today's nearest in time, else the list), which sends `open` and lands on the controller's live page
   once the kiosk shows it, or says Skanna QR-koden igen after 5 s; while it presents, Ta kontroll, Byt presentation
   and Avsluta. The free kiosk's session lists its codes hashed (LIVE-R54), so the page knows at once that a code is
   too old. A member reads a kiosk's name at `GET /api/kiosks/{id}` (403 for another organisation's: not a member; 404 for one removed).
   The controller's bar has Avsluta on a kiosk's session. `/kiosks/add?qr=` (KioskClaim) names and adds a kiosk from
   its QR code; a sign-in comes back to either page. Fasta utgångar lists the kiosks with the screens, Online while
   their session is, with Lägg till kiosk (the six digits) and a dialog per kiosk: Byt namn and Koppla från.
   Starta om is left out of the dialog for now (Lars, 2026-12-15: later, if at all); the server's route and the
   kiosk's side are built and tested, so adding it is the button and its "Startar om…" line. Not built: a Superadmin's session lists showing
   kiosks, and the sessions list's "{name} · ledig".
5. The Linux image's script and the BIOS steps, written 2026-12-15 (above, "The machine"). Tried in a Debian 13
   container (amd64): the script runs, twice, every library the AppImage needs is there, and the app built from
   main runs under cage on Wayland (headless) in kiosk mode, showing its six digits and QR code against a local
   server. Run on the ProDesk G5 Mini (2026-12-15): Debian 13 installed from a USB stick, the script run as root with
   `--user presenter` (the account made at install was named `kiosk`, which the script refuses as not its own), and
   the AppImage replaced by one built from main (e37a171) in an amd64 container, as beta.6 has none. It boots, logs
   in on tty1 and shows its six digits and QR code against production. The first boot found fusermount missing (the
   container had missed it, as FUSE does not work under Docker), so cage quit at once; the script now installs fuse3.
   Not tried on the ProDesk: the BIOS steps, sound over HDMI or DisplayPort (PipeWire may choose another output),
   video decoding on the UHD 630, the start time, the script from the start with fuse3 in it, and the AppImage
   updating itself. The released 2.0.0-beta.6 has no kiosk mode: the kiosk needs a release made after it.
6. An e2e spec that adds a kiosk, opens today's presentation from a phone, controls it and ends it, and its row in
   [scenarios.md](scenarios.md): `kiosk.spec.ts`, "a Sunday at a kiosk" (2026-12-15), beside the first test (added
   from its QR code, Ta kontroll, an old code, Koppla från, the update). It adds the kiosk with the six digits under
   Fasta utgångar, opens today's presentation with the large button (the undated one under Visa fler), drives two
   slides from the phone and sees them on the kiosk, and ends it from the kiosk's page. A test of its own sets the policy
   Aldrig: the kiosk shows "Fjärrstyrning är avstängd i inställningarna" in place of its QR code, and so does its
   page (the open refused is live-kiosk.test.ts's). A run within 30 s of midnight waits for it first, so the
   event and the phone's page see the same day. Not
   covered: the kiosk offline on its page, a member of another organisation, audio and video on a kiosk.
7. Handing over from Visning (Lars, 2026-12-15; above, The phone): the six digits under the free kiosk's QR code,
   the kiosk as a row under Utgångar in Visning, `open` with `at`, and the window that handed over stopping and
   becoming the kiosk's controller.

