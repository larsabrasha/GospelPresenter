# The kiosk (being built)

A computer at the projector that does one thing: shows what someone presents from their own phone (Lars,
2026-12-15). It starts, shows a QR code on the screen, a member scans it, the phone offers today's presentation as
one clear choice with Visa fler under it, and the phone then controls the kiosk as a remote control. The aim is a
threshold low enough that anyone who helps on a Sunday can do it with the phone they already know.

Steps 2, 3 and 4 are built (Order of work, below). The behaviour is in the spec: spec 01 has the kiosk as a device (its concept, PERM-R11,
AUTH-R20 to AUTH-R22, AUTH-A19 to AUTH-A21, PERM-A3), spec 04 the kiosk as an owner (its concept, §11 and §12,
LIVE-R53 to LIVE-R60, LIVE-A47 to LIVE-A54). The guest mode, built 2026-12-16, is PERM-R12, AUTH-R23, PERM-A4
and AUTH-A22 in spec 01, and §13, LIVE-R63 to LIVE-R68 and LIVE-A57 to LIVE-A64 in spec 04. One list of devices
under Fasta utgångar, built, is §7b, LIVE-R69 to LIVE-R73 and LIVE-A65 to LIVE-A68 in spec 04.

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

## A kiosk and the other outputs

What tells them apart is who owns the session (Lars asked, 2026-12-16).

- **The other outputs follow a session someone else owns:** an output window on a second screen, a saved screen
  (`/display`, a TV in the foyer, [live.md](live.md)) and a public viewer (`/watch/{code}`). The computer or phone
  that presents is the session; the output shows what it is sent. A locked phone, a call or a flat battery there
  freezes the picture everywhere. A saved screen plays no sound and shows a video muted, so it cannot be the main
  output of a service with music or a clip. Any browser becomes one with a code.
- **A kiosk owns its session itself:** the computer at the projector is the session, and phones are remote
  controls. It is the primary output, so it plays audio and video with their sound, and the picture stays whatever
  happens to a phone: the next person takes over. It has an identity of its own (its token, the role `kiosk`),
  keeps the organisation's data on the device, starts when the power comes on and shows its QR code while free.
  It is a computer of its own, set up for it (The machine, below).

In practice: a saved screen is the extra screen (the foyer, a stage monitor, another room) while someone presents
from a computer; a kiosk is the main projector where no computer is to stand at the desk and anyone may run the
slides from a phone. The two go together: a kiosk's session drives saved screens as any session does, switched on
under Utgångar from the phone.

## Fasta utgångar: one list of devices

Today Fasta utgångar has the saved screens and the kiosks side by side with nothing to tell them apart, and Lägg till
proposes "Projektor i kyrksalen", which is a kiosk's case. Lars weighed sketches on 2026-12-16 (the design canvas
"Utgångar: kiosk och skärm", boards G1 and G2) and chose the way Apple sets up an Apple TV: adding asks nothing, and
what a device is follows the device. Spec 04 has it as §7b, LIVE-R69 to LIVE-R73 and LIVE-A65 to LIVE-A68.

- **One list, Enheter.** The saved screens and the kiosks are one group, Enheter, with Lägg till enhet as its last
  row and a + in the bar. Only a kiosk's row names its kind, "Kiosk · Ledig"; a screen's row says what it shows, as
  most devices are screens and the word would say nothing. The public outputs stay apart, under Följ med.
- **Adding by the device's code.** Lägg till enhet asks for the code the device shows: a kiosk's six digits (or its
  QR code), as today, or the six digits `/display` shows for a temporary screen (four until 2026-12-16). Those now also add a saved
  screen: the page learns its code and keeps it, so the link to open on the TV goes away (old links keep working).
  Then Ansluten and a name. Nothing to choose: most churches have one kiosk at most, and a choice at every device
  would say the two are as common. Every device's code is six digits, shown and typed in three pairs ("81 63 88",
  Lars, 2026-12-16): four boxes that grew to six confused a kiosk's six. The server never shows one code on a TV
  and a waiting kiosk at once, so Lägg till enhet asks for a TV first and then a kiosk; a wrong code counts with
  each, so an address has about ten wrong codes before it waits. The sixth digit sends it. The hand-over's digits
  under Visning are typed in the same boxes.
- **How a TV becomes a saved screen.** The Admin's client makes the output's code and sends it with the six digits
  (`POST /api/live/screens/save`, ManageRemoteDisplays; a wrong code counts as a temporary screen's does). The
  server marks the TV's row in `screens` (`save_code`, `save_org`, global schema 19), and the TV, asking every 3 s,
  is told to wait. The client makes the `displays` row once the device is named (Klar), so the TV shows its name from the start; once the server's index holds that code for that
  organisation, the TV is told it on every ask (an answer lost on the way is asked for again), keeps it in local
  storage and opens it as a saved screen; its row in `screens` goes with the day-old ones. Not named within 10
  minutes, the TV gets a new code. A kiosk's six digits are checked first (`POST /api/kiosks/check`: the code is good, the organisation
  has room, a fresh sign-in; nothing claimed), then the kiosk is claimed by Klar, under its name, as it reads its name once. Esc, ✕ or Avbryt cancel
  where one stands (Lars, 2026-12-16): before Klar nothing is added, and a TV held for the dialog is let go
  (`POST /api/live/screens/save/cancel`) to show a new code, also when the dialog closed while its digits were on
  their way; Klar already on its way adds the device all the same, and a refusal then is a toast. An operator's QR link opened on a saved device pairs it for that session,
  as on any TV, and once the session lets it go it is the saved screen again. A saved screen renamed is told its new
  name at once; a free kiosk reads its name again every minute. A saved TV forgets its code only when its output
  answers 404 three more times, 5 s apart, so a server starting up does not make it a temporary screen.
- **No switch.** A sketch had Kioskläge as a switch on the device's page, as the Apple TV's conference room mode is.
  It cannot be: a kiosk is the desktop app in kiosk mode on a computer of its own, set up from its image, and a
  browser at `/display` cannot become one (Lars, 2026-12-16, chose the kind to follow the device). A screen's page
  says instead that a device that plays the presentation itself has to be a kiosk.
- **A device's page.** A kiosk's: its name, Kiosk with one line on what it does ("Spelar upp presentationen med ljud
  och video, och styrs från andra enheter."), Lokal, Skriv ut QR-kod and Koppla från; Lokal and Skriv ut QR-kod wait
  for the guest mode. A screen's: its name and Ta bort enhet. A removed screen's TV shows a code again; one opened
  by an old link says it is gone, as before.
- **Words.** Enheter and Lägg till enhet, not skärm, projektor or kyrka: a device may be a TV, a projector or
  anything else (Lars, 2026-12-16). Not "värd" either: it is the inner workings, and it gives the kiosk a second
  name. The page keeps its name, Utgångar; its group Fasta utgångar is now Enheter.

Open: a TV browser that clears its storage loses its code, shows a new one and must be added again; whether a way
to add by a link comes back for a TV that cannot show a code.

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

`apps/web/public/kiosk.sh` sets up a fresh Debian 13 (or a chroot that is to become an image), served by the web app
as `/kiosk.sh` so one command fetches it (below, "Setting up a kiosk, step by step"): run as root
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

## Setting up a kiosk, step by step

For someone who has never used Linux (Lars, 2026-12-17: no knowledge of Linux or sudo should be needed). About half an
hour, most of it waiting. Every disk in the computer is erased.

1. **What it takes:** the computer (Intel graphics, as above), a USB stick of at least 1 GB, a network cable, a
   screen and a keyboard while setting it up, and another computer to make the stick.
2. **The stick:** download Debian 13's small installer, `debian-13.…-amd64-netinst.iso`, from
   https://www.debian.org/download, and write it to the stick with balenaEtcher (https://etcher.balena.io). What is on
   the stick is erased.
3. **The BIOS:** the steps above on an HP. On another make the names differ: look for the setting that starts the
   computer when power comes back (After Power Loss, AC Recovery, Restore on AC Power Loss) and set it to on.
4. **Start from the stick:** the stick, the cable, the screen and the keyboard in, then power on and press the key for
   the boot menu at once (F9 on an HP, F12 on a Dell or a Lenovo), and choose the USB stick.
5. **Automated install:** in Debian's menu choose Advanced options, then Automated install (the arrow keys and
   Enter). When it asks for the location of the preconfiguration file, type
   `https://app.gospelpresenter.com/kiosk-preseed.cfg` and Enter, with the `https://`: without it the installer asks
   over http, and anyone between the computer and the server could answer with a file of their own, which runs as
   root. Over https the installer checks the server's certificate (GNU wget; it stops on a bad one and goes on as an
   ordinary install, tried 2026-12-17).
6. **A few answers:** the language, the country and the keyboard (the kiosk shows the app in Swedish where the
   language is Swedish, else in English); a password for the maintenance user `gpadmin`, twice (write it down:
   needed only for maintenance, never on a Sunday); the disk, if the computer has more than one; and Yes to erase it.
   The rest goes by itself (`apps/web/public/kiosk-preseed.cfg`: no desktop, SSH, then kiosk.sh), and the computer
   starts again into the kiosk. If it starts the installer again, take the stick out and restart.
7. **Add it:** the logo, then six digits and a QR code. In Gospel Presenter, under Utgångar, press Lägg till enhet
   and scan the code or type the digits. The keyboard can go.

Without a cable, or for a church's own server: in step 5 choose Install instead and answer the installer's questions
(no root password, so the user made may use `sudo`; no desktop; SSH server and standard system utilities). Log in at
`login:` after it starts again, and run, with `--server https://…` after `kiosk.sh` for an own server:

```sh
wget -O kiosk.sh https://app.gospelpresenter.com/kiosk.sh && sudo sh kiosk.sh
```

Then `sudo reboot`, and step 7.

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
  Where the organisation has turned it on, a guest without an account may present what is planned in the kiosk's
  room now (below, Without an account); a member of another organisation is then a guest there too.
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

## Without an account: what is planned here now (built 2026-12-16)

Lars, 2026-12-16: anyone with a phone should be able to help with the slides on a Sunday, and an account is in the
way; "man måste kunna lite på varandra", someone can always find a way to make mischief, and a clever scheme would
keep people from using it. So no account is needed to present the presentation planned in the kiosk's room at this
time. Everything else (another presentation, Visa fler, Byt presentation) stays a member's, as above.

- **Off until an Admin turns it on** (Lars, 2026-12-16). The organisation's settings get a switch of their own under
  Fjärrstyrning av presentationer, Styrning utan konto, off by default (an `org_settings` row `guestControl`, as
  `remoteControl` is, [live.md](live.md)). While it is off, everything below is not there: the QR code on the screen
  asks for the sign-in as above, and the printed QR code shows no digits. Under Aldrig it does nothing either way.
- **The kiosk's room.** An Admin picks one of the church's rooms ([planning.md](planning.md), "Rooms") for the kiosk
  in its dialog under Fasta utgångar, beside Byt namn. A kiosk without a room is for members only, as today.
- **What is planned here now.** An event that takes the kiosk's room, has a presentation, and runs now: from 2 hours
  before its start, to cover the rehearsal and getting ready (Lars, 2026-12-16), to its end, or to 3 hours after
  its start when it has no end time (Claude's proposal, not tried). Two such events at once: the one nearest in time. None: the page says "Inget planerat här
  just nu" and offers the sign-in for members. The times are the church's wall clock, in its time zone (the setting
  `timeZone`, [planning.md](planning.md)). The window holds for opening only: once the presentation is open on the
  kiosk, a guest may take it over until the kiosk goes free, so a service that runs late loses no helper.
- **From the QR code on the screen.** A phone not signed in that scans the free kiosk's QR code gets a sheet as
  iOS's for pairing a device (Lars, 2026-12-16): the kiosk's name and Pågår nu (Börjar snart before the start), the
  event's name and time in a card, one sentence, and one large button, Styr presentationen, at the foot; Logga in
  waits in the top corner. The button opens the presentation on black, and the phone becomes its controller. No
  digits to type: the QR code on the screen is seen only in the room, and its code lives 10 minutes as above.
- **A printed QR code to take over.** The QR code shows only while the kiosk is free, so a helper whose phone dies
  mid-service, or the next helper, would have no way in. An Admin chooses Skriv ut QR-kod in the kiosk's dialog: an
  A5 page, as the app's other printouts look, with the kiosk's name, a large QR code and one line, Skanna för att
  styra presentationen, kept at the desk. It links to `/kiosk/{kioskId}` with no code and no secret, so it can hang there for
  years and a new print changes nothing. Scanned at a free kiosk, the page takes the six digits under its QR code,
  so the screen never shows two codes. Scanned at a presenting kiosk, the kiosk shows six digits in pairs (12 34 56)
  small in a corner, over the slide too; typed on the phone, the phone takes over the presentation, if it was planned here when it was
  opened (a presentation a member opened that was not is never a guest's). Among guests the phone that came in last
  controls, and the one before loses its key; members stay controllers as any. The page asks for digits only when
  there is something a guest may have, so no digits show over a presentation that is not a guest's; a member who
  scans it gets the kiosk's page, which on a free kiosk takes the six digits in place of the link's code.
- **The digits.** One set at a time, at most one new set every 10 seconds (a photo of the printed code could
  otherwise fill the screen with digits from home), gone once used or after a minute. Never in the session's list of
  hashed codes. The audience and a livestream see them for a few seconds; a stranger at home still needs the printed
  code too. A guest's wrong digits count by address: five in a minute stop that address for a minute,
  and never count toward the kiosk-wide limit of LIVE-R61, which anyone with the page's address could otherwise keep
  shut (review of 2026-12-16). Six in pairs, as every code in the app (Lars, 2026-12-16). The page has Ser du inga
  siffror? Visa dem igen for when they are gone; a phone that lost its key comes back to the page without asking for new ones.
- **A limit per address and presentation** (Lars, 2026-12-16: the same address is not to try too often during one
  presentation). An address (IPv6 by its /64) that has asked for digits it never used, or typed wrong ones, 10 times
  (Claude's number, not tried) during one presentation gets no digits for 5 minutes (Lars, 2026-12-16: a pause, not
  until the end); its page says "För många försök. Försök igen om en stund." and the count starts again after the
  pause. A try that ends in a take-over does not count. The phones on a church's Wi-Fi share one public address, so
  only failures count, or the helpers of one Sunday would use up the limit together; a prankster on that Wi-Fi
  pauses them too, for 5 minutes at a time, and has to stand in the room to read the digits. A member takes over at
  once, past the limit.
- **What a guest may do.** What a member's controller does within the presentation (a part, black, an overlay,
  audio and video, so a song with a video plays; review of 2026-12-16, in place of next, previous and black alone) and
  Avsluta (asked first, LIVE-R56), on that presentation only; nothing else is read or changed. The phone keeps its
  key in the browser, so it comes back after a reload or a lock, until the kiosk goes free or another guest comes in. The policy Aldrig (LIVE-R57) refuses guests too.

**The guest's page is the controller's** (Lars, 2026-12-16: one page, so the views do not drift apart). A guest gets
RemoteLive and its PresentationEditor as a member's controller does, from its own database through the core's views,
as every page reads. Only two things differ: the role and what the sync sends.

- **The role `guest`.** A guest's token acts with a role of its own, beside `kiosk` (PERM-R11): no permissions in
  `grants`, and `mayRun` refuses every mutator, so a push is 403 before any runs; the server is where read-only is
  held, and the app queues no mutation in guest mode either. The editor hides editing by `can(role, …)` already, so
  the page is a member's controller without editing. The token opens the poke and live sockets, as a kiosk's does,
  and lives until the kiosk goes free.
- **A snapshot, not the change log.** `handlePull` sends every role the organisation's whole change log today. A
  guest's pull answers instead with `clear: true` and every row the presentation needs, in one page: the client
  already empties its tables on `clear` and takes what came (sync-commands.ts). No deletes to follow, nothing new
  in the client. A poke after any change in the organisation pulls the snapshot again, so a song added at the last
  minute arrives.
- **The rows.** A function in the core works them out from what the live page's views read
  (`presentationPageView`, `liveSlideView` and those they call): the presentation and its items; the songs the items
  show with their parts and arrangements; the labels; the pictures, audio, video and custom slides the items name;
  the themes; the overlays; of `org_settings` only the default theme, remote control and the time zone (Lars,
  2026-12-16). A Bible item keeps its verses in its own row, so no Bible's text is sent (`guestRows`,
  `packages/core/src/kiosk-guest.ts`).
- **The files.** `GET /api/media/{hash}` answers a guest only for a blob the guest's rows name; for a member it
  stays every blob of the organisation (ViewImages).
- **Its own namespace.** The guest's database is in memory (the worker's `?storage=memory`), not a file: the
  snapshot is small and pulled again on a reload, nothing is left on the phone, and nothing meets a member's
  database. Its user id, `guest:{kioskId}`, gives it a channel between tabs of its own too, as `dbFileName` and
  `shareChannelName` name them. The guest's token is kept apart from a sign-in: it never replaces a member's session
  on the same phone (`gp.guest` in local storage, `apps/web/src/auth/guest.ts`), and a phone signed in as a member of
  the kiosk's organisation is a member when it scans, not a guest; a member of another organisation is a guest there
  (Lars, 2026-12-16).
- **The test that holds them together.** If a view starts reading a table the guest's rows leave out, a guest sees
  empty slides on a Sunday and no one sees why. A differential test runs `presentationPageView` and `liveSlideView`
  on the whole database and on the guest's rows alone, for presentations of every kind of item, and asks for the
  same answers.

**How it is built** (2026-12-16). The server checks every code: the free kiosk's QR code by its hash in the session's
list, its six digits sent privately in the kiosk's report (`own.digits`, never broadcast), and the take-over digits,
which the server makes and sends the kiosk (`take-digits`). `/api/guest/{kioskId}` answers what the page shows, and
`open`, `digits` and `claim` under it (`apps/server/src/guest-routes.ts`, `live-guest.ts`); the tries and pauses are
kept in the live table `live_guest_tries`. The token (`gpgt_`) holds while the kiosk shows the presentation it was
given for, or is still free a minute after the guest came in; it ends when the presentation changes, when another
guest comes in, and when Styrning utan konto is turned off or Aldrig chosen. A guest's live socket sees only its
kiosk's session, without its codes or outputs, and may send it what LIVE-R68 lists. The phone (`GuestKiosk.tsx`,
`GuestBoot.tsx`) opens RemoteLive with the role `guest` over a database in memory, and goes back to the page 2 s
after its kiosk's session is gone from its socket or its token is refused.

Not checked: whether a snapshot on every poke weighs too much for a long presentation (not measured); whether a
song's text on a phone with no account is within the CCLI licence (Lars, 2026-12-16: fine for now); how long the web
app takes to start on a phone that has never opened it (its start is about 1 MB compressed, measured 2026-12-16,
plus the snapshot); a real phone on a church's Wi-Fi.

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

## Without the internet: the phone straight to the kiosk over WebRTC (sketched, not built)

Lars, 2026-12-15: controlling the computer right beside you should not need the internet. Today it does: the phone
reaches the kiosk only through our cloud. A first sketch the same day had the kiosk serve a small remote of its own over
plain http on the LAN; a spike then showed a way that keeps the phone in the app it already has, and Lars chose it
("Ja, skriv om"). Not built, and saved for later (Lars, 2026-12-15): this version is controlled over the internet
only.

**Why WebRTC.** The web app on a phone comes from `https://app.gospelpresenter.com`, and an https page may not talk to an
http address (mixed content, WebSocket included); `wss://` to the kiosk needs a certificate the phone trusts, which on a
LAN needs the internet to be had or renewed, and the name it is issued for is looked up on the internet too. A WebRTC
data channel needs neither: its DTLS is checked against a fingerprint each side is told, not against a certificate
authority. What WebRTC needs is the two sides' descriptions (signalling), normally exchanged through a server: here they
are known in advance or shown on the screen.

- **Paired once, with the internet.** The phone keeps a WebRTC certificate of its own (an `RTCCertificate` in
  IndexedDB, so its fingerprint stays) and an ICE username and password of its own. While online it gives them to the
  kiosk through the cloud; the kiosk keeps the phones paired with it. How a phone is offered pairing is open (below).
- **The QR code carries the kiosk's side.** The kiosk's ICE username and password, its certificate's fingerprint, and
  its LAN address and port: 112 characters in the spike, small enough for the QR code. The kiosk makes up the phone's
  offer from what pairing gave and answers it; the phone, scanning, gives its own offer its kept username and password
  and makes up the kiosk's answer from the QR code. Nothing goes back but the connection itself: the kiosk finds the
  phone's address when the phone's first ICE check arrives. No STUN and no TURN: the two are on the same network. The
  kiosk's Electron turns off the hiding of local addresses behind mDNS names (`WebRtcHideLocalIpsWithMdns`), so the
  address in the QR code is one the phone can reach.
- **The same live protocol over the channel.** The controller's live page stays as it is: its `LiveLink` sends the
  owner's and the controllers' messages over the data channel instead of the server's socket, and the kiosk's window,
  still the one owner, takes commands from both, so a phone in the cloud and a phone beside it see the same slide.
- **The phone keeps its app.** Its database, its sign-in and its copy of the web app (the service worker's, which
  starts with no network) are what it has anyway: it reads the presentation from its own database, as a controller
  does today. Nothing is served by the kiosk, there is no http and no second remote to keep in step. An edit made on
  the phone without the internet waits in its database and reaches the kiosk through sync once both are online again.
- **Scanned inside the app.** The camera opens a link in Safari, and an app added to the home screen keeps its storage
  apart from Safari's: there the phone would be a stranger to the kiosk, the very thing that stopped the spike twice.
  So the app gets a Skanna kiosken that opens the camera itself (it runs over https), and the identity is always the
  app's.
- **Who may control it without the internet.** Only a phone paired with the kiosk before, so a member with the app:
  this replaces "Alla vid skärmen" from the first sketch, as Lars was told before he chose it. With the internet
  everything works as today.
- **What carries over from the first sketch:** the local way is there always, not only without the internet; sound
  and video play and pause, as the controller's page already has them.

**The spike** (2026-12-15, in Claude's scratchpad, not in the repository): a page in Electron as the kiosk and Safari on
Lars's iPhone, on the same Wi-Fi, no STUN, the pairing through a small server and the kiosk's side through its QR code
alone. ICE, DTLS and the data channel opened and messages went both ways. Safari kept the certificate and used the ICE
username and password asked for. Found on the way: the kiosk's answer is DTLS's active side, so the phone's copy of it
must say so; the camera sends `|` in a link as `%7C`, so the link uses `_`; and a page opened from the camera had no
pairing when the pairing was made in a tab with storage of its own (a private tab, or another Safari profile).

**Tried in production** (2026-12-15): `/rtc-test.html`, a page built into the app and not
linked from it, removed the same day once the way was saved for later (commit 689a29b7 has it), `#kiosk` for the
kiosk and the phone without; the phone's pairing is pasted into the kiosk, where the
app would carry it through the cloud. The kiosk's page in Electron on a Mac, Safari on Lars's iPhone, both from
`https://app.gospelpresenter.com`: they connected and answered both ways; then with the router's internet cable out
and the phone's mobile data off, both pages opened from the service worker's copy and connected again. So nothing in
the chain needs the internet once the phone is paired and the app kept. On the way: the page must take its role after
`#`, as the service worker finds its kept copy by path and query, and with `?role=kiosk` the page stayed white without
the network.

Two gaps before a real kiosk works without the internet:

- **The kiosk's window does not start without the internet.** The desktop app registers no service worker
  (`keepApp`, apps/web/src/keepApp.ts, skips it where `window.gpDesktop` is), so the kiosk's window, which loads the
  web app from the server, has no copy to start from; the test's Electron window had no preload and so had one. The
  kiosk is to start from the web app the AppImage carries when the server does not answer, or register the worker in
  kiosk mode.
- **Its address.** On the Mac the page chose 192.168.64.1, the bridge for virtual machines, which the phone cannot
  reach, until the address was given (`#kiosk&ip=…`). The QR code is to carry every private IPv4 address the kiosk
  has, for the phone to try each, rather than one chosen.

Not tried: the app added to the home screen; more than one phone (the kiosk needs a connection ready per paired phone,
and the QR code a port per phone or one shared); a phone that sleeps and comes back; the ProDesk under Linux; a guest
Wi-Fi that keeps devices apart, which stops it as it would any local way.

Open questions: how pairing is offered (on the first control through the cloud, without asking?); how a paired phone
is removed (with the kiosk under Fasta utgångar?); whether the QR code carries both the cloud's link and the kiosk's
local side (in the link's fragment, which never reaches a server). Guessed at a few days' work, not measured.

## Not in step 1

- **Without the internet.** The phone reaches the kiosk through our cloud, so with no internet there is no control.
  The phone straight to the kiosk over WebRTC is sketched above, not built.
- **A presenter clicker**, set aside for now (Lars, 2026-12-15): one with a USB receiver, for next, previous and black
  with no network at all. The kiosk swallows every key today; it would let through only the keys such clickers send
  (Page Up and Page Down, often B or a period for black). It cannot choose a presentation.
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
   the e2e tests; `apps/desktop/src/kiosk.ts`) gives one window, full screen, no menu, every key swallowed (the installed app only: in development an ordinary
   window, as Electron's kiosk mode on a Mac takes the app switcher from the whole computer; Lars, 2026-12-17), a client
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
8. Without an account (above), built 2026-12-16: Styrning utan konto, the kiosk's Lokal and Skriv ut QR-kod under
   Enheter, the guest's entry and token, the role `guest` and its snapshot pull, and the take-over digits. Tested:
   `guestRows` against the views (`kiosk-guest.test.ts`), the server on the three adapters (`guest.test.ts`), and
   `kiosk.spec.ts`, "without an account", a phone with no account that opens what is planned and another that takes
   it over with the printed QR code. Not covered by e2e: the limits per address (server tests only), a member of
   another organisation as a guest, and a guest's audio and video.

