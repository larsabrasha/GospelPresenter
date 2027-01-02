# Live: overlays, paired screens, remote control and public outputs

## Overlays

A page of texts, pictures and shapes shown above the live slide (spec 03 §4, spec 04 LIVE-R15), made as a custom
slide's page is ([custom-slides.md](custom-slides.md)), with no background. An overlay is a synced row in `overlays`
(title, the page as JSON in `content`, `sort` in the order of creation, `updated_at`), and an item names the one it
carries in `presentation_items.overlay_id`. Everyone may make, change and delete them (ManageOverlays is every
role's, as in spec 01), at most 200. Överlägg (`/admin/overlays`) is a library (`ui/Library.tsx`): a grid of the
overlays, each drawn above an empty slide of the organisation's theme, sorted by last changed, newest or name; a
tap opens the custom slides' editor with its one page, + names a new one and opens it. Ta bort, in an overlay's
menu (held or right-clicked) or for several under Välj, asks first and is permanent (no trash). Deleting one leaves
no item carrying it. The overlays of before schema 19 (a text and a picture) were dropped (Lars, 2026-11-04).

**During live.** The live pointer carries `overlayId`, so the overlay travels with the slide in the same message
and every output draws its page above the slide, in the presentation's theme (`SlideView`). The live page has Overlays (collapsed, a dot while one is on) with a toggle each, at most one on. The rules are one pure function, `applyLiveChange` in
`packages/core/src/live.ts`, which the presenting window runs for its own clicks and for a controller's commands:

- An item that carries an overlay switches it on when it goes live and off when it leaves, if it is still the one
  shown. The overlay shows on every slide of the item (per item, not per slide; decided 2026-10-27).
- A manual toggle lasts until the item changes: switched off, it stays off on the item's other slides; going back
  to the item switches it on again. An overlay chosen by hand that is not the left item's own stays when the item
  is left (Lars's choice, 2026-10-27).
- Släck and stopping switch the overlay off (a change from LIVE-R16, TODO.md 2026-10-27). Back from
  black on the same item, it stays off, as after a manual off.
- Switching an overlay on while black ends the black screen, as selecting a slide does (LIVE-R11).
- The black screen fades in and out over 500 ms on the outputs, the paired screens and the live preview, as
  `LiveDisplay.razor`: a black cover above the slide and the overlay (`black` on `SlideView`). The old app kept the
  overlay under the cover; here black switches it off, so the slide and the overlay of the moment before stay
  under the cover while it fades in, then go. Tested in `e2e/overlays.spec.ts` (the cover's opacity, duration
  and z-index), not frame by frame.

A controller sends `overlayId` only when it toggles; its slide commands leave the overlay to the presenting
window. A public output gets the overlay's texts with the slide, top to bottom, centred near the top (spec 04 §6),
but not its pictures or shapes. The editor has an Overlay choice for the selected item, draws the overlay on the item's tiles, and the
running order and the live page name the overlay an item carries.

**Files.** Every overlay's pictures are fetched with the presentation's files: ahead on a device that keeps its
data, else once a presentation is open, since any overlay can be switched on during live. "Alla bilder och ljud
finns på den här enheten" counts them.

## Where audio and video play

The primary output plays them (Lars, 2026-11-07; `apps/web/src/live/playback.ts`): the first output window opened
that is still open, on the presenting computer. Its video element carries picture and sound, so they are in step on
the screen the room sees, and it stays on its page while it plays, so nothing the operator does moves it: no page
change, no reload of the presenting window. Audio items play there too, so all sound comes from one place. With no
output window open, the presenting window plays them, in elements of its own off the page, and plays on whichever
page is open. Paired screens and public outputs never play sound.

The presenting window decides, over the live channel (`Playback`; the output's side `OutputPlayback`). An output
window says hello when it opens and every second after, and bye when it closes; one not heard from for 4 s has
closed. When the first output opens, the presenting window stops its player and hands over where the audio and video
were; the output plays on from there, follows the live pointer itself, reports its player's state on every change,
and takes play, pause, seek and fade as commands relayed by the presenting window. When the primary closes, the next
output opened takes over from its last report; with none, the presenting window does after 1.5 s, so an output that
reloads takes over again without the presenting window playing meanwhile. A presenting window that starts asks which
outputs are open and waits 0.8 s for their answer: one that reloaded finds the output still playing and leaves it be.
The playback (`Player`, `apps/web/src/live/player.ts`) is the same in either window: a video item shown plays from
its start, an audio item shown too, anything else stops them, black pauses them. The handover keeps the position and
whether it played; a fade in progress is not handed over. The desktop app lets its windows play sound untouched
(`autoplayPolicy`). A browser that holds the sound back until a tap in that window (Safari, and a browser's popup
nobody has clicked) gets "Tryck för att starta uppspelningen" over the output; the tap plays it, and lets the element
buffering the next video play later too.

**A browser that can place screens** (Chrome and Edge, the Window Management API; Lars, 2026-11-07, for an Apple TV
used as a display through AirPlay, or a projector): with another screen (`screen.isExtended`, known without asking)
Utgångar has "Välj skärm" on the row Annan skärm, in place of its switch, until the user answers Chrome's question, then a row for each screen but the presenting window's, named as the system names it, which
opens the output over the whole of that screen, as the desktop app's (`browserHost`, `apps/web/src/live/outputWindow.ts`).
With one screen, refused, or in Safari and Firefox, the row has its switch, which opens the one output window the user
moves (issue 115, spec 04 LIVE-R78); a browser on a phone, told by "Mobi" and no "iPad" in its user agent, has no such row; full screen still takes a click
in it. The old app used the Presentation API instead (Chrome's picker of displays), whose page showed what the server
sent; the rewrite's output reads the presenting window's database on the same machine, which a presentation's page,
in a session of its own, likely cannot (not tried). Tested in `apps/web/test/outputWindow.test.ts`; not tried in a
Chrome with two screens.

**Ljud** under Utgångar (Lars, 2026-11-07, for AirPlay; `apps/web/src/live/soundOutput.ts`, `pages/live/SoundOutputRow.tsx`)
sends the sound to a device of the computer's, as an Apple TV used as a display through AirPlay or a projector's HDMI,
in whichever window plays it (`setSinkId`), kept for the computer. Only where the devices can be named and chosen
(the desktop app; not Safari, nor a browser that hides their names), with more than one. On an iPad the phone app's
AirPlay screen is the primary output, and iOS sends its sound with its picture (docs/phone-app.md "AirPlay").

Tested in `apps/web/test/playback.test.ts` (who plays: none, the first output, the next, back to the presenting
window after the grace, an output that reloads, one gone quiet, a presenting window that reloads; commands to the
primary; its state moved on), and in the e2e specs below.

## Video on the outputs

A video item (see [Video](media-and-files.md#video)) has one slide. When it goes live, the primary output plays
it from its start (`VideoEngine`, `apps/web/src/live/video.ts`), with its sound (above). Leaving the item stops it; the end of the presentation too. Släck (B) pauses it, picture and
sound, and showing the picture again resumes it where it was; a video paused by hand stays paused (Lars,
2026-10-31). A presenting window that reloads with no output open resumes it where it was, from the state it kept
beside the pointer in the tab (Lars, 2026-10-31). A controller's player sends play, pause and seek to the presenting
window (`video` messages, relayed like audio commands), which passes them on to the window that plays, and mirrors
what it reports (`RemoteVideo`). The player (`VideoPlayer`) under the item's slide on
the live page has play, pause, a seek bar and the time. When the item before
a video item goes live, a second element buffers the video, and the other output windows buffer it too, so it starts at
once.

**Other output windows, and the presenting window's live picture,** play the picture, muted, in an element of their
own over the still (`FollowingVideo`), streamed with its own token: the picture follows the video, under the overlay
and the black screen as on an output. The presenting window posts on the live channel, beside the
pointer, which video plays, whether it plays, its position and the moment (`Date.now()`, a clock both windows
share), on every play, pause, seek, stall and end, and the next video to buffer. Four times a second the output
works out where the video should be and plays up to 5 % faster or slower to get within 0.04 s, or seeks when it is
more than 0.3 s off (`follow`). After a seek while playing it waits until its clock moves (at most 3 s), and its
next seek aims ahead by how far behind the last one came out (`keepInStep`): in Safari on an iPad a seek stands still
for about half a second, so the output seeked anew at every check and its picture stood still (Lars, 2026-11-06). A
browser that will not start the video untouched (Safari on an iPad refuses even a muted one, NotAllowedError, in a window
nobody has tapped; Lars, 2026-11-07) gets "Tryck för att starta uppspelningen" over it: the tap plays it, and it
follows from there; the live picture has its controls there instead, and shows the still. An earlier build put the
playing element itself in the live picture: moving it in and out of the page made its sound stutter on an iPad (Lars,
2026-11-07), which is why the element that plays now stays on the output's page.

**A paired screen** gets the same state in its canvas (`canvas.slide.video`: hash, type, codec, playing, position,
`at`), streams the video itself, muted, from `/api/screen/{id}/video/{hash}` or `/api/display/{code}/video/{hash}`
(Range, `no-store`), and follows it the same way. The hub stamps `at` with the server's clock when the report
arrives, and every canvas event carries the server's time (`now`), so a TV whose clock is wrong still knows where
to be. Its stream answers only for the video on its canvas, and only if it is the video of an item in the
presentation the session shows, as for a picture (LIVE-R32). A screen whose browser cannot play the codec
(`canPlayType`; HEVC in most browsers off Apple and Windows' hardware) shows the still. **A public output**
(`/watch`) shows the still only, served as a picture of the presentation; it never streams the video.

Tested in `apps/server/test/video.test.ts` (three adapters: the stamped moment, the screen's video route, the still
to a public output and no video), `apps/web/test/video.test.ts` (`follow`, `expectedPosition`) and
`apps/desktop/e2e/video.spec.ts` (the output window plays it with its sound, the next video buffers, the live picture
follows muted, a paired screen in Playwright's Chromium follows and pauses with it, and an HEVC video shows its still
there while the output plays it; black pauses and resumes it; a reload of the presenting window and leaving the
presentation leave the output playing; a controller plays, pauses and moves it), and `apps/server/test/live.test.ts` (a video command reaches the owner only). How close
the sound and the output's picture stay on a real projector is not measured.

## Paired screens

A TV or a PC in the church opens `/display` at the server, the cloud's or the desktop host's, and shows a
session (spec 04 §5). It signs in to nothing and is no paired device; on a desktop host `/api/display/` and
`/api/screen` answer it like `/api/watch/`. Spec 04 has paired screens on the web host only (LIVE-R52); Lars
chose on 2026-10-27 to have them on the desktop host too, so a TV on the church's LAN works without the
internet. A screen draws the projector's canvas, as the output window does (`SlideView`, spec 04 §5 "same
rendering as `/live`"), and like every output never shows an error or reconnection screen (LIVE-R33). Two kinds:

- **A saved screen** is a row in `displays` of kind `screen` (organisation schema 9, no new column; an older
  app must update first, since it would list it as a public output). An admin adds it under Utgångar, Lägg till
  enhet, by the six digits the TV shows at `/display`; the TV is told the output's code, keeps it, and opens it from
  then on ([kiosk.md](kiosk.md), "Fasta utgångar: one list of devices"). A TV added before by its link,
  `/display?id={code}&name={name}`, keeps it (LIVE-R71). Its code
  is in the global index with the public outputs' (`watch_codes`), but each answers at its own path only. It is
  online while its page has a socket open (`/api/display/{code}/socket`, LIVE-R35); the live hub sends every socket which
  outputs are online, so Fasta utgångar shows Online or Offline and Utgångar can switch it on only then (LIVE-A21). A
  page that closes switches it off (LIVE-R24, LIVE-A20), once it has not come back for 15 s
  (`SCREEN_GRACE_MS`): a TV whose Wi-Fi blinks reconnects within that and stays on, and Lars chose on
  2026-10-27 that a blink should not count as a closed page. Back within 5 minutes of dropping
  (`SCREEN_REJOIN_MS`, Lars 2026-12-14), it is bound to its session again, if that session goes on and no other took
  the screen meanwhile (`apps/server/src/live-rejoin.ts`); its owner hears `rejoined` and switches it on. A
  window that had it chosen all along reports the same again (issue 124): until a report lists the screen, the server
  takes one without it for sent before the window heard. An app older than 2027-01-01 does not, so there the first
  switch-off may still come undone. Unbound, it shows its name. **When the server starts again** the bindings are in its database but who is connected is not, so
  the screens bound then are awaited (`OutputViewers`, `ownerBack`; issue 71, 2026-12-30): they count as online, and
  the 15 s start only once their session's owner has reported. Either may be back first: the TV gets its slide as it
  connects, and one the owner switched off meanwhile is missing from its report and let go. (The
  exception, with or without a restart, is a screen whose page the running server itself saw close, and stay away for
  the 15 s before the owner that was without the server reported again: back within the 5 minutes, it is taken for one
  whose owner has not heard yet, and is switched on though it was switched off meanwhile. One still awaited since the
  restart is no such screen.) Not from the start: the
  clock would run out before an owner that waits 30 s between its tries (LIVE-R51), and a timer in every woken
  organisation's object keeps it awake. Until its owner is back, such a screen shows Online also when it is off. An
  object that wakes from hibernation puts its open screens back from their sockets, and awaits none of those. A
  screen's stream is never
  refused as `full`: it does not count toward the 500, and one address (its /64 for IPv6) holds at most 10 streams on
  a screen's output (`SCREEN_STREAMS_PER_ADDRESS`), a newer one taking the oldest's place. A page told `full` asks
  again after 20 s, then 40 s, 80 s, 160 s and every 5 minutes, rather than stopping as `/watch` does.
- **A temporary screen** is paired for one session. `/display` asks `POST /api/screen` for a code: six digits,
  shown in three pairs as a kiosk's (four until 2026-12-16), unique among live codes and the codes kiosks waiting to
  be added show, good for 10 minutes and single use (LIVE-R28), and asks again every
  3 s until paired, getting a new code once the old one has run out. Its id is 32 random bytes, kept in the
  tab (`sessionStorage`), and is its only credential (ADR 0007 decision 5). Since an unpaired screen belongs to
  no organisation, it lives in the global tables (`screens`, `screen_tokens`, global schema 6), and a stream is
  found by its id at `/api/screen/{id}/socket`. "Anslut tillfällig utgång" under Utgångar pairs it, by the four
  digits typed into four boxes (`POST /api/live/screens/claim`; a wrong code counts against the address with
  the setup token and device pairing codes), or by a QR code of `/display?token={token}`: 32 random bytes,
  single use, 10 minutes, renewed every 8 minutes while the dialog is open and dropped when it closes. The TV
  that opens it is paired at once and its address becomes `/display`; the dialog learns which screen used the
  token by asking every 2 s. Either way the screen is switched on, as "Tillfällig skärm (n)". ✕, or the end of
  the session, lets it go: the TV gets `unpaired` and shows a new code. A screen nobody pairs is forgotten after
  a day. Handing out a code counts against the address (30 in 15 minutes), a new code for a screen whose code ran
  out too, so one machine can neither fill the table nor hold codes by polling; and one network (an IPv4 /24, an
  IPv6 /64) holds at most 20 codes at once (`PINS_PER_NETWORK`; the network kept in `screens.network`, global
  schema 15), the 21st asking getting 429 until one runs out. Six digits, as the TV shows them.

The other QR codes: a public output's (Visa QR-kod, with "Ladda ner som bild": `qr-{code}.png`, 24 pixels per
module, error correction M), remote control's on the live page, and device pairing's under Enheter (on the
LAN), whose code rides in the fragment, `/#pair={code}`, so no server sees it; the pairing page fills its form
from it and takes it out of the address. They are drawn in the page with `uqr` (no service sees a link), and
built against the host's LAN address on a desktop host.

**What a screen gets.** It has no database, so the owner reports, beside the public slide, the canvas
(`canvasSchema` in `live-protocol.ts`): the slide as data (a custom slide's with its page), the theme's id, and the
overlay's page, each page with the hashes of its pictures and cut to 20 KiB of JSON (`CANVAS_PAGE_MAX`, the
elements drawn last going first), so a report stays under its limit; null is black. The hub sends a screen `canvas` events and a public output `slide` events as before, so `/watch`
gets nothing new. A screen is bound to the session by an operator, as the projector is, so it gets what the
projector draws; what that adds to the public slide is the pages (a custom slide's, the overlay's) and "nothing
selected". Its pictures come through its own path (`/api/screen/{id}/image/{hash}`,
`/api/display/{code}/image/{hash}`): the slide's under the public output's rule (LIVE-R32), a custom slide's page's
if its canvas draws it and a custom slide of the presentation has it, and the overlay's only while that overlay is
the one the session's pointer has on and its page has that picture (LIVE-R34; `live-output-gate.ts`). An owner of
an older build sends no canvas: its screens draw the public slide on the canvas, without the overlay. A screen that is bound draws black while the
session is black, rather than waiting with its name, as `Display.razor`. So does a saved screen whose session
ended (the hub sends it a null canvas, not `idle`): the old app kept the pairing when the presentation stopped.
It shows its name again once switched off, or when its page is opened anew. The live socket has no version number:
the field is optional, as every field added before it, and the largest report is now 192 KiB, as it carries the
slide twice.

Tested in `apps/server/test/screens.test.ts` (three adapters: code, QR token, single use, letting go, a saved
screen online and off, another organisation; the canvas to a screen and the public slide to `/watch` from the
same session, an older owner, black, the overlay's picture to a screen and never to `/watch`, and a custom slide's
picture only if the slide is in the presentation) and
`apps/desktop/e2e/screens.spec.ts` (LIVE-A17 to A21, a TV played by Playwright's Chromium; the canvas, its theme,
black, and a picture item's picture); the server started again in `apps/server/test/live-restart.test.ts` (who is back
first, how late, on the test's clock), `apps/server/test/screens-restart.test.ts` (three adapters) and
`apps/desktop/e2e/server-restart.spec.ts` (the whole app, the presenter back first); a presentation stopped without the
server, with another window that has gone on with it, in `apps/desktop/test/live-windows.test.ts`; the QR codes in
`watch.spec.ts`, `remote.spec.ts` and, through `pair()`, `https.spec.ts`.

## Remote control

Every window that presents owns its session and drives its own outputs from its own state; only the
selection travels (ADR 0004, ADR 0007 decision 4). This holds for a browser as for the desktop app: there is
no server-side slide and no second kind of session. Each operator window keeps one WebSocket to
`/api/live/socket` (`apps/web/src/live/remote.ts`), reconnecting after 0, 2, 5, 10 s and then every 30 s
(LIVE-R51). Over it the owner reports its whole state on connect, on every reconnect and on every change
(LIVE-R47): presentation, device name, "Tillåt fjärrstyrning" and the pointer. Every member's window gets the
organisation's sessions as they change. A controller sends an absolute command (item, part, black); the server
forwards it to the owner's socket only, never queued (LIVE-R48), and refuses it while remote control is off or
the owner is gone. Whether it is off is the organisation's policy first (`org_settings` row `remoteControl`:
"Aldrig", "Presentatören väljer", the default, or "Alltid"), and the window's toggle only under "Presentatören
väljer"; the sessions everyone gets carry that result. The owner applies it if it still makes sense (presenting, item exists, not already showing;
LIVE-R49), whichever page is open (`apps/web/src/live/owner.ts`), and its next report is what everyone sees.
A controller's own click shows at once; each that the owner has not confirmed within 2 s gives a warning, and the page
shows the owner's last report again (`apps/web/src/live/remoteControl.ts`).

A controller knows whether its commands reach the server (`LiveLink.contact`; issue 73, 2026-12-30). It pings with each
command and, while its page shows, every 5 s (`LiveLink.watch`). When nothing at all is heard for 4 s after one, or the
socket is closed, there is no contact: the amber line at the top says "Ingen kontakt – ändringar når inte skärmen" and
a press is not sent, only told ("Ändringen nådde inte skärmen."), with nothing changed on the page. Whatever is heard
next, or a new socket, is contact again. While the presenting computer is the one gone silent, and the server has not
noticed, the server still answers: the line is the usual one, and each press gives the warning after 2 s.

The way back is any window's, but for one thing: no more than 5 s pass between two tries while a controller's page shows,
in a window that presents nothing (LIVE-R51). A socket is not closed for the lost contact, as the network may only be
slow, and a try on its way has 30 s to open. The price is that a network gone silent can take a minute or more to get
out of: the ping every 20 s closes a socket that left the one before it unanswered and was silent for 30 s, and the
browser may wait a while before it says that it closed (Chromium a minute, WebKit 5 s). The line is true all that time.
A shorter way was built and taken out again (2026-12-31): it needed a time for each case, and kept slow sockets, 11 to
15 s to open, from ever opening.

Two faults in any window's socket were put right on 2027-01-02 (issue 169). Silence alone closed it, and a browser runs
the timers of a tab out of sight once a minute: the ping came after 60 s, not 20, so a healthy socket was closed every
three minutes, and so was one on a computer that had slept. Now only an unanswered ping closes it. A dead one is still
found: within 40 s of waking, and within two minutes in a tab out of sight. And a try that got no answer was waited for
as long as the browser did: Chromium 4 minutes, WebKit without end (7 minutes tried). Now it is given up after 30 s. The
window lets go of it before it closes it, so that nothing that comes from it later counts, and there is never a second
connection. The next try waits up to 15 s more than it would have, by chance, as a network that comes back does so for
every window at once; a controller's page that shows keeps its 5 s. Tested in `apps/web/test/liveLink.test.ts` and
`controllerWatch.test.ts`, and against the server's own hub in `apps/desktop/test/live-windows.test.ts`.

A window's own session asks for none of this: its reports and its end (`own`, `endStopped`) are sent whenever the socket
is open.

Avsluta at a kiosk, and of an abandoned session, is done when the sessions list says so (`endSession` in
`remoteControl.ts`): the page is left first then, and warns when nothing has come within 2 s. An Avsluta, as any press,
from the first seconds of a silence is with the network already and may still arrive late, also
after a newer one sent on the next socket (LIVE-R48).

A report may arrive late too: the window lost its network, went on over a new socket, and the old one then delivers what
it held. It put an older slide on the screens until the next change (issue 181, 2027-01-02). The server ignores it when
both are true (`isLate` in `live-socket.ts`): its `rev` is behind the one saved, and a socket opened later owns the
session. Not `rev` alone, as it begins again: a tab loaded anew goes on from what it kept itself, and a kiosk counts from
0 each time it goes free. Nor the newer socket alone, as a duplicated tab shares its session with the first. The order
of the sockets is kept on them, so it holds while a Durable Object hibernates; the `rev` is in the database. Black and
overlays raise `rev`. What does not can still come late and be taken until the next report: the sound's and the film's
state, the outputs, "Tillåt fjärrstyrning" and an edit to the slide shown. So can a report that comes after Avsluta: the
session is gone, with nothing to compare with, and it starts again with the old slide, frozen once the old socket is
noticed gone. Tested in `apps/server/test/live-late.test.ts` (three adapters) and, with the window's own socket, in
`apps/desktop/test/live-windows.test.ts`.

**On the server** (`apps/server/src/live-hub.ts`) the same code runs in process on Node and in the
organisation's Durable Object. Sessions are rows in a server-only table, `live_sessions`, and which socket owns
which session is kept on the socket (a hibernatable socket's attachment), so a Durable Object may hibernate
between messages. Every hub call runs in the organisation's queue, so a live write never lands inside a
mutation's transaction. Only the user who first reported a session id may report it again. A lost owner
freezes the session (LIVE-R50): it stays, cannot be driven, and anyone in the organisation may then end it
("Avsluta presentationen"). One its own window stopped without the server is ended by that window once it is back
(`endStopped` in `remote.ts`; issue 71, 2026-12-30), as a sessions list has it still with its owner gone. Never one
another window has gone on with: that one counts the pointer's `rev` on (`resumedSession`), so a `rev` other than the
last the window heard for the session means that it is no longer its own to end. While the server takes the window's
lost socket for open, the window waits and the last slide stays, until the server notices or at most 4 hours after the
last slide change (LIVE-R42, LIVE-R43): only its owner may end it then, and a report to become that could take the
session from a window going on with it just then. Presenting again in that window and stopping ends it at once. A
window closed or reloaded before that ends nothing, nor does one that lost the server before it heard its newest slide
back: the session is frozen, as any lost one. Every tab that follows the presentation reports a session of its own, so
a tab closed while it goes on leaves one frozen. Avsluta ends those as well, by the same rule (issue 116, 2027-01-01):
the device keeps the ids of the sessions its windows presented (`gp.deviceSession:{id}`, a week; a key each, as two
tabs adding to one list at once lose one), and the window that stops ends those of them that are frozen with the same
presentation. Not as the tab closes: a reload looks the same, and a screen it had on would go black in the middle. The device that owned it keeps its id (`gp.ownedSession`), and an app started again
there asks "Fortsätta presentationen?" (`ResumeOffer.tsx`, `resumableSession` in the core): yes reloads the window
under that id, its slide and outputs, so the outputs are still its own and none asks "Ta över". Its pointer is newer
than any the device's windows have, so one that stopped the presentation without the server does not stop it here. After 2 hours without its owner, or 4 hours without a report from it (LIVE-R42),
it is ended when the sessions are next read. The server's log says when an owner that shows something was lost, and,
once it reports again, how long it was away as the device itself measured it (`awayMs` beside `state` in its first
report; docs/cloudflare.md, "Logs"). A screen whose session has not changed slide for 4 hours is let go
(LIVE-R43, `docs/assumptions.md`).
Starting and controlling need `ManagePresentations` (ADR 0007 decision 5), which every role has, so any
member may control, as LIVE-R38 says. The hub reads the policy on every command and every sessions list; after
a push of `setRemoteControl` it sends the sessions to everyone, so a running session follows at once. The poke
sockets are now tagged `poke` in the Durable Object, so a poke never goes to a live socket.

**Who keeps a socket** (`apps/server/src/live-session.ts`). Only a signed-in caller opens a socket, and only at
`/api/sync/poke` and `/api/live/socket`; any other upgrade is refused unopened, on Node and in the Worker, which never
hands one from an output, a screen, a video or a calendar feed to the organisation's object. A live socket's session
is checked again every minute (`LIVE_SESSION_CHECK_MS`): after its next message, and by a timer on Node and the
object's alarm in the Worker for a socket that sends nothing or only pings, which the Worker's runtime answers
without waking the object. Signing out, removing a member and changing their role check that user's live sockets at
once. A session that no longer holds closes the socket with 4401 (`session-ended`), and the page's reconnect is
refused. The server takes nothing more on a socket it has closed, also before the other end has answered the close,
and what that socket owned freezes at once (LIVE-R50), as when a window closes. A socket owns at most 16 sessions
(a window has one), so what the Worker saves on it always fits, and it is closed also if saving fails. On Node a
message over three times `LIVE_MESSAGE_MAX` closes the socket (1009) before it is read whole.

**In the app.** An admin sets the policy under Församlingen (`/admin/settings`, "Fjärrstyrning av
presentationer"). On the live page, "Tillåt fjärrstyrning" (it stays on for the window, LIVE-R39) has a QR code
button beside it, grey while off; under "Alltid" a line says everyone may take control in place of the switch,
and under "Aldrig" the section is gone. The QR code button opens the "Fjärrstyr presentationen" dialog
(`RemoteControlInfoDialog.razor`): the link, `/presentations/{id}?remote=true&session={id}`, as a QR code, and folded under it the link to copy and how to take
control from the app. The first time it is switched on on a live page, the dialog opens by itself. On a desktop
host the link has its LAN address. Under Presentationer every other
window of the organisation sees "Visas just nu · {name}" with "Ta kontroll" for each session that allows it
(LIVE-A27). The controller's live page has the amber banner, the same grid and the black screen,
no switches for this computer's own outputs, and "Bara datorn som presenterar kan stoppa presentationen." instead of Avsluta. With
several candidates it asks which; otherwise it says "Ingen aktiv presentation just nu", "Fjärrstyrning är inte
aktiverad av presentatören" or that the presenting computer lost contact. Tested in `apps/server/test/live.test.ts`
(three adapters), `remoteControl.test.ts` and `controllerWatch.test.ts` in `apps/web/test`, and
`apps/desktop/e2e/remote.spec.ts` (two desktops).

## Public outputs

An admin makes a public output under Följ med (`/admin/public-outputs`): a synced row in `displays` with a name and
a 7-character code from `abcdefghjkmnpqrstuvwxyz23456789` (LIVE-R30; at most 50 per organisation). Anyone
opens `/watch/{code}`, signed in or not, on a phone or a tablet. Since a viewer has nothing but the code, the
server keeps a global index of codes (`watch_codes`, global schema version 5), which it brings up to date after
a push that made, renewed or deleted an output (`apps/server/src/watch.ts`). A code another organisation
already holds is not taken over; with 31^7 codes that is unlikely, and "Ny kod" is the way out.

The presenting window chooses its outputs under Utgångar on the live page (kept for the window, as the
current app keeps its output configuration) and sends, with its live report, the slide as data: kind, text,
verses, picture hash, credits and theme id, never HTML (D25). It builds it from its own copy, so viewers see
what its projector shows; black and nothing selected are the waiting screen (LIVE-R14). One session per
output (LIVE-R23): taking an output from another presentation asks first ("Ta över"). The live hub keeps the
binding (`live_bindings`) and the viewers. `GET /api/watch/{code}/socket?v={viewer}` is a WebSocket: the
output's name and the organisation's first, then the newest state and every change, and `bye` before the server
closes it; the page pings every 15 s, and one silent for 45 s is opened again by the page and let go by the server
(LIVE-R35; on Cloudflare at the alarm's next look, every 5 minutes, so a screen gone without a word shows Online
that long). It was server-sent events until 2026-12-14, and Lars chose a socket since an open stream keeps a
Durable Object awake, billed by the second (docs/cloudflare.md, "What a church costs"): on Cloudflare the
socket hibernates and the runtime answers its pings, and the object puts its list of viewers back from the
sockets when it wakes (`apps/server/src/worker-viewers.ts`). The Node server opens it through the same route
(`apps/server/src/node-viewers.ts`). The old `/stream` went with it, while the app is in beta (Lars, 2026-12-14).
At most 500 viewers per output; a reconnect under the same viewer id (kept in the tab) replaces its
old socket and is never refused (LIVE-R36). So that one link holder cannot fill an output, a full one still lets a
viewer in, in place of the oldest stream of the address holding the most (its /64 for IPv6), when that is the
viewer's own address or holds more than its own would; that stream is told `full`. 500 phones from 500 addresses
still turn the 501st away, and a church's phones behind one address are never held back below the 500
(`OutputViewers.add`). Viewer counts reach the operators at most every 2 s.
`GET /api/watch/{code}/image/{hash}` serves a picture only while it is on that output (LIVE-R32), with
`private, max-age=3600` rather than spec 04's `public` (LIVE-R34), so no shared cache serves it after it left
the screen. The owner's report alone does not make a picture public: the server also checks that it is a
picture of an item in the presentation the session shows, so a changed client cannot publish any picture of the
library through an output. Guessing codes is slowed: an unknown code counts as a failure for the address (its /64
for IPv6), and after 20 in 15 minutes the address gets 429 for 15 minutes on every `/api/watch/` request
(`lookupThrottled`). Saved screens' `/api/display/` count apart, so phones guessing on the church's Wi-Fi do not lock
its TVs out. A real code never counts, however many viewers share an address; nor does a code an output had in the
last 30 days (after Ny kod or a deleted output; `retired_watch_codes`, global schema 15), which still answers 404, so
stale links do not lock anyone out; nor does what is no code at all (not 7 letters of the alphabet), refused before
the lookup. Rows of `auth_throttle` whose window and lock have run out are deleted, at most once a minute, by the
next failure counted. A frozen session keeps its last slide on the outputs; an ended one shows the waiting
screen. A new code or a deleted output disconnects its viewers at once, and their page says the code no
longer exists. On a desktop host, `/api/watch/` answers unpaired devices too (it is the one anonymous API).

The page (`apps/web/src/pages/Watch.tsx`) opens no database. It uses the theme's colours, fonts and
background, and sizes the text from the viewport, never larger than the theme's size (LIVE-R31):
`clamp(18px, min(size/1920·160 vw, size/1080·100 vh), size px)`, credits at least 11 px. As the size follows the
window, the browser's zoom hardly changes it on a computer, so Aa in the foot (`WatchFoot.tsx`) makes the text 1.5 and 2
times as large and then as it was; the choice is kept on the device (`watchTextSize.ts`). The foot stands still under the
text that scrolls and is measured in px: 68 high, 52 where the page is under 500 high. There the text has no margin above
and below either, so eight lines fit on an iPhone lying down; an overlay then covers more of the first of them (about 27 px,
14 before). Above a text made larger the overlay has a place of its own, so the text moves as it comes and goes. The waiting screen has the
organisation's name and "Texten visas här när den är på", true before the start and while it is black. One element
with `aria-live` says the slides' texts and the waiting screen's, and is never replaced, so a screen reader reads each new
text once (LIVE-R76); two slides in a row with the very same text are one to it, and to the scrolling. It is `noindex`,
and its title is the organisation's name. Tested in `apps/server/test/watch.test.ts` (three adapters),
`apps/desktop/e2e/watch.spec.ts` (a phone played by Playwright's Chromium) and `watch-text.spec.ts` beside it (the
sizes, the scrolling and what is read aloud, on slides the test sends). Not tried with a screen reader.

In the visitor's language (issue 68; LIVE-R80 to R82): the server reads the two settings in the organisation's own
database and puts `languages` in `meta` (`apps/server/src/live-meta.ts`), again after a push that changed them
(`LANGUAGE_MUTATORS`). The translations go with the slide from the presenting window: `live/slideTranslations.ts`, for
`live/owner.ts`, reads them with the core's `slideTranslationsView`, apart from `liveSlideView`, so neither the projector
nor the canvas has them, and a translation being written makes the projector read nothing. The same report carries the
screens' canvas, so it waits for them 150 ms at most and is sent again when they come later, and where no languages are
chosen they are not read. If that read fails, or the
field is wrong as the server gets it, the slide goes on without them (`publicSlideSchema`, `.catch(undefined)`): a slide
refused would leave every phone and screen standing. All languages go to every phone, which picks one
(`watchLanguage.ts`; the button and the list in `WatchLanguage.tsx`, "Visar originalet" in `WatchOriginal.tsx`). Languages that come by an
import of a zip reach a page already open when it connects again. Tested in `apps/server/test/watch-languages.test.ts`, the core's
`slide-translations.test.ts` and `live-protocol.test.ts`, the web's `ownerTranslations.test.ts` (slow and failing reads), and
`apps/desktop/e2e/watch-languages.spec.ts`, with `watch-languages-zoom.spec.ts` for a page zoomed in; the whole way from a
song to a phone in `watch.spec.ts`. Not tried by hand on an iPhone, an older Android or with a screen reader.

A slideshow's page and the overlay go the same way (issue 100, LIVE-R85). `slideTranslations.ts` asks the core's `pageTranslationsView` with the
texts as they are shown, so a translation always goes with what the phones see, also when the page is saved meanwhile. The view puts the page together in each
language, the original where a text has none, and names those lines (`originalLines`). The slide's and the overlay's are read side by side: one that fails or is
slow holds back neither the slide nor the other. `overlayTranslations: []` says that the overlay has no translation, which gives the button "Delvis
översatt"; the field left out says nothing. On the page `watchReading.ts` has each line's language and direction (`readingOf`, `overlayReadingOf`) and what the
button says (`inOriginal`). It is a new feature, `slideshowTranslations` ([new-features.md](new-features.md)): where it is off the server leaves out of what
it sends the guests what only says that something is not translated (`withoutOriginals`, in `LiveBible.event`), and the translations that are made go on. A showing keeps
the answer it began with. Tested in the core's `page-translations.test.ts`, the web's `watchReading.test.ts` and `ownerTranslations.test.ts`, the server's
`watch-languages.test.ts`, `watch-features.test.ts` and `live-features.test.ts`, and `apps/desktop/e2e/watch-pages.spec.ts`, the whole way from the translations to a phone and a TV among them. Not tried by hand
either, nor two languages on one slide with a screen reader.

A Bible slide's text in the visitor's language (issue 99, LIVE-R84) is the server's to find, as it has every Bible's text and a
device need not: `apps/server/src/live-bible.ts`, called by the hub. Which verses, and how they are the same in
another Bible, is in [Bibles and themes](bibles-and-themes.md#a-guests-own-bible). The order is what matters here. The
report is saved as it came and sent to every screen and phone; then, in a turn of its own (the hub's `later`, 0 ms), the item's
verses are looked up, all its slides at once, and the slide is sent to the public outputs again with them. `live_sessions` never holds them, so
nothing that reads the row (a screen's canvas, whether the slide changed) is any different. What is found is kept in memory for
the last 8 items, by the item's title and content, the settings and the Bibles' rows, so a change of any of them is a new look-up; a
Durable Object that slept looks up again. Whether a Bible is one that goes its own way takes a look into five of its books, so that is kept by the text's
hash, and asked once. A look-up is one turn, but for an item no Bible has where its title says: then whole Bibles are
searched, one a turn, so a slide shown meanwhile goes between them, and another item's takes its place. Nobody on a public output: nothing is looked up until someone comes. Without
`watchBibles`, all there is for a Bible slide is the three settings read. What fails is `live-bible-failed` in the log, by its kind and place alone.

A changed client can choose among the slides of its own presentation and nothing else: the item named must be a Bible item of
the presentation shown, its slide at that place must have the very text reported, and the text must be that of one of the organisation's
Bibles. Bibles chosen while a slide is shown come with the next slide. An item added a moment ago is the original until it has synced.

On the page, `watchReading.ts` says what a slide is to one who reads a language: `readingOf`, the text or the verses, the place, and the
language and direction of each; for songs too. The verses are drawn by `BibleText`, as on the slides. As the slide comes before its verses, the page would show the
original for some 10 ms: `useShown` keeps what was there until they come, 150 ms at most (the songs' limit, which for them is kept where they are
sent). It waits only in a language that `meta`'s `languages.bibles` names (`live-meta.ts`), so a church without chosen Bibles, or an older
server, has no wait. What writes `watchBibles` is among `LANGUAGE_MUTATORS` (`setWatchBible`, `setBibleLanguage`, `deleteBible`), so the open pages are told of a
change at once; a new mutator that writes it must be there too, or a page waits for nothing until it connects again. Where the server finds nothing at all for an item (its Bible removed or changed, or
the item not synced yet), it says so, `translations: []`: after the item's first slide, and with each one after it, so none of them is held back. Only a look-up
that fails (it is in the log) leaves the page to wait the 150 ms.

Measured in Chromium with the host's own server, five languages, 12 items' first slides each (2027-01-01), the network slowed by a proxy; ms, median / most:

| | The verses after the slide | Something new on the page after the slide | The original seen first |
| --- | --- | --- | --- |
| Lars's Mac | 9 / 28 | 10 / 29 | 0 of 12 |
| The processor 6 times slower | 7 / 18 | 15 / 38 | 0 of 12 |
| 3G, 300 ms and 50 kB/s | 52 / 69 | 53 / 69 | 0 of 12 |
| 2G, 600 ms and 6 kB/s | 437 / 567 | 155 / 158 | 12 of 12 |

A long delay alone makes no difference, as the two messages follow each other; it is how long the second takes to come through, 3.4 kB here. The
whole way, from two Bibles' files to a phone, is in `apps/desktop/e2e/watch-bibles.spec.ts`, and the wait there with the page's clock stopped. Not tried on a phone or with a screen reader.

Measured on workerd on Lars's Mac (2027-01-01), ten whole Bibles stored, five chosen (English, Russian, Arabic, Spanish, Polish), each slide its item's
first, so that all are looked up; ms, median / 95 %. The slide's own time varies as much between runs as between the rows.

| | The slide at a phone | Its verses after it |
| --- | --- | --- |
| None chosen, a slide each 30 ms (each 150 ms) | 3.2 / 5.2 (4.5 / 7.7) | – |
| Five languages | 1.4 / 2.1 (2.4 / 6.7) | 8.7 / 12.9 (11.4 / 22.6) |
| Items of 1.x, each 60 ms (each 400 ms) | 2.1 / 5.9 (6.7 / 9.5) | 18 / 27 (19 / 27) |
| The same, with a title that does not say the place | 9.8 / 23.5 (5.8 / 10.5) | – (101 / 117) |

So only an item of 1.x that someone has given another title holds the next slide up, by one Bible's search, 30 ms at most here; before the search was divided
it was 42 ms in the middle and 81 at most for every item of 1.x. An item gone back to has its verses with the slide. Not measured at Cloudflare. Tested in `apps/server/test/watch-bibles.test.ts` (three adapters)
and `live-bible.test.ts` (the order, and what fails).
