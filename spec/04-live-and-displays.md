# Live presentation and displays

All paths are relative to the repository root. `Shared/…` is never used as an abbreviation; paths are
written out in full.

## Overview

An operator opens a presentation, presses **Starta presentation** and from then on every slide tile
they press is put on the "live" output: projector windows on the same machine, TVs/screens elsewhere
in the building that are paired to the session, and public QR outputs that visitors follow on their
own phones. While live, the operator can black the screen out ("Rensa"), put an overlay (e.g. a
welcome text or an image) on top of whatever is showing, play audio, switch to a full-screen "stage
mode" built for foot pedals, and allow a phone/tablet to remote-control the presentation. A
presentation started on the desktop app runs locally (the desktop is authoritative) and is mirrored
to the server so phones and public outputs can follow it; losing the network freezes the outputs on
the last slide instead of blanking them. Being live is the most latency- and robustness-critical
part of the app: a congregation is looking at the result.

## Concepts

### Live session and session id
- A **live session** is the unit that "is presenting". It is keyed by a **session id**, not by user
  or presentation. One session presents at most one presentation at a time; the same presentation can
  be live in several sessions at once (e.g. a desktop in the hall and a browser elsewhere).
- Web: the session id is per **browser tab**: 8 lowercase hex chars kept in `sessionStorage['session-id']`
  (`GospelPresenter/GospelPresenter.Shared/wwwroot/utils.js:170-188`), falling back to a random 8-char
  id if storage throws (`GospelPresenter/GospelPresenter.Shared/Layout/MainLayout.razor:134-151`).
  It survives reloads of the tab, not closing it.
- Desktop (Electron): `DeviceSessionId.For(deviceTokenId)` = first 12 hex chars of
  SHA-256(`"session:" + deviceTokenId`) — stable across restarts, derivable by the server from the
  device token, never sent raw because it appears in anonymous image URLs
  (`GospelPresenter/GospelPresenter.Shared/Services/ISessionIdProvider.cs:24-40`,
  `GospelPresenter/GospelPresenter.Desktop/Services/DesktopSessionIdProvider.cs`).
- The session id lives longer than one presentation; state from the previous presentation can still be
  in it (see LIVE-R5).

### Live state of one session (server-side, in memory — `SharedAppState`, process singleton)
`GospelPresenter/GospelPresenter.Shared/State/SharedAppState.cs:54-63`

| Field | Meaning |
|---|---|
| `ActiveSession {OrganizationId, PresentationId, PresentationName}` | Present ⇔ the session is presenting ("active"). |
| `LiveSlide` | What the outputs render (table below). Default = empty, `ShowingPresentation`. |
| `ActiveOverlay {Text, ImageUrl, Id}` | Overlay on top of the slide, or none. |
| `RemoteControlEnabled` | Operator allowed phones to control this session. Survives Stop→Start in the same session. |
| `SessionAudio {Id, Parts[{PartId, AudioId, FileName, Url}]}` | Audio item whose `<audio>` elements the operator page hosts. |
| pending `AudioCommand {Action: toggle|seek|fade, AudioElementId, Position}` | One-slot inbox from a remote controller. |
| `CcliReportedElsewhere` | True for mirrored desktop sessions (device counts CCLI itself). |
| `lastAccessed`, `expired` marker | Idle eviction bookkeeping. |

`LiveSlide` (`GospelPresenter/GospelPresenter.Shared/State/LiveSlide.cs:3-19`):

| Field | Meaning |
|---|---|
| `Status` | `ShowingPresentation` or `ShowingBlackScreen` (the "Rensa"/blank state). |
| `ItemType` | Song, BibleText, Image, Audio, Slides (imported deck) — null = nothing selected yet. |
| `ProjectItemId`, `ItemPartIndex` | The selection: which item of the running order, which part (0-based). |
| `Text` | Song: plain text of the part. Bible: HTML of the part (rendered as markup). |
| `Credits` | Song: "Author · © Publisher · Year" (missing pieces dropped; `null` if none). Bible: the item title. |
| `ImageUrl` | Image/Slides: a session-scoped *live* image URL (`/api/live-images/{sessionId}/…`). |
| `SongPart` | The song part record (content, label, colour). |
| `Theme` | The resolved slide theme travels with the slide. |
| `SongId`, `SongName`, `CcliNumber` | For CCLI usage reporting. |

The **selection** (`ItemId`, `PartIndex`, black screen, overlay id) is the logical state; everything
else on the slide is derived from it by `LiveSlideBuilder` (below).

### Outputs (things that render a session)
1. **Local live window** (`/live?session=…`, role `Live`, numbered "Fönster (n)") — a browser tab or a
   native window on the operator's machine.
2. **External display** (`Extern skärm`) — one projector output per machine: a native window filling the
   second monitor (desktop), or a browser Presentation-API (Cast) receiver (web). Role `Projector`.
3. **Paired screen** (`/display`) — a browser on another device (TV, PC) bound to the session:
   either a **saved screen** (an org `RemoteDisplay` of kind `Screen`, opened at
   `/display?id=<code>&name=<name>`) or a **temporary display** (ad-hoc, paired with a 4-digit code or a
   QR token). Web host only.
4. **Public output** (`/watch/{code}`) — an org `RemoteDisplay` of kind `PublicQr`; any number of
   anonymous visitors (cap 500) follow over SSE.

`RemoteDisplay` entity (synced, `GospelPresenter/GospelPresenter.Shared/Models/RemoteDisplay.cs:8-31`):
`Id`, `OrganizationId`, `DisplayIdentifier` (the public 7-char code), `Name`, `Kind` (`Screen`=0,
`PublicQr`=1), `CreatedAt`, `ModifiedAt`, `Version`. Ordered by `CreatedAt`.

**Output bindings** (`RemoteDisplayState`, in-memory singleton,
`GospelPresenter/GospelPresenter.Shared/State/RemoteDisplayState.cs`): display id → session id; the
set of displays currently online; display names; pairing codes (code → display) and pairing tokens
(token → session). One display/output is bound to at most one session at a time.

### Mirrored session (desktop-owned, ADR 0004)
- `MirroredSessionState {PresentationId, PresentationName, RemoteControlEnabled, BlackScreen, ItemId,
  PartIndex, OverlayId, EnabledOutputs}` — what the device reports; `EnabledOutputs` = public-output
  codes the owner switched on, sorted ordinal and comma-joined; `null` = "not reported" (old client),
  not "none" (`GospelPresenter/GospelPresenter.Shared/Live/LiveSessionContracts.cs:21-36`).
- `MirroredSessionCommand {ItemId, PartIndex, BlackScreen, OverlayId}` — what a controller asks for;
  always absolute.
- Server registry entry `{SessionId, OrganizationId, ConnectionId, OwnerName, LastReported,
  OwnerLastSeen, OwnerConnected}` (`GospelPresenter/GospelPresenter.Web/Live/MirroredSessionRegistry.cs:25-32`).
- Desktop mirror status: `Off`, `Preparing` (syncing content up), `Mirroring`, `Waiting` (server
  unreachable) (`GospelPresenter/GospelPresenter.Client/Live/LiveSessionClient.cs:398-411`).

### Saved output configuration (per browser/app, not per org)
`localStorage['output-config'] = {enabledDisplayIds: string[], windowCount: int, presentationDisplay: bool}`
(`GospelPresenter/GospelPresenter.Shared/State/LiveOutputsState.cs:17`,
`GospelPresenter/GospelPresenter.Shared/wwwroot/utils.js:886-893`). Written whenever outputs change;
used to bring the same outputs back when the next presentation starts on this machine.

### Kiosk (new in 2.0)
New in the rewrite (Lars, 2026-12-15; docs/kiosk.md): the desktop app started in kiosk mode on a computer whose
one display is the projector, added to the organization as a device of its own (spec 01, "Kiosk"). It owns one live
session the whole time it runs, free (no presentation) or presenting, and its window is the output: the primary
output, which plays audio and video with their sound. Nobody presents at the kiosk; members control it from their
phones through remote control, after scanning the QR code it shows while free. Only a member controls a kiosk,
except where the organization turns on Styrning utan konto (docs/kiosk.md, "Without an account"): there a guest
without an account presents what is planned in the kiosk's room now (LIVE-R63 to LIVE-R68).

### Lifecycle of a session
`not presenting` → **Start** (slide cleared to black, session activated) → operator selects slides /
blanks / overlays (any number of times) → **Stop** (owner), or superadmin **End**, or idle eviction
(4 h), or abandoned-device reaping (2 h offline, mirrored only) → `not presenting`. A mirrored session
additionally has the sub-state *frozen* (owner disconnected; last state stays up, cannot be driven).

## Screens and flows

### 1. Operator page — `/presentations/{presentationId}` (authenticated; any org member)
Live-relevant parts only (editing the running order belongs to the *Presentations* area).
Not available on `/templates/{id}` (template mode never shows live controls).

- **Starta presentation** button (green, header on wide screens; floating round button bottom-right on
  < lg) — visible when not in template mode, not in remote mode and this tab's session is not active.
  Effect: live slide cleared to *black with nothing selected*, session activated with the presentation
  id + name, (desktop) mirroring begins in the background, screen wake lock requested
  (`GospelPresenter/GospelPresenter.Shared/Pages/Presentation.razor:696-720`). Double presses are ignored
  while a start/stop is in progress. The outputs restore themselves (see 1c).
- **Slide grid** (centre). Shows the parts of the *selected* item as 16:9 thumbnails. Tile states
  (`GospelPresenter/GospelPresenter.Shared/Components/Slide.razor` + `SlideGrid.razor:54-157`):
  - tile = live selection and session is showing (active and not black): red outline + pulsing
    "LIVE" badge;
  - tile = live selection but session not showing (not started, or black): sky-blue outline;
  - other tiles: no outline, hover outline (red if session showing, else blue).
  - Click/tap or Enter on a tile → that part goes live (LIVE-R10). Arrow keys/Home/End only move focus
    (LIVE-R40). Audio items show an audio player instead of tiles; an empty presentation shows an empty
    state ("Presentation.Empty"); an unselected item shows a random Swedish quote.
- **Sidebar running order**: a pulsing red dot marks the item that is live (only while active and not
  black). Selecting an item in the sidebar does **not** change what is live.
- **Dashboard / presentation lists**: a red "Live" pill on a presentation row that is active in *this
  tab's* session (`GospelPresenter/GospelPresenter.Shared/Components/Presentations/PresentationRow.razor:19-25`).
- **LivePanel** — shown while the session is active (and, in remote mode, the controller is "ready").
  Rendered twice: a fixed 288 px right column on ≥ lg, a floating collapsible card on < lg (collapsed
  card header shows a tiny live preview). Contents, top to bottom
  (`GospelPresenter/GospelPresenter.Shared/Components/Presentations/LivePanel.razor`):
  1. **Nu visas** — live preview (exactly what outputs show incl. overlay and black fade). 2.0: under it "Ingen
     utgång är på" while none is (LIVE-R74); on a phone the button under Släck says it (LIVE-R77).
  2. **Rensa** — blacks the screen; it does not toggle back. The button is invisible while black (LIVE-R13).
     2.0 (Lars, 2026-11-04): **Släck**, with a symbol of a screen struck through before the word (Lars, 2026-12-31; a black screen before); it works as Rensa did.
  3. **Utgångar** (hidden in remote mode) with hint text. Rows:
     - **Extern skärm** toggle — shown when the host has a second display (desktop), the browser has
       the Presentation API, or the projector is currently on. 2.0 (Lars, 2026-11-02): one switch for each display
       the app's window is not on, named by the operating system, several on at once; with none, "Annan skärm" (LIVE-R78).
       "Slå på utgångar automatiskt" (Mina inställningar, desktop app, on at first) switches them on as the
       presentation starts and as a display is plugged in, each as last left by hand, and closes an unplugged one's. On opens the projector window, off closes
       it; the toggle shows whether the window is open, so closing it some other way (its close button,
       the OS) turns it off. Unplugging the display does not close the window, so the toggle stays on.
       (Rewrite, 2026-10-28: always shown; with one display it opens a window, and in a browser a popup
       window rather than a Presentation-API receiver. A browser notices a popup closed by hand within
       0.5 s, and an operator page reloaded in a browser shows it off until switched on again, which
       takes the open popup back by its name.)
     - one toggle per saved **screen** (web only): green icon when bound, grey when online, faded and
       disabled with an "offline" icon when offline and not bound.
     - one toggle per **public output**: shows "{0} enheter"/"{0} enhet" (green when > 0) while bound
       to this session; when bound to another session shows "Visar {presentation}". Turning on
       an output bound elsewhere opens **"Ta över utgången?"** with "“{0}” visas på “{1}”. Bara en
       presentation åt gången kan visas på en utgång. Om du tar över följer alla som tittar den här
       presentationen i stället." (or the *Unknown* variant) → **Ta över** / Avbryt.
     - one row per open live window "Fönster (n)" with ✕ (Stäng fönster).
     - one row per ad-hoc paired display "Tillfällig skärm (n)" with ✕ (Koppla från).
     - **Lägg till utgång** menu: **Fönster** (opens a live window), **Anslut tillfällig skärm** (web
       only; pairing dialog, §8). Failure to open a window → toast "Presentationen kunde inte visas".
  4. **Overlays** (only if the org has overlays; collapsed by default): one toggle per overlay, at most
     one active (LIVE-R15).
  5. **Fjärrstyrning** (collapsed by default; hidden in remote mode and on hosts without the
     capability): toggle **Tillåt fjärrstyrning**; the first time it is switched on in this panel
     instance the *Fjärrstyr presentationen* dialog (§9) opens automatically; an info button re-opens
     it (disabled while off). (Rewrite, LIVE-R38: hidden under the policy Aldrig; under Alltid the
     toggle is replaced by "Alla i församlingen kan fjärrstyra presentationen." and the info button is
     always enabled.)
  6. Hidden `<audio>` elements for the session's audio (operator only).
  7. (The old app's **Scenläge** button; gone in 2.0, §3.)
  8. **Avsluta presentation** (red) — or, when stopping is not allowed (controller of a device-owned
     session), the text "Bara datorn som presenterar kan stoppa presentationen."
- **Stop** (`Presentation.razor:774-809`): closes Presentation-API connections and tells all live
  windows of the session to close, sets the slide black, deactivates the session (or, for an
  abandoned mirrored session, ends it fully), stops mirroring, releases the wake lock, re-registers the
  selected audio item as non-live session audio. Outputs are released by following the deactivation
  (LIVE-R25), whoever caused it.
- **Session expired dialog** — when this tab's session was evicted for inactivity: "Visningen
  avslutades" / "Presentationen stängdes automatiskt på grund av inaktivitet." [OK].
- **Presentation edited elsewhere** — another circuit/MCP changes the presentation → page reloads it and
  toasts "Presentationen har uppdaterats" (not for the tab's own edits). Reloading keeps the selected
  item; if something is live, the live item is selected instead (`Presentation.razor:1094-1104`).

### 1b. Audio during live
- Selecting an Audio item shows one player per audio part (file name, play/pause, seek bar,
  current/total time, **Tona ut** (fade-out) button). Selecting it does **not** change the projected
  slide.
- The selected audio becomes the session's audio and keeps playing while the operator moves on to
  other items; it is replaced only when another audio item is selected
  (`Presentation.razor:1385-1402`). Starting one part pauses and rewinds the other parts of the same
  item. Fade-out: 5 000 ms, ease-out cubic, then pause, rewind to 0, restore volume
  (`GospelPresenter/GospelPresenter.Shared/wwwroot/utils.js:1112-1144`). While dragging the seek bar
  the audio is muted, unmuted 150 ms after the last move.
- Audio plays **only on the operator's machine**; outputs and public viewers never play audio. The rewrite plays
  it, and a video's sound, in the first output window opened on that machine, picture and sound from one element,
  or in the presenting tab while no output window is open; paired screens and public viewers stay silent (Lars,
  2026-11-07).
- Remote controller: its own players are muted mirrors; play/pause, seek (with position) and fade are
  relayed to the presenting tab, which executes them on its elements
  (`Presentation.razor:1168-1172`, `:1285-1288`).

### 1c. Output restore on start (`LiveOutputsState.AttachAsync`)
On becoming active, the operator page first **discovers** live windows already open for this session
(native launcher list, or a BroadcastChannel roll call answered within 400 ms on the web) and adopts
them keeping their numbers; only if none are open does it **restore** the saved configuration: bind
each saved display id that still exists (screens only if online; public outputs always) and is not bound
to any session, open `windowCount` live windows, and turn the external display on if it was on
(`GospelPresenter/GospelPresenter.Shared/State/LiveOutputsState.cs:128-192`, `:471-513`).

### 2. Remote control mode — `/presentations/{id}?remote=true[&session={sessionId}]`
Entry points: dashboard card **Ta kontroll** (one card "Visas just nu" + presentation name or "Aktiv
presentation" per remote-enabled session in the user's active org, excluding the viewer's own tab
session, a frozen one (LIVE-R50: its owner gone; Lars, 2026-12-15) and a free kiosk (LIVE-R53); `GospelPresenter/GospelPresenter.Shared/Components/Dashboard.razor:34-56`, `:241-253`), or the
QR/link from §9.
- Amber banner "Fjärrstyrningsläge – du styr en aktiv presentation". While the controller has no contact with the
  server it says "Ingen kontakt – ändringar når inte skärmen" instead, in the same form and colour, and goes back by
  itself (new in the rewrite, issue 73, 2026-12-30). No contact: the connection is down, or the
  server has been silent for 4 s after it was asked for a sign of life. The page asks with every command and, while it
  shows, every 5 s, so silence is told within 9 s though nobody presses. Not before there is a session to control.
- Session resolution (`Presentation.razor:566-578`): candidates = active sessions of this presentation in
  the user's active org (sorted by session id). `session` from the URL wins if it is a candidate;
  else a single candidate is taken; else (several) a picker "Den här presentationen visas på flera
  ställen. Välj vilken du vill styra." with one button per session labelled with the device name, or
  "Presentation {n}". Re-resolved whenever any session starts or stops.
- Not ready states (instead of the grid):
  - owner device offline: "Datorn som presenterar har tappat kontakten. Det som visades ligger kvar;
    den går att styra igen när den är tillbaka." + hint and red **Avsluta presentationen** button
    (ends the abandoned session, releasing its outputs);
  - no session: "Ingen aktiv presentation just nu";
  - remote control off: "Fjärrstyrning är inte aktiverad av presentatören".
- Ready: the controller sees the same grid and LivePanel (without Utgångar, Fjärrstyrning, audio
  engine), and its clicks write to the *presenter's* session directly (optimistic). Without contact a click changes
  nothing on the controller either: toast (warning) "Ändringen nådde inte skärmen.", not started over while it shows,
  nor in place of "Datorn som presenterar har inte bekräftat…" (below) before that has shown its 3 s. The same for
  sound, video and ending. Ending (a kiosk's or an abandoned session) counts once the sessions list says that it is
  no longer shown: the controller of a kiosk goes to the start page first then. Not within 2 s: the page stays, with
  the same toast as for a slide change that is not confirmed.
- Stop is offered when the presenter is a browser session (it then stops it for real); for a
  device-owned session it is replaced by the "Bara datorn som presenterar…" text.
- For a mirrored session, 2 s after a slide change of the controller's that the owner has not reported since,
  toast (warning), each time (1.x: once): "Datorn som presenterar har inte bekräftat ändringen. Kontrollera vad som
  visas på skärmen." (`Presentation.razor:492-559`), and the controller shows what the owner last reported. The 2 s
  run from the oldest change without an answer, so quick clicks do not put the warning off. Sound and video show only
  what the owner reports, and give no such warning.
- Template mode ignores `remote`.

### 3. Stage mode — removed in 2.0
The old app's stage view (`StageView.razor`, `?stage=true`) is gone from 2.0 (Lars, 2026-11-01): the live page does
the same on a phone and a tablet, and the band follows rather than drives. It may come back if a church needs it. An
old link with `?stage=true` opens the presentation as usual. A clicker's keys work on the live page (shortcuts below).

### 4. Live window / projector — `/live?session=&windowId=&role=&index=&title=` (anonymous)
- Black page; the slide is scaled to `min(vw/1920, vh/1080)` and centred (letterbox/pillarbox in
  black) (`GospelPresenter/GospelPresenter.Shared/Pages/Live.razor:21-39`).
- Renders the session's slide + overlay + black fade, live, on every session change.
- First click/tap anywhere requests fullscreen (once). Requests a screen wake lock.
- No error bar and no reconnection UI (LIVE-R33). Document title = `title` query value.
- Closes itself when the session is not active or expired, or when told to over the
  `gospel-live` BroadcastChannel (window id or whole session).
- Desktop: opened as a native Electron window; with ≥ 2 monitors the window goes frameless + kiosk onto
  the first display not hosting the operator window, otherwise a normal 1280×720 window. Title
  `"Gospel Presenter Projector — {title}"` (not localized)
  (`GospelPresenter/GospelPresenter.Desktop/Services/ElectronLiveWindowLauncher.cs:42-115`). MAUI: a
  second app window (no display choice; fails gracefully if multi-window unsupported).

### 5. Paired screen — `/display` (anonymous)
`GospelPresenter/GospelPresenter.Shared/Pages/Display.razor`
- `?id=<code>&name=<name>` (saved screen): registers itself *online*; not bound → shows its name
  (large) and the Gospel Presenter logo, no code. The operator turns it on from the LivePanel.
- No `id` (temporary display): a display id is kept in `sessionStorage['ad-hoc-display-id']`; shows
  optional name, "Parkopplingskod", a 4-digit code in huge mono font, "Ange denna kod i Gospel
  Presenter för att ansluta denna skärm", logo. The code is regenerated when expired (checked every
  minute; valid 10 min). `?token=…` (from the QR) pairs immediately and the URL is rewritten to
  `/display`.
- Bound and session active: same rendering as `/live`. Bound but session not active: plain black.
  Unbound again (temporary): a new code is shown.
- Click requests fullscreen. No error/reconnect UI.

### 6. Public output viewer — `/watch/{code}` (anonymous, not a Blazor page)
`GospelPresenter/GospelPresenter.Shared/Components/Presentations/PublicWatchPage.razor`,
`GospelPresenter/GospelPresenter.Web/PublicOutputEndpoints.cs`
- 404 if no `PublicQr` output has this code (screens' codes also 404).
- Black page, `noindex`, zoom allowed, tab title = organisation name (fallback "Gospel Presenter").
- Waiting screen (never a blank page): three pulsing dots, the organisation's name (fallback the output's),
  "Texten visas här när den är på", in at least 4.5:1 on black, in light and dark alike. The same before the start and
  while it is black, so the text is true of both (Lars, 2026-12-31; the old app: the output's name, "Väntar på att
  sändningen ska börja"). Shown when nothing is broadcasting, the slide is black, nothing is selected yet, or
  rendering failed.
- Slide: theme background/colours/fonts; text reflows and is sized from the viewport and by the visitor (LIVE-R31);
  images `object-contain`; overlay text centred near the top at 60 % white, over the text at its normal size and
  in a place of its own above one made larger. Eight lines of a song are seen whole on an iPhone lying down. A text taller than the screen scrolls, by
  the keyboard too, and each new text starts at its top.
- The foot, still under the text that scrolls: the credits at the left, **Aa** at the right, which makes the song or the
  Bible text larger (LIVE-R31). Aa is there only with such a text: not on the waiting screen, nor with a picture, a video's still
  or an overlay on its own. It is drawn in the text's colour, shadow and outline, so it is seen in every theme.
- Where the organisation translates its songs (spec 02 SONG-R59), the foot has the **language** too, furthest to the right
  and on the waiting screen and under a picture as well (LIVE-R80), a song comes in it (LIVE-R81), a Bible text (LIVE-R84), a
  slideshow's page and an overlay (LIVE-R85) too, and **Visar originalet** stands over the foot's row when it does not (LIVE-R82), or
  **Delvis översatt** when only some of it does (LIVE-R85). Otherwise nothing on the page is different.
- Over the cap: "För många enheter tittar just nu. Försök igen om en liten stund." and the stream stops.
- Localised per request (Accept-Language); slide fragments are not localised.

### 7. Admin › Skärmar — `/admin/displays` (policy ManageRemoteDisplays = Admin, SuperAdmin)
`GospelPresenter/GospelPresenter.Shared/Pages/Admin/Displays.razor`
- Section **Skärmar** (hosts with paired displays = web): list name, Online/Offline (live), **Visa
  länk**, **Ta bort**. Empty: icon, "Inga skärmar tillagda", description, **Lägg till**. Loading:
  "Laddar...".
- Section **Publika utgångar** (hosts with public output = web + desktop): name, "Visar {0}" when
  bound to an active session, viewer count "{0} enheter/enhet", **Visa QR-kod**, **Ta bort**. Empty:
  "Inga publika utgångar" + **Skapa publik utgång**.
- Add dialog: name (required, trimmed; Ctrl+Enter submits, Esc closes) → creates, then opens the
  link/QR dialog for the new one.
- Screen link dialog: QR + copyable URL `{server}/display?id={code}&name={name}` ("Länk kopierad").
- Public QR dialog: QR of `{server}/watch/{code}`, **Ladda ner som bild** (`qr-{code}.png`, 24 px per
  module, ECC M), copyable URL, and under a line "Om koden har spridits dit den inte hör hemma kan du byta
  ut den mot en ny." with **Ny kod** with confirmation "“{0}” får en helt ny kod. Alla utskrivna
  skyltar och sparade länkar slutar fungera, och alla som tittar just nu kopplas bort. Detta kan inte
  ångras." → toast "Ny kod skapad" and the dialog closes; error → "Common.ErrorOccurred".
- Delete: confirm dialog "Är du säker på att du vill ta bort skärmen {0}?" (no trash). Delete and
  regenerate immediately disconnect viewers and unbind the old code.
- URLs are built against the *server* address even on a device host.

### 7b. Fasta utgångar: Enheter (new in 2.0)
Lars, 2026-12-16 (docs/kiosk.md, "Fasta utgångar: one list of devices"): the saved screens and the kiosks are one
list, and what a device is follows the device, never a choice (LIVE-R69 to LIVE-R73).
- Group **Enheter**: one row per saved screen and kiosk, an icon of a screen and the name; under the name a kiosk
  says "Kiosk · Ledig", "Kiosk · Visar {presentation}" or "Kiosk · Offline", a saved screen what it shows
  ("{presentation}") or "Offline", with no word for its kind. Last row and a + in the bar: **Lägg till enhet**.
  Empty: "Inga enheter än", "Lägg till det som ska visa presentationen.", **Lägg till enhet**. The group is on Utgångar,
  above Följ med; it was the group Fasta utgångar.
- **Lägg till enhet**: "Skriv koden från enheten", six boxes, one per digit, in three pairs as every device shows
  its code ("81 63 88", Lars, 2026-12-16; the sixth digit sends it), and "Öppna {server}/display på enheten som ska
  visa presentationen. Där syns en kod." A kiosk's six digits, or a scan of its QR code, add a kiosk; the six digits
  `/display` shows add a saved screen. The server never shows one code on a TV and a waiting kiosk at once, so the
  digits alone say which it is. Then **Ansluten**, a picture of the screen, "Enheten visar samma bild som den
  som presenterar." for a screen, and **Namn**; a screen's page also says "Ska enheten spela upp presentationen
  själv? Den behöver vara en kiosk." Wrong or expired: "Ogiltig eller utgången kod", boxes cleared.
- **A device's page** (tapping its row): a picture, Online or Offline, **Namn**. A kiosk adds the row **Kiosk** with
  "Spelar upp presentationen med ljud och video, och styrs från andra enheter.", **Lokal** (LIVE-R64; Ingen, or
  one of the church's rooms, saved at once), **Skriv ut QR-kod** (LIVE-R66) and **Koppla från** (spec 01,
  AUTH-R22). A saved screen: **Ta bort enhet**.

### 8. Pairing dialog — "Anslut tillfällig skärm" (web only)
`GospelPresenter/GospelPresenter.Shared/Components/Presentations/PairingCodeDialog.razor`
- **Skanna QR-koden**: QR of `{server}/display?token={token}`; token single-use, valid 10 min,
  regenerated every 8 min while open, invalidated on success or close.
- **Eller anslut manuellt**: 1) copyable `{server}/display` URL, 2) four one-digit boxes (numeric,
  auto-advance, paste spreads digits, Backspace goes back, ←/→ move, Enter submits, Esc closes);
  auto-submit when complete. Wrong/expired: "Ogiltig eller utgången kod", boxes cleared.
- Success (either path): green check "Skärmen är ansluten" / "Enheten är nu ansluten och visar
  presentationen."

### 9. Remote control info dialog — "Fjärrstyr presentationen"
QR + collapsible copyable link `{server}/presentations/{id}?remote=true&session={sessionId}`, and a
collapsible explanation with a mock-up of the dashboard **Ta kontroll** card
(`GospelPresenter/GospelPresenter.Shared/Components/Presentations/RemoteControlInfoDialog.razor:110-121`).

### 10. Superadmin › Aktiva sessioner — `/admin/sessions` (policy ManageOrganizations)
Every active session on the server across orgs: presentation name (or "Presentation utan namn"),
org name · owner ("Webbläsare" / device name / "Enhet") · session id; badges "Datorn är inte nåbar",
"Fjärrstyrning", "{0} utgångar"; **Avsluta** with confirmation "{name} stannar för alla som tittar, och
skärmarna och de publika utgångarna som den använder släpps." Empty: "Ingen presenterar just nu."
Live-updates on start/stop/presence. (Connected-users page belongs to the *Administration* area.)

### 11. Kiosk — the desktop app in kiosk mode (new in 2.0)
One window, full screen on the only display, no menu, no bar, the cursor hidden. Esc and every other key do
nothing, and there is no way out in the app (docs/kiosk.md, "No way out in the app"). So the installed app; run in
development (`GP_KIOSK=1`) it is an ordinary window with the keys and the menu (Lars, 2026-12-17: a Mac's app
switcher was gone while it ran). It is in one of three states:
- **Not added:** "Anslut till Gospel Presenter" (Lars, 2026-12-15: neither "församling" nor "sånger" on the kiosk), a QR code and the six digits (spec 01, AUTH-R20), and under them "En admin
  skannar QR-koden eller anger koden i Gospel Presenter, under Fasta utgångar".
- **Free:** a QR code, "Skanna för att presentera", under it six digits (LIVE-R61) with "Eller ange koden under
  Visning", and the kiosk's name small. Under the policy Aldrig, in place of the QR code and the digits:
  "Fjärrstyrning är avstängd i inställningarna".
- **Presenting:** the slide as an output window draws it, black included; never the QR code.

### 12. A kiosk's page — `/kiosk/{kioskId}?code={code}` (authenticated; any member; a guest, LIVE-R65) (new in 2.0)
The page the kiosk's QR code opens. Not signed in: the sign-in, then back here (where Styrning utan konto is on, the
guest's choice below instead, with the sign-in under it). Signed in but not a member of the kiosk's organization
(`GET /api/kiosks/{id}`, a kiosk's name for any member, answers 403): a guest where the kiosk takes guests (Lars,
2026-12-16), else "Be en admin om en inbjudan", and nothing reaches the kiosk. A kiosk removed (Koppla från, 404): "Den här kiosken finns inte längre.
Skanna QR-koden på skärmen igen." No answer at all: "Kunde inte nå kiosken…". A failed open says Skanna QR-koden igen
above the choice, after Byt presentation too. Closing Inställningar after `/kiosks/add` lands on the start page.
Otherwise, by the kiosk's state:
- **Free:** the presentation of today's event nearest in time as one large button, its name and time on it, and
  "Visa fler" under it, which opens the organization's presentations, upcoming first. With no event today, the list
  at once. Choosing one opens it on the kiosk (LIVE-R55), and the phone lands on the controller's live page (§2).
- **Presenting:** what it shows, with "Ta kontroll" (§2), "Byt presentation" (the choice above) and "Avsluta".
- **Offline:** "{name} är inte ansluten. Prova igen när den är på." (the guest page too, §12).
- **The code too old** (LIVE-R54), while free: "Skanna QR-koden igen".
- **No code** (a member from the printed QR code, §13), while free: "Ange koden som visas på skärmen",
  and the six digits under the QR code (LIVE-R61) stand in for the link's code. The kiosk checks them as the choice
  opens; refused, the page says "Fel kod. Ange koden som visas på skärmen." with the boxes empty again.
- **A guest** (LIVE-R65), not signed in where Styrning utan konto is on: a sheet as iOS's for pairing a device
  (Lars, 2026-12-16): the kiosk's icon, its name and a label, "Pågår nu" ("Börjar snart" before the event's start);
  the event planned in the kiosk's room now in a card, its name and time (with the end when it has one); "Visar
  presentationen i {name}. Du styr den härifrån."; and at the foot one large button, "Styr presentationen", without
  Visa fler. Logga in sits in the top right corner, out of a stranger's way. Tapping the button opens it, and the
  phone lands on the controller's live page (§2) without editing. With nothing planned, the label "Inget just nu",
  "Inget planerat här just nu", and Logga in as the foot's button with "Med konto kan du visa andra
  presentationer." under it. Offline: the label "Inte ansluten". For members only (LIVE-R63): "Den här kiosken
  styrs bara med konto." and Logga in at the foot.

### 13. The printed QR code — `/kiosk/{kioskId}` (anonymous) (new in 2.0)
The page a printed QR code at the desk opens (LIVE-R66), to take over the presentation planned here now, or to open
it on a free kiosk. It is §12's guest sheet, with the label "Visas nu" on a presenting kiosk, and it says "Skriv in
siffrorna som syns i {name} för att styra den." over a box per digit: the six under a free kiosk's QR code, or the six
a presenting kiosk shows in pairs when asked (LIVE-R66), with "Ser du inga siffror? Visa dem igen" at the foot; the
right digits land on the
controller's live page (§2) without editing. Wrong: "Fel kod. Ange koden som visas på skärmen." Too many failures
(LIVE-R67): "För många försök. Försök igen om en stund." Nothing a guest may have (LIVE-R66): "Inget planerat här
just nu". A phone signed in as a member, or any phone while Styrning utan konto is off (after the sign-in): the
kiosk's page (§12), which on a free kiosk takes the six digits under its QR code in place of the link's code.

### Keyboard shortcuts during live
A letter, a number and `.` do nothing where one-character shortcuts are turned off (PLAT-R29); the rest work always.

| Where | Key | Effect | Source |
|---|---|---|---|
| Presentation page | `a` / `F2` / `Delete` | add item / rename / remove (with confirm) | `Presentation.razor:991-996` |
| Sidebar | ↑/↓, Home/End | change selected item (not live) | `ListNavigation.cs` |
| Slide grid | arrows (all four step one tile), Home/End | move focus only | `SlideGrid.razor:394-403` |
| Slide grid | Enter (focused tile) | put slide live | `SlideGrid.razor:366-369` |
| Live page (2.0) | ↵ (on the page, a row or a slide; anywhere once a slide is ready) | the slide made ready, outlined in blue, the outline gone after; with none ready, the next slide (Lars, 2026-11-07: an outline always there that moved by itself was hard to follow) | `pages/presentation-editor/useEditorKeys.ts` |
| Live page (2.0) | ↵ after Tab | the slide Tab went to, whichever is made ready ("Tryck Enter för att visa" is not shown meanwhile), or the button Tab went to, pressed; → ← ↑ ↓, a number or a clicker's key after Tab give ↵ back to the page. Never Avsluta where Starta put the focus (PLAT-R26): ↵ there is the page's until Tab is used (issue 76) | same, `ui/focusFrom.ts` |
| Live page (2.0) | → ← ↑ ↓ | make a slide ready and move it, a slide sideways, a row up or down as the slides stand (as Finder's icons); nothing shows until ↵; on the slide shown the blue wins, VISAS still says it | same |
| Live page (2.0) | ⌘↑ ⌘↓ (Ctrl on Windows) | mark the previous or next item, as the sidebar's (not live), its first slide made ready | same |
| Live page (2.0) | a number | that slide of the marked item made ready, "Tryck Enter för att visa" on it and its number lit; each tile shows its number (as ProPresenter's and PowerPoint's number and ↵). A digit within a second of the one before joins it, as a TV's remote, unless the item has no slide of that number: then it starts over (3, 5 is slide 5); a number with no slide makes none ready | same |
| Live page (2.0) | Escape | a number typed, then the slide made ready, let go | same |
| Live page (2.0) | ⌘. (Ctrl+.) | Avsluta presentation, asked first, its button the default; also in ⌘K | same |
| Live page (2.0) | Space PageDown | next part at once, into the next item too: a clicker's keys; in a phone's Markera Space presses a button that Tab went to (PRES-R44) | same |
| Live page (2.0) | PageUp | previous part at once | same |
| Live page (2.0) | `b` `B` `.` | black screen, as Rensa: only blanks; a part or an arrow shows one again (decided 2026-10-27; `.` is a clicker's blank key, from the old stage mode) | same |
Stage keys are ignored while focus is in INPUT/TEXTAREA/contenteditable; default action prevented.
`?` (global help) lists the page's shortcuts (*Navigation/Shortcuts* area).

## Rules and invariants

### State and selection
- **LIVE-R1** All live state is held per session in memory on the server/host process; it is not
  persisted to the database and is lost on restart. `GospelPresenter/GospelPresenter.Shared/State/SharedAppState.cs:54-63`
- **LIVE-R2** Writes are idempotent: writing an equal slide, the same overlay, clearing an absent
  overlay, re-activating with the same presentation, enabling an already-enabled remote control raise
  no change notification. Audio commands are the exception (every command is delivered).
  `SharedAppState.cs:121-122`, `:155-156`, `:168-169`, `:229-230`, `:283-284`, `:335-343`
- **LIVE-R3** A slide is built from a selection only (`LiveSlideBuilder`), by the same code on every
  host: Song → part `PartIndex` of the arranged parts (item's arrangement, else the song's first
  arrangement); if the song is missing from the library, parts are reconstructed from the item's saved
  parts. Image → part ordered by `SortOrder`, live org-image URL `full` variant. BibleText → part
  `PartIndex` (in stored order), credits = item title. Slides → part ordered by `SortOrder` whose content
  is the page number → live slides-page URL. Audio → no slide (null) in 1.x; the rewrite gives an audio item one
  slide, the theme's background with nothing on it, which plays the file while it is shown (Lars, 2026-11-06). `GospelPresenter/GospelPresenter.Shared/Services/LiveSlideBuilder.cs:82-172`
- **LIVE-R4** Building a slide always sets `Status = ShowingPresentation` (selecting a slide un-blacks
  the screen), sets the theme, and an out-of-range part still moves the selection but leaves
  text/image/song fields empty (renders as an empty themed canvas). `LiveSlideBuilder.cs:157-171`;
  `GospelPresenter/GospelPresenter.UnitTests/Services/LiveSlideBuilderTests.cs:96`, `:188`
- **LIVE-R5** Start clears the live slide to black with nothing selected before activating, so the
  previous presentation's slide can never be one press away. `SharedAppState.cs:140-141`; `Presentation.razor:706-707`
  2.0 (Lars, 2026-12-20): Start leaves the session blacked out as Släck does, not only with nothing shown, so Släck
  rests and the live picture shows Släck's own symbol with "Välj något att visa" under it (not "bild": a song, a Bible text, a video or a sound is chosen too; no word for the
  state; "Släckt" only for a screen reader), at Start and after Släck alike, also while another item is chosen,
  until a slide is picked. Släck is Blank in English; "svart" and "black" are not used, as they may be read as
  negative (Lars, 2026-12-20).
- **LIVE-R6** Selecting an audio item never changes what is projected, except in stage mode where
  picking an audio item blacks the screen. The rewrite instead shows and plays audio alone, as a video (Lars,
  2026-11-06): its slide shown puts the theme's background on the outputs and plays the file from its start; any
  other slide shown stops it; Släck pauses it and the slide shown again plays on. `Presentation.razor:1437-1438`, `:746-751`
- **LIVE-R7** Song credits format: non-empty of [Author, "© "+Publisher, Year] joined by " · ";
  none → no credits line. `LiveSlideBuilder.cs:193-205`
- **LIVE-R8** Song text is rendered as plain text (HTML-encoded, `white-space: pre-wrap`); Bible text is
  rendered as HTML. `GospelPresenter/GospelPresenter.Shared/Components/Presentations/SongSlide.razor:17-26`; `BibleTextSlide.razor:13`
- **LIVE-R9** Selecting a slide while a session is active also updates the session's presentation
  id/name if the operator opened another presentation in the same tab (one session moves to the other
  presentation). `Presentation.razor:1440-1441`; `SharedAppState.cs:409-416`
- **LIVE-R10** Selection is per client; only what is *showing* is shared. Other operators/controllers
  do not have their selected item moved by live changes, except stage mode. `Presentation.razor:1299-1320`;
  `GospelPresenter/GospelPresenter.UnitTests/Components/LiveSelectionFollowTests.cs:92-115`

### Black screen and overlays
- **LIVE-R11** Black screen keeps the selection; un-blacking (selecting any slide; Rensa and `b` only blank) returns to
  content. Outputs fade to black over 500 ms (black layer above overlay). `SharedAppState.cs:174-183`;
  `GospelPresenter/GospelPresenter.Shared/Components/Presentations/LiveDisplay.razor:25`
- **LIVE-R12** Stop leaves the slide black (selection kept) then deactivates. `Presentation.razor:811-818`
- **LIVE-R13** The "Rensa" buttons (panel and stage) are hidden while black; the way back is selecting a
  slide (in stage mode also next/previous; `b`/`.` only blank, decided 2026-10-27). `LivePanel.razor:67`; `StageView.razor:113-117`
- **LIVE-R14** Public outputs show the waiting screen (not black) while black or before anything is
  selected. `GospelPresenter/GospelPresenter.Shared/State/PublicOutputBroadcaster.cs:85-89`
- **LIVE-R15** At most one overlay per session; toggling the active one clears it, toggling another
  replaces it. Overlay = optional text (top-left, 40 px, 60 % white, text-shadow, `pre-line`) and/or
  image (full canvas, `object-contain`) above the slide; outside the theme. `Presentation.razor:1456-1471`;
  `GospelPresenter/GospelPresenter.Shared/Components/Presentations/OverlayView.razor:11-27`
- **LIVE-R16** An overlay stays when slides change and when the screen is blacked (it is under the
  black layer). Stop does not clear it explicitly. `LiveDisplay.razor:12-25`
  2.0: Rensa switches the overlay off, and a slide shown again after it switches on the overlay its item carries, as
  entering the item does (Lars, 2026-11-02: a song marked to always show its overlay shows it again at once).
  The shown item's own overlay, changed while it is live, takes effect at once: the new one shows if the outputs show
  the item's old one or none, a manual choice of another staying (Lars, 2026-11-02).

### Rendering
- **LIVE-R17** Fixed 1920×1080 canvas, uniformly scaled; padding 80 px left/right/top, 144 px bottom;
  content centred; overflow clipped — there is **no** shrink-to-fit. `GospelPresenter/GospelPresenter.Shared/Components/Slide.razor:29-31`;
  `GospelPresenter/GospelPresenter.UnitTests/Support/SlideTextFitEstimator.cs:5-20`
- **LIVE-R18** Default text style (75 px, Tahoma stack, weight 400, line-height 1.4, #ffffff, centre, no
  shadow; shadow = `0 0.06em 0.18em rgba(0,0,0,.65)`); credits 40 px, line-height 1.2,
  `rgba(255,255,255,0.4)`, left, absolutely positioned 32 px from bottom, 80 px from sides. Fallback theme
  "Classic": song bold 700, Bible left-aligned, black backgrounds. `GospelPresenter/GospelPresenter.Shared/State/SlideTextStyle.cs:15-32`;
  `GospelPresenter/GospelPresenter.Shared/State/SlideTheme.cs:48-73`. (Themes themselves: *Themes* area.)
- **LIVE-R19** Background by type: Song → song background; BibleText → bible background; Image/Slides →
  media background (letterbox colour); background image with optional black scrim 0–100 %, cover or
  contain. `SlideTheme.cs:30-35`, `:94-114`
- **LIVE-R20** Song part label (if any) is shown on grid tiles and in stage mode, never on outputs.
  `SongSlide.razor:27-33`; `GospelPresenter/GospelPresenter.Shared/Components/Presentations/LiveSlideView.razor:8-17`
- **LIVE-R21** Theme change of a presentation while live is pushed onto the current slide immediately
  (projectors, stage, public). `Presentation.razor:1220-1232`; `Sidebar.razor:509-514`
- **LIVE-R22** Item/part content edits are **not** pushed onto the current live slide; the new text
  appears at the next selection (see Open questions). `Presentation.razor:1234-1246`

### Outputs and bindings
- **LIVE-R23** One output ↔ at most one session. Turning on a public output bound to another session
  requires confirmation ("Ta över"); restoring a saved configuration never steals a bound output;
  a mirrored owner takes outputs over without confirmation; nor does a device that resumes its own frozen
  session (LIVE-R50), since the outputs are still that session's. `LivePanel.razor:635-652`;
  `LiveOutputsState.cs:498-501`; `GospelPresenter/GospelPresenter.Web/Live/MirroredSessionProjector.cs:92-96`
- **LIVE-R24** Only the owning session may unbind a display (`DisableDisplay` checks owner); forced
  unbinding happens when a saved screen goes offline, on admin delete/regenerate, on idle >4 h, or on
  session expiry (paired screen disconnects itself). A saved screen switched off for being offline (away longer
  than the 15 s grace) is bound to its session again when it comes back within 5 minutes of dropping
  (`SCREEN_REJOIN_MS`), while that session still exists and no other session has taken the screen meanwhile; the
  owner hears `rejoined` and switches it on again (up to two reports sent before it heard do not drop it). It answers
  with a report even when that is the same as its last, so the first time the operator then switches the screen off
  counts (issue 124, 2027-01-01). A
  screen deleted or given a new code meanwhile comes back to no session. Later than that, it shows its name and the operator switches it on (new in the rewrite, Lars 2026-12-14).
  After the server started again, a saved screen that showed a session is not taken for offline because it has not
  connected yet: it stays bound and listed as online, and its 15 s count from the first report of the session's
  owner. A screen that report does not list, switched off meanwhile, is unbound at once and does not come back (new
  in the rewrite, issue 71, 2026-12-30). The exception, with or without a
  restart: a screen whose page the running server itself saw close, and stay away for the 15 s before the owner that
  was without the server reported again, is bound again as above when it is back within the 5 minutes, also when the
  owner switched it off meanwhile, since the server cannot tell that from an owner that has not heard yet. One not
  heard from since the restart is no such screen.
  `RemoteDisplayState.cs:169-182`, `:205-219`, `:233-241`; `Display.razor:241-245`
- **LIVE-R25** When a session stops (any cause) the operator host closes all its live windows (also
  ones it did not open, via a session-wide close message) and Presentation-API connections, without
  overwriting the saved configuration. `LiveOutputsState.cs:265-334`
- **LIVE-R26** Live windows are discovered rather than remembered; a reloaded operator page adopts the
  open windows (keeping their numbers; next number = max+1) instead of opening a second set; restore
  happens once per session even though two panels attach. Window numbers of a failed open are reused.
  `LiveOutputsState.cs:128-263`; `GospelPresenter/GospelPresenter.UnitTests/State/LiveOutputsStateTests.cs:49-430`
- **LIVE-R27** Saved configuration is rewritten on every output change (toggle, window open/close,
  projector on/off); a window closing because the presentation stopped does not rewrite it.
  `LiveOutputsState.cs:455-469`; `LiveOutputsStateTests.cs:266`
- **LIVE-R28** Paired screens: pairing code = 6 digits, shown in three pairs (Lars, 2026-12-16; 4 digits in [1000,
  9998] until then), unique among live codes and the codes of kiosks waiting to be added, one code
  per display (new code replaces old), valid 10 min, single use. Pairing token: 32 random bytes,
  base64url, valid 10 min, single use. `RemoteDisplayState.cs:14`, `:39-96`
- **LIVE-R29** Saved-screen online status is per open `/display?id=` page; closing that page unbinds it.
  Temporary displays stay registered across reloads of their tab. `Display.razor:143-153`, `:273-279`
- **LIVE-R30** Public output codes: 7 chars from `abcdefghjkmnpqrstuvwxyz23456789`, globally unique
  (unique index), up to 8 retries; max 50 outputs (screens + public) per org; name ≤ 200 (DB). Create/
  delete/regenerate require ManageRemoteDisplays; listing requires ViewPresentations; all org-scoped.
  `GospelPresenter/GospelPresenter.Shared/Services/DisplayIdentifiers.cs:16-20`;
  `GospelPresenter/GospelPresenter.Shared/Services/RemoteDisplayService.cs:38-150`;
  `GospelPresenter/GospelPresenter.Shared/AppConstraints.cs:43`
- **LIVE-R31** Public slide text size = `clamp(18px, min(size/1920·100·1.6 vw, size/1080·100 vh), size px)`
  (credits and overlay min 11 px; overlay base 40 px); never larger than the theme size, until the visitor makes it so:
  Aa (§6) multiplies the text's size, not the credits' or the overlay's, by 1.5, then 2, then 1 again (Lars, 2026-12-31;
  WCAG 1.4.4, as the size follows the window and so not the browser's zoom). Aa's accessible name says the size:
  "Textstorlek: normal", "större" or "störst". The choice is kept on the device (`localStorage['watch-text-size']`);
  where that is refused it lasts until the page closes.
  `GospelPresenter/GospelPresenter.Shared/Components/Presentations/PublicSlideView.razor:88-116`
- **LIVE-R32** Public output broadcasts only while bound **and** the bound session is active; otherwise
  `idle`. Image requests through `/api/watch/{code}/image/...` are served only under the same condition,
  scoped to that session's org. Visitors never see the operator's session id (URLs rewritten).
  `PublicOutputBroadcaster.cs:54-72`, `:107-122`; `PublicOutputEndpoints.cs:136-168`
- **LIVE-R33** Output surfaces (`/live`, `/display`) never show error or reconnection UI; the last
  rendered slide stays. `GospelPresenter/GospelPresenter.Shared/Layout/LiveLayout.razor:20-23`;
  `GospelPresenter/GospelPresenter.Web/Components/App.razor:48-55`; `GospelPresenter/GospelPresenter.Shared/wwwroot/app.css:192-198`
- **LIVE-R34** Live images `/api/live-images/{sessionId}/{org-image|overlay|slides}/…` are anonymous but
  served only while that session is active, from the session's org; `Cache-Control: public,
  max-age=3600`. `GospelPresenter/GospelPresenter.Web/Program.cs:798-850`

### Public output socket (the old app: SSE)
- **LIVE-R35** `GET /api/watch/{code}/socket?v={viewerId}` (a screen's: `/api/display/{code}/socket`,
  `/api/screen/{id}/socket`), a WebSocket: 404 unknown code, 400 missing `v`, 426 a request that is no
  upgrade. Sends the current state first, then each change as JSON (`meta`, `slide`, `canvas`, `idle`,
  `full`, `unpaired`), and `bye` before the server closes it. The page pings (`{"type":"ping"}`) every
  15 s and the server answers `{"type":"pong"}`; silent for 45 s, the page opens it again and the server
  lets it go (on Cloudflare at its next look, every 5 minutes: each look wakes the object, Lars 2026-12-14). On Cloudflare the runtime answers the ping, so the organisation's object sleeps between
  slides (Lars, 2026-12-14: an open SSE stream kept it awake and billed). The old app's SSE stream,
  `/stream` with `:ping` every 15 s, is gone, with no time for old pages (Lars, 2026-12-14: the app is in
  beta). `PublicOutputEndpoints.cs:23`, `:62-131`
- **LIVE-R36** Viewer identity = random 16-hex id in the tab's sessionStorage (`watch-viewer-id`);
  reconnect/reload replaces the entry (counted once). Cap default 500 per output
  (`Settings:PublicOutputMaxViewers`); an already-registered viewer is never rejected. Stale after
  2 min without a successful ping. Each viewer queue holds 1 event (drop-oldest: only the latest state).
  Viewer-count notifications throttled to ≤ 1 per 2 s per output with a trailing update.
  `PublicWatchPage.razor:74-90`; `GospelPresenter/GospelPresenter.Shared/State/PublicOutputState.cs:32-33`, `:46`, `:61-92`, `:161-188`
- **LIVE-R37** The slide HTML is rendered once per output per change and shared by all viewers; only
  outputs with ≥ 1 viewer are rendered. A render failure sends `idle`. `PublicOutputBroadcaster.cs:93-104`, `:148-158`

- **LIVE-R76** What a screen reader reads aloud on the page: each new text once, whole, from one element
  (`aria-live="polite"`, `aria-atomic`) that stays for as long as the page and whose text alone changes: the slide's, the waiting
  screen's, "För många enheter…" or a code that does not exist. The same text told again (a new connection, a change of overlay or
  size) is not read again. The organisation's name, the credits and Aa are outside it; an overlay's text has an element of its own.
- **LIVE-R80** The visitor's language (issue 68). With translation languages chosen (SONG-R59), `meta` has
  `languages: { original, translated }`, before the first slide, and is sent again to open pages when an Admin changes them.
  Only public outputs get it, never a screen. The page offers the original and the translated ones, each by its own name.
  It is read in the language chosen on the device (`localStorage['watch-language']`) if it is offered; else the first of
  the browser's languages that is, the region aside, Norwegian of either kind as bokmål; else the original. One chosen that is
  not offered here stays kept. The list stands open at the first visit, until something is chosen or "Visar originalet" opens its box,
  but is closed from the start where the browser's language so found is the original (Lars, 2027-01-01). Closed, a globe with the
  language's name opens it, whatever is shown: on the waiting screen and while it is black, and under a picture or a video's
  still, which then gives the foot its place (Lars, 2027-01-01: one can always change it later). The chosen language is in
  sight in the list. Zoomed in or with larger text the song is always seen: the list takes what room is left and scrolls. On a page
  lower than 300 px, a phone's zoomed in, the closed foot scrolls by itself too, from its top at each slide: the globe is first
  in it, whole and seen beside the song, and "Visar originalet" last (Lars, 2027-01-01: the globe can always be reached). The
  page's own words are Swedish for Swedish, English for every other language, until someone who knows them has read them in those; where the browser's
  language is not offered, as on a page without languages. Arabic, Persian, Hebrew, Urdu and Sorani turn the page, and
  each text says its language and runs its own way: a translation its language's, whatever it begins with.
- **LIVE-R81** A song's slide carries `translations: [{ lang, text }]`, every chosen language's, so the language is changed without
  a network. Only a translation that goes with the original as it is now (SONG-R62): one to be looked over never leaves the
  presenting device. They take at most 12,288 characters as JSON; where they do not all have room, whole ones are left out,
  the last language first. Anything wrong with them leaves them out and never holds the slide back: where they take more than 150 ms
  to read it is sent without them, and again when they come, if it is still the one shown. The projector, the
  screens and the presenter get nothing of them.
- **LIVE-R84** A Bible text in the guest's language (issue 99, Lars 2027-01-01). An Admin chooses which Bible a guest reads in,
  by language (`org_settings`' `watchBibles`, `{ lang: bibleId }`); until then nothing is different. Then a Bible slide on a public
  output gets, for each language offered (LIVE-R80) that has a Bible chosen, the same verses out of it, as
  `translations: [{ lang, text, verses, credits }]`, and `lang`, the language of the Bible the slide itself is from, where that is known, and
  `places: { sv, en }`, the slide's own place named in each, for who reads the slide itself. `verses` are whole verses with that Bible's own
  numbers; a verse split over two slides is whole on both. `credits` is the place and the Bible's abbreviation, "Psalms 51:1 · WEB": the book's name
  is Swedish for Swedish, English for every other language.
  - The choice is the group **Bibel i Följ med** under Organisationens inställningar, after Översättningar (SONG-R71), for those with
    `ManageOrganizationSettings`, which the server checks; not seen until there is a language to translate to. A row for each language offered, the songs' own
    first: a menu of the Bibles in that language (BIBLE-R18) and Ingen, which is what each is from the start; where there is no such Bible, "Bibel saknas",
    which opens Biblar. Under it always: "Bibeltexter kan läsas på de här språken i Följ med. Sidan är öppen för alla som har länken. Organisationen
    ansvarar för att bibeln får visas där. Att den får visas i lokalen räcker inte alltid."
  - A Bible that is removed, or said to be in another language, is chosen no more, also if it comes back. A language taken out of Översättningar keeps its
    choice, as its translations are kept (SONG-R64), and nobody reads in it meanwhile. A change is told to the open pages at once; the slide shown follows it at
    the next one. The export has the choice; an import takes it only where each Bible comes with it or is there, in its language.
  - A Bible known to divide or order verses in its own way (BIBLE-R17) never has an answer, so it cannot be chosen, and the row says why: "{namn} kan
    inte visas i Följ med. Den delar in verserna på ett eget sätt, så det går inte att veta säkert vilken vers som är vilken."
  - Never a verse that is not surely the same: if one on the slide is missing there, or its number there is not certain, or which verses
    the item has cannot be told, the whole slide is the original, never some of each. A psalm's heading that has no number there is left out.
    A Bible in the language of the slide's own is not used.
  - The server reads the verses, from the organisation's own Bibles, and only for a slide that is the item's in the database: one of
    the presentation shown, with the very text reported. Nothing a client sends with a Bible slide in these fields goes on.
  - The slide never waits: it is sent first, as it came, and again with the verses, with the same `rev`. The item's other slides then
    have them from the start. A Bible that does not read is left out, and the rest come. Screens and the projector get nothing of it.
  - One choice of language is for songs and Bible texts alike. The page shows the verses with their numbers as on the original (small, raised, held to
    the first word) and `credits` in the foot's place for them, in the theme's own colours. Not there in the guest's language: the original, with
    "Visar originalet" (LIVE-R82).
  - The original is not seen for a moment first: `meta`'s `languages` has `bibles`, those of the languages with a Bible chosen that the
    organisation has, and in one of them the page keeps what it showed until the verses come, 150 ms at most as for a song, counted from the first slide that waits.
    Then the original is shown, and the verses when they come. Everything else is shown at once: a slide that has its verses or is
    told to have none (`lang` alone), a song, black, and every Bible text from a server that says nothing of `bibles`.
  - Each text says its own language and runs its way: the verses the guest's; an original its Bible's (`lang`), or the songs' where that is not known, and
    so for "the original" in LIVE-R82. The place is in the language its book is named in, for an original too (`places`); a title someone has
    given the passage stays as it is. So where an English Bible is on the screen, one who reads Swedish gets the Swedish Bible chosen, also where
    nothing says that the one on the screen is English, and one who reads English reads the original, "Psalms 3:1-2 · WEB", without the button.
- **LIVE-R82** "Visar originalet" with an ⓘ (Lars, 2026-12-31), in the middle of the page on a row over the credits and the
  buttons, on a phone lying down on their row: when the slide has text, is no picture or video, and the language read is not the
  original and has no translation here; for a Bible text too. A press opens a box: "Det finns ingen översättning att visa
  just nu. Du ser texten på det språk den är skriven på." It is closed by the button, a press beside it, Escape, and always when
  the slide changes, to one with the same text too (`slide` has the pointer's `rev` for it). With a
  translation the button is not seen but keeps its place, so the foot stands still. It is never there for one who reads the original, has chosen it or not.
- **LIVE-R85** A slideshow's page and an overlay in the guest's language (issue 100, Lars 2027-01-02), as a song (LIVE-R81), from the
  translations of their texts ([custom-slides.md](../docs/custom-slides.md#translations)).
  - A page with some of its texts translated has those, and the rest as they were written, in the order the page is read: from the top
    down, then from the left. The same for an overlay. Each text stands for itself, so they may be mixed, as a Bible text never is (LIVE-R84). One to be
    looked over counts as not translated. A page with no text translated is the original, with "Visar originalet" (LIVE-R82).
  - The button says "Delvis översatt" where some of what is shown is in the guest's language and some is not, and its box "En del av texten är inte
    översatt än. Den delen visas på det språk den är skriven på." The slide and the overlay count alike: an overlay that is not translated
    gives the button over a song that is. Where nothing shown is translated it says "Visar originalet", over a picture too.
  - A text without letters, "18:30", is the same in every language: never missing, and its figures stand as they were written in Arabic too.
  - The slide carries `overlayTranslations: [{ lang, text }]` beside `translations`, and in either a text in part translated has
    `originalLines`, the numbers from 0 of its lines that are in the original, so each line says its language and runs its own way. Without
    `overlayTranslations` (an older app, or they could not be read in time) nothing is known of the overlay, and the page says nothing of it.
  - Only what is shown now leaves the presenting device: no other page, no translation to be looked over, nothing of what is missing but the
    original's own lines, no ids. Slide and overlay share LIVE-R81's 12,288 characters, the slide first. A page whose text in a language is longer than
    5,000 characters, or has no room, is the original there: nothing is cut.
  - Anything wrong with the overlay's leaves the slide and its own as they are. Text on a PDF's page is not shown here, in any language.
  - Off in production until Lars has approved it ([new-features.md](../docs/new-features.md)): a guest is then told nothing of what is not
    translated, and the translations that are made are shown all the same. A showing keeps what it began with.

### Remote control
- **LIVE-R38** Remote control requires: same active organisation, session active, presenter's toggle
  on. No role/permission beyond org membership (any `User` can control). Off ⇒ "Fjärrstyrning är inte
  aktiverad av presentatören". Controller cannot manage the presenter's outputs or remote toggle.
  `Presentation.razor:566-609`; ADR `adr/0004-mirrored-desktop-live-sessions.md` (Authorization)
  (Rewrite, 2026-10-29: an admin sets a policy for the whole organisation under `/admin/settings`,
  "Fjärrstyrning av presentationer": **Aldrig** (no toggle; every command refused), **Presentatören väljer**
  (the default; the toggle as above) or **Alltid** (no toggle; every session may be driven). The server
  applies it whatever a window reports, and a change reaches running sessions at once; it needs
  `ManageOrganizationSettings`, Admin and SuperAdmin. Refused under Aldrig shows the same text as off.)
- **LIVE-R39** The remote-control toggle persists across Stop→Start in the same session; it is reset
  only by switching it off or session eviction. `SharedAppState.cs:247-250`, `:533` (Rewrite: it is kept
  under Aldrig and Alltid too, and counts again when the policy goes back to Presentatören väljer.)

### Keyboard
- **LIVE-R40** Arrow keys in the slide grid never put a slide live; only Enter/click does.
  `SlideGrid.razor:365-371`; `GospelPresenter/GospelPresenter.UnitTests/Components/KeyboardNavigationTests.cs:175`
- **LIVE-R41** (Stage mode's stepping; the stage view is gone in 2.0, §3.)

### Lifetimes and timeouts
- **LIVE-R42** Session idle eviction: a session untouched for `Settings:SessionTimeoutMinutes` (default
  240) is removed entirely (slide, overlay, activation, remote toggle, audio); any read or write counts
  as a touch (an open projector keeps it alive). Swept on every touch and every minute by the reaper
  timer. Eviction raises "presentation stopped". `SharedAppState.cs:502-565`;
  `GospelPresenter/GospelPresenter.Shared/SharedServicesSetup.cs:17`
- **LIVE-R43** Paired display binding idles out after 4 h without activity (activity = a slide change on
  its session while displayed). `RemoteDisplayState.cs:15`, `:117-123`
- **LIVE-R44** CCLI: a song slide (with CCLI number) continuously live ≥ 10 s is reported once; any slide
  change before resets the timer; not counted on the server for mirrored sessions (device counts).
  `SharedAppState.cs:459-500` (reporting itself: *CCLI* area)

### Mirrored desktop sessions (ADR 0004)
- **LIVE-R45** The device is authoritative; the projector runs from local state and starts immediately on
  Start regardless of network; content is synced (full sync + media sync) **before** the first report,
  retried with backoff 1,2,4,8,16,30 s… for as long as the presentation lasts.
  `GospelPresenter/GospelPresenter.Client/Live/LiveSessionClient.cs:81-159`
- **LIVE-R46** Hub `/hubs/live-session` accepts device tokens only; session id and org come from the token,
  never from the message. `GospelPresenter/GospelPresenter.Web/Live/LiveSessionHub.cs:20-106`
- **LIVE-R47** Owner sends its whole state on connect, on every reconnect, and on each change (only if
  different from the last sent). Server rebuilds the slide from its own copy of the presentation; an
  unknown presentation is ignored (session not activated); an unknown item leaves the slide; overlay not
  found → cleared. `LiveSessionClient.cs:279-313`; `MirroredSessionProjector.cs:28-168`
  New in the rewrite (issue 181, 2027-01-02): a report that the network held on the owner's old connection, with fewer
  changes counted (`rev`) than the newest, is ignored while a connection opened later reports the same session.
- **LIVE-R48** Controller writes on the server are forwarded to the owner as absolute commands only
  if they differ from the owner's last report (in presentation, item, part, black, overlay); not while
  a report is being applied; not while the owner is offline (dropped, not queued). Remote-toggle and
  output changes are never commands. A controller without contact sends none, neither then nor later, and shows none
  as made (issue 73); one sent as the network went silent may still arrive late, also after a newer one,
  and is then applied last.
  `GospelPresenter/GospelPresenter.Web/Live/LiveCommandForwarder.cs:41-63`;
  `GospelPresenter/GospelPresenter.Shared/Live/MirroredSessionStateReader.cs:16-46`
- **LIVE-R49** The device applies commands regardless of which page is open; a command for a session
  that is not presenting, or naming an item it doesn't have, is ignored; a command equal to what is
  showing is not re-written. `GospelPresenter/GospelPresenter.Client/Live/LocalSessionProjector.cs:31-115`
- **LIVE-R50** Disconnect freezes: session stays active, outputs stay bound, controllers see "offline"
  and lose controls. Only owner `EndSession`, an explicit End from a controller/superadmin when the owner
  is offline, or the reaper (owner offline ≥ `Settings:AbandonedSessionMinutes`, default 120, checked every
  1 min) end it; ending releases bound outputs and the CCLI exemption. A deactivation on the server while
  the owner is still connected is undone by the owner's next report. A device that starts the app again and
  last owned a session that is now frozen asks "Fortsätta presentationen?"; yes reopens the presentation under the
  same session, at its slide and with its outputs (no "Ta över", LIVE-R23), no leaves it frozen as before. Nothing
  happens without an answer (new in the rewrite, Lars 2026-12-14). A presentation stopped while the server was away is
  ended as its window reaches the server again and the server knows that its owner is gone, unless the window presents
  anew by then; the window must be open until then. One that another window has gone on with meanwhile is that
  window's, and is never ended so (new in the rewrite, issue 71, 2026-12-30). Each tab of a browser with the
  presentation open has a session of its own, and a tab that is closed leaves it frozen: stopping the presentation in
  any window of that browser ends those too, with the same presentation, and their outputs with them. Until then they
  stay as they are. Another computer's are never ended so, nor another browser's (new in the rewrite, issue 116,
  2027-01-01). The server logs an owner lost while it shows a
  presentation and, when it reports again, how long it was away; never whose it was or what it showed (new in the
  rewrite, issue 67, 2026-12-30).
  `LiveSessionHub.cs:70-82`; `GospelPresenter/GospelPresenter.Web/Live/AbandonedSessionReaper.cs:33-48`;
  `MirroredSessionProjector.cs:178-191`; `GospelPresenter/GospelPresenter.Web/Program.cs:247-255`;
  `GospelPresenter/GospelPresenter.IntegrationTests/Live/LiveSessionHubIntegrationTests.cs:121`
- **LIVE-R51** Device reconnect policy: retry after 0, 2, 5, 10 s, then every 30 s, forever. A controller's page (§2)
  waits at most 5 s while it shows, unless its window presents a session of its own (new in the rewrite, issue 73,
  2026-12-31). A try on its way is given 30 s to open. One that gets no answer by then is given up for good, and the
  next comes after the same waits and up to 15 s more, so that many devices do not come back in the same second. An
  open connection is left only when it was asked for a sign of life and gave none, never for silence alone: a tab out of
  sight, or a computer that slept, asks seldom (new in the rewrite, issue 169, 2027-01-02).
  `LiveSessionClient.cs:384-394`
- **LIVE-R52** Host capabilities: web = remote control, public outputs, paired screens; desktop = remote
  control + public outputs (via mirroring), no paired screens; MAUI = none. Hidden, never disabled.
  `GospelPresenter/GospelPresenter.Shared/Services/IAppCapabilities.cs`;
  `GospelPresenter/GospelPresenter.Desktop/Services/DesktopAppCapabilities.cs:29-31`;
  `GospelPresenter/GospelPresenter/Services/DeviceAppCapabilities.cs:14-16`

### Kiosks (new in 2.0; docs/kiosk.md)
- **LIVE-R53** A kiosk owns one session from its start to its quit, with its token's role `kiosk` (spec 01,
  PERM-R11). Free, it reports the session with no presentation, marked as a kiosk's with its name, and the
  sessions list shows "{name} · ledig". A kiosk that loses its connection freezes its session as any owner does
  (LIVE-R50) and reports it again when back. Its session is never ended by LIVE-R42 while its socket is open.
- **LIVE-R54** While free, the kiosk's QR code links to `/kiosk/{kioskId}?code={code}`, the code 16 random bytes
  (base64url) made by the kiosk, a new one every 2 minutes while it shows it. A code counts for 10 minutes from
  when it was first shown. The QR code is never shown over a slide. The free kiosk's session lists its codes still
  good, each as the first 16 bytes of its SHA-256 in hex, so the kiosk's page tells at once that a code is too old
  (§12) and no member learns a code from the list; the kiosk still checks the code itself.
- **LIVE-R55** A new controller command, `open` (session, presentation, code). The hub forwards it only to a
  kiosk's session, from a member of its organization. A free kiosk takes it only with a code it showed in the
  last 10 minutes; a presenting kiosk takes it from any controller, as any command (LIVE-R48). The presentation
  must be the organization's and not deleted. The kiosk opens it on black (Lars, 2026-12-15). A known risk, accepted
  (Lars, 2026-12-15): a member away from the church may take control of a presenting kiosk and change its
  presentation, as any member may already take control of a session and change its slide; the protection is
  membership and the policy Aldrig, the same for every session. A presenting kiosk shows no QR code, so asking for
  a code then would shut out a second phone in the room.
- **LIVE-R56** `end` from a controller: only a kiosk's session takes it, asked first on the phone. The kiosk stops
  presenting, lets go of the outputs it had switched on (LIVE-R25), and goes free. A person's session refuses it;
  its controller still sees "Bara datorn som presenterar kan stoppa presentationen."
- **LIVE-R57** The organization's policy for remote control (LIVE-R38) holds for kiosks: under Presentatören
  väljer and Alltid a kiosk's session always allows remote control (no one is at the kiosk to switch it on); under
  Aldrig the hub refuses every command to it, `open` and `end` included, and the kiosk shows the off line in place
  of its QR code (§11). A change of policy reaches a running kiosk at once.
- **LIVE-R58** A presenting kiosk whose slide has not changed for 4 hours goes free, as LIVE-R43 lets a screen go.
  A controller that goes away leaves the slide as it is.
- **LIVE-R59** Starta om (spec 01, AUTH-R22) is sent by the server over the kiosk's live socket (`restart`, never
  from a controller); the kiosk's app starts again and comes back free. Not on Fasta utgångar yet (Lars,
  2026-12-15: later, if at all): the server's route and the kiosk's side are there, the Admin's button is not.
- **LIVE-R60** A kiosk keeps the organization's data on the device and fetches ahead the files of the presentations
  whose event is in the next 7 days, so one of them opens without waiting for its files.
- **LIVE-R61** With each code of its QR code (LIVE-R54) the free kiosk makes six digits, shown under the QR code and
  good as long. `open` takes them in place of the QR code's code. The digits are never in the session's list of
  hashed codes. After five wrong digits within a minute the kiosk takes no digits for a minute (the QR code's codes
  still count).
- **LIVE-R62** Visning (§1, Utgångar) lists each kiosk of the organization as a row with its name (Lars, 2026-12-15).
  Free and online: "Visa på kiosken"; tapping it asks for the six digits, and the right ones send `open` with `at`,
  the slide this window shows (item, slide, black, overlay), so the kiosk takes over the presentation where it
  stood; once the kiosk shows it, this window stops presenting, lets go of its outputs (LIVE-R25) and opens the
  controller's live page of the kiosk's session (§2). Digits refused, or no answer within 5 s: "Fel kod. Ange koden
  som visas på kiosken." Presenting: "Visar {presentation}", not chosen. Offline: "Offline", not chosen. Under the
  policy Aldrig no kiosk is listed. `open` without `at` opens on black (LIVE-R55).

**A guest at a kiosk** (built 2026-12-16; docs/kiosk.md, "Without an account"; Lars, 2026-12-16: anyone with a
phone helps on a Sunday, with no account; simple before clever, and people trust one another)
- **LIVE-R63** Styrning utan konto: an organization setting under Fjärrstyrning av presentationer, off by default
  (`org_settings` row `guestControl`, beside `remoteControl`). Off, none of LIVE-R64 to LIVE-R68 holds: the kiosk's
  QR code asks for the sign-in (§12) and the printed one shows no digits. Under Aldrig (LIVE-R57) it does nothing
  either way. A kiosk with no room (spec 01, "Kiosk") is for members only. Turned off, or Aldrig chosen, while a
  guest controls a kiosk: the guest's token ends at once (spec 01, AUTH-R23), as a change of policy reaches a running
  kiosk at once (LIVE-R57).
- **LIVE-R64** What is planned here now: an event that takes the kiosk's room and has a presentation, from 2 hours
  before its start (the rehearsal and getting ready) to its end, or to 3 hours after its start when it has none,
  in the organization's time zone. Two at once: the one nearest in time. The window holds for opening only: once
  such a presentation is open on the kiosk, a guest may take it over until the kiosk goes free, so a service that
  runs late loses no helper. A presentation a member opened that was not planned here then is never a guest's.
- **LIVE-R65** A phone not signed in that opens the free kiosk's QR code link (LIVE-R54) is offered what is planned
  here now (§12). Its `open` carries the code as a member's does, names only that presentation, and is refused for
  any other; the hub forwards it without a member (the exception to LIVE-R55). Taken, the phone gets a guest's
  token (spec 01, AUTH-R23) and becomes a controller of the session. No digits: that QR code is seen only in the
  room, and its code lives 10 minutes.
- **LIVE-R66** The printed QR code: an Admin (ManageRemoteDisplays) prints it from the kiosk's dialog under Fasta
  utgångar (Skriv ut QR-kod), an A5 page with the kiosk's name, the QR code and "Skanna för att styra presentationen"
  (Lars, 2026-12-16: a stranger gets the gist; the digits are asked for on the page it opens. It was "Skanna för att ta
  över bilderna").
  It links to `/kiosk/{kioskId}` (§13), with no code and no secret, so a new print changes nothing. The page asks
  for digits only when there is something a guest may have: on a free kiosk, something planned here now; on a
  presenting one, a presentation of LIVE-R64. Otherwise it says "Inget planerat här just nu" and the kiosk shows
  nothing. On a free kiosk the page takes the six digits under its QR code (LIVE-R61), so the screen never shows two
  codes. On a presenting kiosk it asks for digits, and the kiosk shows six in pairs, small in a corner, over the slide too:
  one set at a time; a new set at most every 10 s; gone once used or after 60 s; never in the session's list of
  hashed codes. A guest's wrong digits count by address: five within a minute stop that address for a
  minute, and they never count toward LIVE-R61's limit for the kiosk as a whole, which anyone with the page's
  address could otherwise keep shut. The right digits give the phone a guest's token, and it opens what is planned
  here now on a free kiosk, or takes over the presentation on a presenting one. Among guests the phone that came in
  last controls: the guest before it loses its token. Members stay controllers as any (LIVE-R48).
- **LIVE-R67** A limit per address and presentation: an address (IPv6 by its /64) that has asked for digits it
  never used, or typed wrong ones, 10 times while the kiosk presents one presentation (or stands free between two)
  gets no digits for 5 minutes, then may try again, the count started afresh. A try that ends in a take-over does not count, as the phones on a church's Wi-Fi
  share one address. A member takes over at once, past the limit.
- **LIVE-R68** A guest's controller (§2, without editing) sends what a member's controller sends within the
  presentation (a part, black, an overlay, audio and video, so a song with a video plays) and `end` (asked first,
  LIVE-R56), to its kiosk's session and its presentation only. The hub refuses it `open` of any other
  presentation and every command after the kiosk has gone free. Its data come from its own pull (spec 01, PERM-R12).

**Fasta utgångar: one list of devices** (§7b; Lars, 2026-12-16: what a device is follows the
device, as a HomePod is a HomePod; most churches have one kiosk at most, so adding asks nothing)
- **LIVE-R69** Fasta utgångar lists the saved screens and the kiosks together under Enheter, in the order they were
  added. Only a kiosk's row names its kind ("Kiosk · …"); a saved screen's says what it shows or Offline. The
  public outputs are not in it (Följ med).
- **LIVE-R70** Lägg till enhet (ManageRemoteDisplays) takes the code a device shows. Six digits, or the kiosk's QR
  code, claim a kiosk as AUTH-R20 does (spec 01): six digits are checked first (`POST /api/kiosks/check`, which claims
nothing and counts a wrong code as the claim does), so a wrong or expired code is said before the name is asked for;
then the kiosk is claimed under the name typed (Klar). Esc, ✕ or Avbryt before Klar add nothing (a TV held for the
dialog is let go, `POST /api/live/screens/save/cancel`, and shows a new code). Six digits from
  `/display` without `id` add a saved screen: the Admin's client makes its output code, the server holds the TV to
  it, the client makes the `displays` row of kind `screen` once the device is named (Klar), and once the server's index holds that code the TV is told it, keeps it on the device and opens that saved
  screen from then on, at `/display`. Not named within 10 minutes, the TV shows a new code. Removed (Ta bort enhet),
  it shows a code again. A wrong or expired code counts as a temporary screen's does
  (LIVE-R28). There is no choice of kind and no switch between kinds: a kiosk is the desktop app in kiosk mode on a
  computer of its own (§11), which a browser cannot become.
- **LIVE-R71** A saved screen's link (`/display?id={code}&name={name}`) keeps working for the screens added with
  it; Fasta utgångar no longer hands out new links.
- **LIVE-R72** Adding a saved screen asks only for its name; it shows the session it is switched on for under
  Utgångar (§1), as a saved screen does today. A screen's page says, under the name, that a device presenting by itself has to
  be a kiosk; it offers no way to make it one.
- **LIVE-R73** A device's page holds what that kind has: a kiosk its name, Lokal (LIVE-R64), Skriv ut QR-kod
  (LIVE-R66) and Koppla från (AUTH-R22), a saved screen its name and Ta bort enhet (§7, asked first). The word
  "värd" is not used for either (Lars, 2026-12-16).

### The presenter is told that nothing shows (new in 2.0)
- **LIVE-R74** While no output is on, the window that presents says "Ingen utgång är på" under the live picture, in the
  orange of a chosen screen that is Offline (issue 74, 2026-12-31). What counts as one is what Utgångar (§1) switches:
  this computer's own, an output window still open after a reload included; a saved screen or a public output (Följ
  med) switched on, unless another presentation sends to it; a temporary screen. Följ med alone counts, whether
  anyone follows or not. A chosen screen that is offline counts too, as its row says so itself. A kiosk does not, as
  it presents by itself what it is handed. The line comes once every output has been off for 1.5 s, so it does
  not blink as a presentation starts or ends, or one output is switched for another within that time, and goes at once
  as one comes on. It moves nothing on the page. Starta presentation is as without it. On a phone the line is there for
  a screen reader alone, as the button under Släck says it (LIVE-R77). A controller (§2) never says it: it is not told of the computer's own outputs.
  An output of another window that presents the same presentation counts as well, as long as that window is there: a
  second tab drives the same picture. So the line also stays away when another computer shows the same presentation on
  an output of its own, which is accepted: the server does not tell the two apart.
- **LIVE-R77** On a phone the button under Släck (beside it lying down), as wide as Släck, says where the picture goes
  and opens Visning, with the outputs and the overlays (issue 115, 2026-12-31). It is flat and grey, Släck alone
  lifted (Lars, 2027-01-01). "Välj utgång" while none is on, its icon in the
  orange of LIVE-R74's line and as late as it (the words, where the smallest phone lying down has no room for the icon); the output's name; or "2 utgångar". Its icon, a screen with an arrow up
  in it, is green only while one shows the picture. Följ med alone is said by its name too, with a QR code for an
  icon, as it is no screen in the room. A chosen screen that is offline is not one that shows: alone its icon is
  orange, with "Offline" in orange under its name, and beside others that show, "1 offline" stands under them. An output window
  still open after a reload is "Annan skärm". While only another window shows the presentation, this one does not know
  where, and the button says "Utgångar", in grey. Black (Släck) changes nothing on it. A name too long is cut short
  with …, whole for a screen reader. A sky dot says that an overlay is shown. Nothing moves as it changes. A
  controller (§2) has no such button: with overlays in the organization its own says "Överlägg", without them it has
  none.
- **LIVE-R78** This computer's own output where no display is named: a row "Annan skärm" (issue 115). In a browser its
  switch opens a window: "Öppnar ett fönster att flytta dit", and once it is open "Flytta fönstret till skärmen". In
  Chrome or Edge on a computer with another screen, not asked yet, the row has "Välj skärm" in place of the switch; after
  yes, a row for each screen by its name with its switch, after no the row with the switch. While an output window is
  open, as after a reload, the row keeps its switch, which finds that window again. In the desktop app with one
  display it says "Ingen ansluten" and still opens a window. A browser on a phone has no such row, as it cannot
  put a window on another screen; one on an iPad has. The phone app has its AirPlay screen or none. With no output at all to list, a
  phone's Visning has "Anslut tillfällig utgång" instead.
- **LIVE-R79** A window zoomed in a lot can present (issue 80; WCAG 1.4.10): down to 320 × 256, a screen of 1280 × 1024
  at 400 %, the presentation is a phone's upright layout, in one column. In a window under 560 px wide and under 345 px high all
  under the bar scrolls as one page: the live picture with Släck and the outputs, the running order, and at its foot
  Fäll ut alla and Lägg till, which lie over nothing. In Markera its buttons (PRES-R44) stay at the window's foot, so an
  item is moved several steps without scrolling back to them. No item's row sticks at the top there. Starta presentation scrolls
  to the live picture and Släck. A slide shown by the keys or from elsewhere does not scroll the page while the live picture
  is in view, so Släck stays where it is; with the picture out of view the page scrolls to the slide. One made ready is
  always scrolled to, as the picture does not show it. A window zoomed in past the limit while
  presenting shows the live picture and Släck, as a start does; zoomed out past it, the list shows the slide shown.
  A phone lying down, 560 px wide or more, has its two columns.
- **LIVE-R83** A phone's running order goes on following the slide shown as items come and go (issue 138). Something added
  on the phone opens and the list goes to it; what the outputs show does not change, and the next slide shown is followed.
  Only an item the user opened with a tap makes the list stay, until they add something or the item is removed.
  Klar in Markera goes to the slide shown, or to what was added in Markera. When another device adds, moves or removes an
  item, the slide shown stays where it is on the phone's screen if it was in view, else what the user had scrolled to does.
  A slide tapped in another item stays where it is as the item shown before closes, on a phone that controls (§2) too; one
  tapped half hidden is moved just enough to be seen whole, also when it is the one shown already (issue 118).
  An item the user opened stays where it is too when another device shows another item after it.
- **LIVE-R85** While a window of this browser or app shows another presentation, the page says so where Starta presentation
  would be: "En annan presentation visas", its name, and the whole of it a link to that presentation, where Avsluta is
  (issue 170; a new feature until Lars has approved it, docs/new-features.md). On a phone it is a line under the bar. It
  ends and starts nothing by itself, and a template, which has no Starta, does not have it. It goes, and Starta comes
  back, in every window as soon as the other is ended, without a reload or a network. The name is the one in this
  device's own database, of the organisation the window is in, so never another organisation's, in which Starta is
  offered as before. Without one (not synced here yet, deleted for good) the line stands without it. When what is
  shown is in the trash or deleted, its page says "Presentationen hittades inte" and has Avsluta presentation under it,
  asked first as always.

### Propagation, latency and robustness expectations
- Every change to a session (slide, black, overlay, activation, remote toggle, audio) is pushed to
  every surface showing that session without polling: projector windows, paired screens, LivePanels,
  stage mode, controllers, dashboards (activation only), public viewers. In-process this is
  synchronous events; to public viewers a single SSE write; to a device one hub message.
- Operator click → own outputs: no network round trip on desktop (local), one server round trip on web.
- Controller click → controller's own screen updates immediately (optimistic); device confirmation
  expected within 2 s, otherwise a warning toast, each time. Without contact it does not update, and a toast says so
  at once.
- Network loss never blanks outputs: public outputs/screens freeze; the desktop projector is unaffected;
  only an explicit end or the 2 h reaper ends a frozen session.
- Public viewers on bad connections always get the newest state, never a backlog (LIVE-R36). SSE
  reconnects automatically (browser EventSource).
- A slow/failing render, sync, window open or JS call must never take the operator page or an output
  down (errors are swallowed and logged; outputs fall back to the waiting screen).
- Single server instance assumed: live state, bindings and hub are in memory (ADR 0004 "Still one web
  instance").

## Edge cases

- Clicking a tile **before** Start writes the selection into the session (tile gets a blue outline) but
  nothing is shown anywhere; Start then clears it to black. `SlideGrid.razor:54`; `Presentation.razor:706`
  2.0 (Lars, 2026-11-03: to click around and point a slide out to someone): the blue outline stays, kept in the window
  only, never in the session; a phone's part row gets a blue border the same way; Start still begins black and lets
  go of it. The keys that step while live move it too: → PageDown the next slide, ← PageUp the previous, ↓ ↑ the
  slide under or over it as they stand, ⌘↓ ⌘↑ the next or previous item's first slide; Space stays a focused button's and B . do nothing until Start.
- After Start the outputs are black until the first tile is pressed (public viewers see the waiting
  screen).
- Out-of-range part (song shortened while live): selection moves, outputs show an empty themed canvas;
  CCLI is not counted. `LiveSlideBuilderTests.cs:96`
- Audio item pressed from a phone on a mirrored session: device keeps current slide (builder returns null).
- Opening another presentation in the same tab while live: the session keeps presenting the old
  presentation until a slide of the new one is pressed, then the session's presentation switches
  (LIVE-R9) — the Start button is not shown on the new presentation because the tab's session is
  active. 2.0: a slide pressed there is only made ready, and the page says which presentation is shown (LIVE-R85).
- Stop by a browser operator does **not** unbind its screens/public outputs; they remain bound to the
  idle session (screen black, public viewers waiting) and come back on the next Start in the same tab.
  Another operator turning such an output on gets the take-over dialog with "En annan presentation…"
  (no name). Superadmin End / mirrored End do unbind. `Presentation.razor:774-809` vs `MirroredSessionProjector.cs:185-186`
- Reloading a live window: its "closed" message removes its row, its "alive" announcement re-adds it.
  Back/forward cache restore re-announces. `utils.js:687-731`; `LiveOutputsState.cs:542-551`
- A `/live` opened by hand (no `windowId`) is never listed and cannot be closed from the panel, but does
  close when the session stops.
- Unplugging the projector mid-service: the "Extern skärm" row stays so the window can be closed.
  `LiveOutputsState.cs:379-416`; `LiveOutputsStateTests.cs:524`
- Duplicating a browser tab copies sessionStorage → two tabs share a session id (both are the same
  session). Inferred from `utils.js:177-188`.
- Two sessions presenting the same presentation → controller picker; a URL `session` that is no longer
  a candidate falls back to normal resolution.
- Remote controller selects an audio item: it sets the audio of the *presenter's* session too
  (presenter's LivePanel starts hosting that audio). `Presentation.razor:1399-1401`
- Session expiry while a paired screen is showing: the screen unbinds itself; a temporary display shows
  a new code. Live windows close.
- Regenerating a public code from the desktop (via sync push) does not disconnect current viewers of
  the old code on the server (only the web admin page does). `SyncService.cs:1276-1283` vs `Displays.razor:543`
- A device-created output whose code collides gets a new code from the server, with a warning back to
  the device (*Sync* area). `GospelPresenter/GospelPresenter.Shared/Sync/SyncService.cs:1229-1283`
- Public render is fire-and-forget per change; two rapid changes render concurrently and could be
  published out of order (no sequencing). `PublicOutputBroadcaster.cs:170-184`
- The superadmin page and dashboard may show a stopped mirrored session again if the owner is still
  connected and reports (deactivation undone).
- Viewer count includes stale viewers for up to 2 min after a phone vanishes silently.
- Overlay deleted in admin while live stays on outputs until toggled (state holds text/URL); the overlay
  image URL then 404s (*Overlays* area).

## Acceptance scenarios

Setup unless stated: org "Församling", admin user, presentation P with items [Song S (3 parts, author
"John Newton", CCLI 123), Bible B (2 parts), Image I (2 images), Audio A (1 file)], overlay O ("Välkommen").

- **LIVE-A1** Given P open and not live, When I press "Starta presentation", Then the LivePanel appears
  with "Nu visas" black, the Start button disappears, and the dashboard row of P shows "Live".
- **LIVE-A2** Given P live, When I select S and click part 2, Then the tile gets a red outline and LIVE
  badge, the preview shows part 2 text with credits "John Newton", and a `/live` window shows the same.
- **LIVE-A3** Given a song part selected in the grid and focus on the grid, When I press ArrowRight,
  Then focus moves to the next tile and the live slide does not change; When I press Enter, Then that
  tile goes live.
- **LIVE-A4** Given part 2 live, When I press "Rensa", Then outputs fade to black within ~0.5 s, the
  button disappears, the tile outline turns blue, the sidebar dot disappears; When I click part 3, Then
  part 3 shows and "Rensa" is back.
- **LIVE-A5** Given P live showing a slide, When I toggle overlay O on, Then "Välkommen" appears top-left
  on all outputs; When I change slides it stays; When I toggle O off it disappears.
- **LIVE-A6** Given P live with a slide shown, When I press "Avsluta presentation", Then all `/live`
  windows of the session close, the LivePanel disappears, and public viewers see "Texten visas här när
  den är på".
- **LIVE-A7** Given P was stopped while part 3 was live, When I start P again, Then outputs are black and
  no tile is marked.
- **LIVE-A8** Given P live, When I open "Lägg till utgång › Fönster" twice, Then rows "Fönster (1)" and
  "Fönster (2)" appear; When I reload the operator page, Then the same two rows are listed and no new
  windows open; When I close "Fönster (1)" via ✕ the window closes.
- **LIVE-A9** Given last service ended with 1 live window and public output Q on, When I start any
  presentation in a new tab of the same browser, Then 1 live window opens and Q is bound (unless Q is
  bound to another live session).
- **LIVE-A10** Given public output Q bound to P (live) and a visitor on `/watch/{Q}`, When the operator
  selects a Bible part, Then the visitor sees the text with readable size (≥ 18 px) without reloading;
  When the operator blacks out, Then the visitor sees the waiting screen.
- **LIVE-A11** Given `/watch/unknown1`, Then HTTP 404. Given `/api/watch/{Q}/socket` without `v`, Then 400.
- **LIVE-A12** Given Q bound to session X (presentation "Morgon"), When operator of session Y toggles Q,
  Then dialog "Ta över utgången?" names "Morgon"; Cancel leaves Q on X; "Ta över" moves viewers to Y's
  slides.
- **LIVE-A13** Given cap = 2 and two viewers on Q, When a third device opens `/watch/{Q}`, Then it sees
  "För många enheter tittar just nu…"; When one of the first two reloads, Then it is accepted.
- **LIVE-A14** Given Q with viewers, When an admin presses "Ny kod" and confirms, Then current viewers are
  disconnected, the old URL returns 404, and a toast "Ny kod skapad" shows.
- **LIVE-A15** Given an image item live and Q bound, Then the visitor's `<img>` URL starts with
  `/api/watch/{Q}/image/` and contains no session id; after Stop the same URL returns 404.
- **LIVE-A16** Given live session S1, Then `/api/live-images/{S1}/org-image/{id}/full` returns the image
  anonymously; after Stop it returns 404.
- **LIVE-A17** Given a TV opens `/display`, Then a 4-digit code is shown; When the operator enters it in
  "Anslut tillfällig skärm", Then the dialog shows "Skärmen är ansluten", the TV shows the live slide and
  the panel lists "Tillfällig skärm (1)"; When ✕ is pressed, Then the TV shows a new code.
- **LIVE-A18** Given the pairing dialog open, When a device opens the QR URL `/display?token=…`, Then it
  pairs automatically, its URL becomes `/display`, and the dialog shows success; the same token used
  again fails.
- **LIVE-A19** Given a wrong code "1234", When submitted, Then "Ogiltig eller utgången kod" and empty boxes.
- **LIVE-A20** Given saved screen "Kyrksal" and `/display?id={code}&name=Kyrksal` open on a TV, Then the
  admin page shows it "Online" and the TV shows "Kyrksal" with no code; When the operator toggles it on
  in the LivePanel, Then the TV shows the slide; When the TV page closes, Then the toggle turns off and
  becomes disabled.
- **LIVE-A21** Given saved screen offline, Then its LivePanel toggle is disabled.
- **LIVE-A22** Given P live with "Tillåt fjärrstyrning" off, When a phone (same org) opens
  `/presentations/P?remote=true`, Then it shows "Fjärrstyrning är inte aktiverad av presentatören"; When
  the operator enables it, Then the phone's grid and panel appear without reload, with the amber banner.
- **LIVE-A23** Given remote ready, When the phone taps a slide, Then the operator's outputs and tile
  highlight update; the phone's panel has no "Utgångar" and no "Fjärrstyrning" sections.
- **LIVE-A24** Given remote control enabled for the first time in the panel, Then the "Fjärrstyr
  presentationen" dialog opens with a QR to `…/presentations/P?remote=true&session={id}`.
- **LIVE-A25** Given P live in two tabs (sessions X, Y), both remote-enabled, When a phone opens
  `?remote=true` without `session`, Then a picker with "Presentation 1"/"Presentation 2" appears; with
  `&session=Y` it controls Y directly.
- **LIVE-A26** Given a user in org B, When opening org A's `?remote=true&session=X`, Then nothing is
  controllable (no candidate in the user's active org).
- **LIVE-A27** Given the dashboard of a second user in the org while P is live with remote enabled, Then
  a card "Visas just nu · P" with "Ta kontroll" is shown; it is not shown on the presenting tab itself.
- **LIVE-A28** Given stage mode on P live, When I press Space on the last part, Then nothing changes;
  When I press `b`, Then the screen blacks; `b` again keeps it black; Esc exits to the normal page.
- **LIVE-A29** Given stage mode, When I pick audio item A from the picker, Then outputs go black and the
  stage shows "Ljud spelas"; When I pick S, Then part 1 of S goes live immediately.
- **LIVE-A30** Given stage mode and another operator moves the live slide to item B, Then the stage
  view's selected item switches to B; the normal (non-stage) page of a third viewer does not change its
  selected item.
- **LIVE-A31** Given P live and audio item A selected and playing, When I select S and show slides,
  Then audio keeps playing (1.x; in the rewrite a slide of S shown stops it, LIVE-R6); When I press "Tona ut", Then
  volume fades over 5 s and playback rewinds.
- **LIVE-A32** Given a remote controller viewing A, When it presses play, Then audio plays on the
  operator machine, not on the phone.
- **LIVE-A33** Given a desktop device D presenting P with remote enabled, Then the web dashboard of the
  org shows "Ta kontroll" for it; When a phone selects part 2, Then D's projector shows part 2 and the
  server's state equals D's echo.
- **LIVE-A34** Given D presenting with public output Q switched on in D's panel, Then `/watch/{Q}` on the
  server renders D's current slide; When D switches Q off, Then viewers get the waiting screen.
- **LIVE-A35** Given D presenting and its network drops, Then public viewers keep the last slide, the
  phone shows "Datorn som presenterar har tappat kontakten…" with "Avsluta presentationen"; When the
  network returns, Then controls come back without user action.
- **LIVE-A36** Given D offline for 121 min, Then the session is ended, Q is released and viewers see the
  waiting screen; offline 20 min → still frozen.
- **LIVE-A37** Given D presenting and a phone controller, When the phone tries to stop, Then it sees
  "Bara datorn som presenterar kan stoppa presentationen." instead of a Stop button.
- **LIVE-A38** Given D connected and a server-side deactivation of its session, When D reports next,
  Then the session is active again.
- **LIVE-A39** Given the phone selects an item that D does not have yet, Then after 2 s the phone shows
  the warning "Datorn som presenterar har inte bekräftat ändringen…"; When it is selected again, Then again.
- **LIVE-A40** Given a song with CCLI 123 shown live for 11 s, Then one CCLI usage is recorded; shown
  for 9 s then changed → none. Mirrored device session: recorded once (by the device), not twice.
- **LIVE-A41** Given a session not touched for SessionTimeoutMinutes, Then it is evicted and the operator
  tab shows "Visningen avslutades".
- **LIVE-A42** Given superadmin on `/admin/sessions` with two orgs presenting, Then both are listed with
  owner "Webbläsare"; When "Avsluta" is confirmed, Then the session stops for all and its outputs are
  released.
- **LIVE-A43** Given `/live` or `/display` while the server connection drops, Then no reconnect dialog
  or error bar is shown and the last slide remains.
- **LIVE-A44** Given the presentation's theme is changed in the sidebar while live, Then all outputs
  restyle immediately without a new selection.
- **LIVE-A45** Given an admin on `/admin/displays` with no outputs, Then both empty states show; When
  creating public output "Entré", Then the QR dialog opens with `…/watch/{7 chars}` and "Ladda ner som
  bild" downloads `qr-{code}.png`. A non-admin gets access denied on the page and a server error on
  the create call.
- **LIVE-A46** Given 50 outputs in the org, When creating a 51st, Then it is rejected server-side.

Kiosks (new in 2.0). Setup: kiosk "Kyrksal" added and free, P the presentation of today's event.
- **LIVE-A47** Given Kyrksal free, When a member scans its QR code, Then the phone shows P as the large button with
  "Visa fler" under it; When the member taps P, Then within 2 s Kyrksal shows black and the phone is on the
  controller's live page of P; When the member taps part 1 of S, Then Kyrksal shows it.
- **LIVE-A48** Given Kyrksal free and a link from its QR code 11 minutes old, When a member opens it, Then the page
  says "Skanna QR-koden igen" and Kyrksal stays free.
- **LIVE-A49** Given Styrning utan konto off, and someone not signed in scans the QR code, Then the sign-in opens, and after it the choice of
  presentation. Given someone signed in who is not a member, Then the page says "Be en admin om en inbjudan" and
  Kyrksal stays free.
- **LIVE-A50** Given P presenting on Kyrksal from phone A, When phone A taps Avsluta and confirms, Then Kyrksal
  shows its QR code again and the sessions list shows "Kyrksal · ledig".
- **LIVE-A51** Given P presenting on Kyrksal and phone A gone, Then Kyrksal keeps the slide; When phone B scans
  the QR code's link, Then its page offers "Ta kontroll", "Byt presentation" and "Avsluta".
- **LIVE-A52** Given the policy Aldrig, Then a free Kyrksal shows "Fjärrstyrning är avstängd i
  inställningarna" in place of its QR code, and an `open` to it is refused.
- **LIVE-A53** Given P presenting on Kyrksal, When A goes live from a phone, Then Kyrksal plays it with its sound.
- **LIVE-A54** Given Kyrksal presenting, When an Admin presses Starta om under Fasta utgångar, Then Kyrksal's app
  starts again and shows its QR code.
- **LIVE-A55** Given A presenting P on a computer at part 2 of S, When A chooses Kyrksal under Visning and types the
  six digits Kyrksal shows, Then Kyrksal shows part 2 of S, A's computer no longer presents, and A is on the
  controller's live page of Kyrksal's session.
- **LIVE-A56** Given A presenting P, When A types six wrong digits for Kyrksal, Then A sees "Fel kod. Ange koden som
  visas på kiosken.", A still presents, and Kyrksal stays free.

A guest at a kiosk. Setup as above, Styrning utan konto on, Kyrksal in the room Kyrksal, and
P's event in that room at 11:00 to 12:00 today.
- **LIVE-A57** Given 10:15 and someone not signed in, When they scan Kyrksal's QR code, Then the phone shows P as
  the large button without "Visa fler"; When they tap it, Then within 2 s Kyrksal shows black and the phone is on
  the controller's live page of P without editing; When they tap part 1 of S, Then Kyrksal shows it.
- **LIVE-A58** Given 8:30, When someone not signed in scans Kyrksal's QR code, Then the page says "Inget planerat
  här just nu" and offers the sign-in, and Kyrksal stays free.
- **LIVE-A59** Given P presenting on Kyrksal from phone A, a guest, When phone B opens the printed QR code, Then
  Kyrksal shows six digits in pairs in a corner over the slide; When B types them, Then the digits are gone, B is on the
  controller's live page of P, and A's token is ended: Kyrksal refuses A's commands until A comes in again.
- **LIVE-A60** Given 12:30 and P still presenting on Kyrksal, When phone B opens the printed QR code and types the
  digits, Then B controls P.
- **LIVE-A61** Given one address that has asked for digits 10 times without using them during P, When it opens the
  printed QR code again, Then the page says "För många försök. Försök igen om en stund." and no digits show; 5
  minutes later, Then digits show again.
- **LIVE-A62** Given Styrning utan konto off, When the printed QR code is opened by someone not signed in, Then the
  sign-in opens and Kyrksal shows no digits.
- **LIVE-A63** Given P presenting on Kyrksal, When one address types wrong digits five times within a minute, Then
  that address gets no digits for a minute, and phone B on another address still comes in with the right digits.
- **LIVE-A64** Given Q presenting on Kyrksal, opened by a member and not planned in the room, When someone not
  signed in opens the printed QR code, Then the page says "Inget planerat här just nu" and Kyrksal shows no digits.
- **LIVE-A65** Given a TV at `/display` showing 4821, When an Admin types 4821 under Lägg till enhet and
  names it Foajén, Then Foajén is listed under Enheter without a kind, and after a reload the TV opens as Foajén.
- **LIVE-A66** Given a free kiosk showing 482715, When an Admin types 482715 under Lägg till enhet and names
  it Kyrksal, Then the kiosk gets its token and Kyrksal is listed as "Kiosk · Ledig".
- **LIVE-A67** Given Foajén and Kyrksal under Enheter, When the Admin opens Foajén, Then the page has Namn
  and Ta bort enhet and no Kiosk row; When the Admin opens Kyrksal, Then it has Kiosk, Lokal, Skriv ut QR-kod and
  Koppla från (Lokal and Skriv ut QR-kod once the guest mode is built).
- **LIVE-A68** Given a code that expired, When it is typed under Lägg till enhet, Then "Ogiltig eller
  utgången kod" shows and the boxes are cleared.
- **LIVE-A69** Given a phone controlling P at part 1, When its network goes, Then the amber banner says "Ingen kontakt –
  ändringar når inte skärmen"; When part 2 is pressed, and pressed again, Then each time the phone says "Ändringen
  nådde inte skärmen." and goes on showing part 1, as the outputs do; When the network is back, Then the banner is
  the usual one within 6 s and the outputs still show part 1; When part 2 is pressed, Then they show it.
- **LIVE-A70** Given a phone controlling P at part 1, When its network goes silent without a connection closing, and the
  computer goes on to part 2, Then within 9 s the amber banner says "Ingen kontakt – ändringar når inte skärmen" though
  nobody presses; When the network is back, Then the banner is the usual one and the phone shows part 2, after a
  minute or more if the connection was lost for good.
- **LIVE-A71** Given a phone controlling P on Kyrksal, its network silent, When Avsluta is the first thing pressed, and
  confirmed, Then after 2 s the phone says "Datorn som presenterar har inte bekräftat ändringen…" and stays; When the
  network is back and Avsluta is pressed, Then Kyrksal goes free and the phone goes to the start page.
- **LIVE-A72** Given a phone controlling P, its page showing, When its network is cut for 20 s and comes back, and nobody
  presses, Then the banner is the usual one within 6 s.
- **LIVE-A73** Given P open and every output off, When I press "Starta presentation", Then P is live and "Ingen utgång är
  på" comes under the live picture; When I switch an output on, Then the line goes; When a phone controls P, Then the
  phone never shows it; When P is open in a second tab while the first shows it on a screen, Then neither tab says it.
- **LIVE-A74** Given a visitor on `/watch/{Q}` with a verse of eight lines at 320 px wide, When Aa is pressed twice, Then the text is
  twice its size, all of it is reached by scrolling down only, the foot has not moved, and the next verse starts at its top at
  the same size; When the page is opened again on the device, Then the size is still double.
- **LIVE-A75** Given P live from a phone and no output on for 1.5 s, When I look under Släck, Then the button there says "Välj
  utgång" with an orange icon; When I switch Stora salen on in it, Then it says "Stora salen" with a green icon; When Stora salen
  loses contact and is still chosen, Then it says "Stora salen" and "Offline" in orange, with nothing green.
- **LIVE-A76** Given Chrome on a computer with a projector, never asked about screens, When P is live, Then Annan skärm has
  "Välj skärm" and no switch; When I press it and allow it, Then the projector has a row by its name, with a switch.
- **LIVE-A77** Given P live in a browser on a screen of 1280 × 1024 zoomed to 400 %, When I scroll the page, Then the live
  picture, Släck and the outputs' button are each seen whole, and Lägg till stands under the last item, over nothing.
- **LIVE-A78** Given the same window, scrolled down until the live picture is out of view, When I show the next slide with
  the keys, Then that slide is in view; When the window becomes 390 × 844, Then it is in view
  still; When it is zoomed in again, Then the live picture and Släck are in view.
- **LIVE-A79** Given P live on a phone, When I add a song, Then its row is in view and the outputs show the same slide; When I
  remove the song and show the next slide with the keys, Then that slide is in view.
- **LIVE-A80** Given P live on a phone, its list scrolled away from the slide shown, When another device adds, moves and
  removes an item above, Then what I look at stays where it is on the screen.
- **LIVE-A81** Given P live in a browser, two more tabs of it with P opened and closed again, and a phone controlling P, When P is
  stopped, Then the phone says "Ingen aktiv presentation just nu".
- **LIVE-A82** Given P live on the saved screen "Kyrksal", switched off for being away while the window that presents was loaded
  anew, and back within 5 minutes, showing P, When Kyrksal is switched off before the next slide, Then it shows its name and stays off.

## Implementation artefacts

- **Blazor circuits / `SharedAppState` singleton**: remote control works because both phone and operator
  circuits live in one server process. Need behind it: a server-side, real-time shared session state with
  multiple writers (owner, controllers) and many readers. New stack: a live-session service (Durable
  Object / in-memory on Node) with WebSocket fan-out.
- **`SessionChange` events + `CircuitCulture.Restore`**: culture bleeding between circuits; not a requirement.
- **Two LivePanel instances rendered and CSS-hidden** → `LiveOutputsState` scoped owner, double attach
  guards, duplicate `<audio>` ids. Need: one source of truth for this machine's outputs.
- **BroadcastChannel roll call / `window-alive` / pagehide**: needed because operator state dies with the
  circuit; need: a reloaded operator page must find and control already-open live windows.
- **Synchronous `openLiveWindowFromClick`**: Safari popup blocking after an await. Need: opening a window
  must work from a user gesture.
- **`PublicWatchPage` as static HTML + SSE**: to avoid a Blazor circuit per visitor. Need: cheap,
  auto-reconnecting push to hundreds of anonymous phones.
- **`MirroredSessionStateReader` equality, `SuppressForwarding`, joined `EnabledOutputs` string**:
  loop prevention between server replica and device in a write-through design. Need: absolute
  commands, owner echo is truth, no echo loops. A local-first rewrite may model this as owner-published
  state + controller intents.
- **Hashed device session id**: ids appear in anonymous URLs; need: a stable, non-secret-leaking session
  address per device.
- **`ImageUrlHelper.HostUrlTransform` / `gpmedia://`**: MAUI media scheme.
- **Electron kiosk/frameless/WorkArea juggling, Wayland title prefix**: need: projector window
  fullscreen on the non-operator display.
- **Presentation API (Cast) for "Extern skärm" on web**: need: a second-screen output from a browser.
- **Wake lock** in operator, live window and stage: need: devices must not sleep while live.
- **`TouchSession` on reads, `SweepStaleSessions` piggybacked on the reaper**: eviction plumbing.
- **CCLI `SetCcliReportedElsewhere`**: avoid double counting when two hosts see the same session.
- **SignalR hub path exemption from language redirect** (`LiveSessionHubIntegrationTests.cs:467`).

## Open questions

1. **No authorization on `/live` and `/display`** (anonymous pages); anyone with an 8-hex session id
   (web) can watch a session, and anyone can open `/display?id=<any string>` to register a "display"
   online. Is this acceptable, or should live windows carry a capability token?
2. **No permission for remote control or starting a presentation** beyond org membership (ADR 0004 calls
   this a pre-existing gap). Should controlling require ManagePresentations or an explicit grant?
3. **Browser Stop doesn't release outputs** while superadmin/mirrored End does — intended?
4. Content edits during live are not reflected on outputs until reselected (LIVE-R22). Should the
   live slide rebuild on presentation/song change?
5. **Bible text is rendered as raw HTML on the anonymous public page** (`PublicSlideView.razor:39`). Is
   Bible part content guaranteed server-generated/sanitised, including via sync push?
6. Black screen and "Rensa": the button toggles but is hidden when black — is the toggle semantics (vs.
   pure "clear") intended? A separate "show again" exists in resx (`StageMode.RestoreScreen`) but is unused,
   as are `StageMode.ScreenIsBlank`, `PresentationNotActive`, `NoNextSlide`, `SlidesInSong`,
   `Display.StableIdInstructions`. Leftovers or planned?
7. There is no "logo" screen; only black. Wanted?
8. Audio remote commands are not carried to mirrored desktop sessions (`MirroredSessionCommand` has no
   audio), and only execute if the presenter's page is open. Gap or intended?
9. Audio continuity across Stop: Stop re-registers the selected audio as non-live audio in a different
   DOM container — does playback continue or restart? Unverified.
10. `UpdateDisplayAsync` (rename) exists in the service but no UI uses it; name length is not validated in
    the service/UI for create (DB limit 200; sync push validates). Adding when at the 50 limit throws
    unhandled in the admin page.
11. `RemoteDisplayPairing.razor` is unused (older manual-code component).
12. Saved output config is per browser, not per org/presentation/user — switching organisations on one
    browser restores ids that don't exist (ignored). Intended?
13. Public render ordering under rapid changes is not sequenced (stale publish possible).
14. Paired-screen idle timeout (4 h) and session timeout (4 h) are checked lazily — is a 4 h service
    with no slide changes realistic enough to break a screen binding?
15. `TouchSession` on every read keeps sessions alive while any projector/public reader exists — so a
    forgotten browser session with an open projector never expires. Intended?
16. Single instance only; the rewrite on Cloudflare Workers needs an explicit placement (one Durable Object
    per org/session) — confirm.
17. On the web the same tab can present one presentation at a time; switching presentations mid-live
    silently moves the session (LIVE-R9). Should the UI warn?
