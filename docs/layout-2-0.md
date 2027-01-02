# The 2.0 layout

Version 2.0 leaves the current app's look (docs/look.md) where this file says so, decided with Lars on
2026-11-01 from a clickable mockup: <https://claude.ai/artifact/7cD8NA2ZyiHmFC36SnvP53> (private to Lars; the
canvas "Gospel Presenter 2.0"). The look follows iOS 26 on a phone and macOS on a computer: dark cells
(`#1c1c1e`) on black, round glass buttons in the bar, sheets that float off the edges, the app's sky blue as its
colour. Everything not named here keeps the current look.

## Colours

One scale for the whole app, Tailwind's warm grey `stone`, the text's too (Lars, 2026-11-02: warm as Claude's; no
blue-tinted Apple greys and no `neutral` beside it), named by role in the Tailwind theme (`apps/web/src/app.css`):
`ground` (the page, the lightest: stone-50 light, stone-950 dark), `surface` on it (cards, panels, dialogs, a list's
rows: white with a hairline, stone-900), `raised` on a surface (fields, pills, secondary buttons, rows inside a card:
stone-100, stone-800) and `raised-2` a step further (hover), see-through hairline `separator`s, a `sidebar` a step
darker than the page beside it (stone-100), and a sheet's own `sheet` with its rows in `sheet-cell`. A class names
the role (`bg-surface`) rather than a step of the scale. Cards are flat: a hairline, no shadow, no box of their own
around fields that have boxes. A shadow belongs to a bar or a toolbar only (Lars, 2026-11-02): their buttons are
lifted, and ▶ and ■ cast their own colour; in the content a button is flat, filled for the one that matters, tinted
for a quiet one in a colour, grey for the rest (`ui/glass.ts`).

## One rule across the app

The bar opens things (sheets, menus, other views); actions on what is shown sit by it. Nothing in a bar both
changes the view and acts. What is used all the time is always in view, what is used now and then is a tap away,
and what is set once lives in a menu. A page that lists something adds to it with a round + in its heading row, tinted in the app's blue
(`ui/AddButton.tsx`): the start page, Sånger, Användare and the other pages of Inställningar, importing pictures,
audio and video too. Only live has its + floating at the bottom right, as its bar is full and the list is all there
is. A selected row is the app's blue (`sky-500`), and a list's rows are 52 pt high, except in Inställningar's sidebar on a computer: 36 pt as macOS's
(44 pt on an iPad lying down), the icons and texts smaller with them (Lars, 2026-11-01).

A page gone back to, by a ‹ or the browser's back and forward, stands where it was scrolled to, for as long as the
window is open (Lars, 2026-12-11: back from an event, the start page stood at its top), as a browser has it: each page
under its path, the start page's views each their own, the page under Inställningar apart from the one in it
(`ui/keepScroll.ts`, every page in a `PageContainer`; a ‹ is a link marked `data-back`, `ui/router.ts`). A page opened
anew, from a menu, a row or the address, starts at its top: Sånger from Inställningar's list after it was scrolled to
its end would otherwise draw all its rows again (library-performance.spec). A list drawn as far as it is seen
(`ui/growing.ts`: Lista, Tabell, the libraries) comes back with as many rows drawn as it had, so the place is
reached exactly, not guessed among rows not yet drawn. The presentation's running order and live
keep their own scrolling.

## The layout follows the width

At least about 1 000 pt wide (a computer, an iPad lying down) the app has columns; narrower (a phone, an iPad held
upright) it is one column with sheets. An iPad lying down is the computer's layout with touch sizes: rows and
buttons at least 44 pt, and an item dragged by its ≡ so a finger still scrolls; a mouse or trackpad drags the
whole row. A button drawn smaller takes a press 44 pt round it all the same, where no neighbour is (issue 84, PLAT-R30):
an unseen `before:` of the button's, or a field's `SearchRoom`, so nothing looks different. `e2e/press-areas.spec.ts`
measures them.

## Live, one column (phone, iPad upright)

A presentation has one view, the same before and while it is presented (Lars, 2026-11-01); there is no editor
apart from it. Before it is presented the picture, Släck and the live column are not there, a part
tapped shows nothing, and ▶ starts it.

- **The bar:** back (to the start page; the presentation keeps running), the title with a line under it
  (`● LIVE · 10:00 · Kyrksalen`; LIVE until Avsluta, also while Släck has blacked the outputs), and at the right
  one glass button in two parts: … and ■, which ends the presentation (asking first). Start and stop are always an
  icon at the far right of the bar, on a phone and a computer (Lars, 2026-11-01).
  The title never wraps: one line each, a fixed height, the place cut with "…" first. A tap on it opens the
  presentation's info, the same as on a computer (below, "The info sheet").
- **…** holds only what the title's menu does not, in groups as on iOS (Lars, 2026-11-02): Utgångar, Överlägg and
  Fjärrstyrning; then Inställningar. "…" in a menu only where a dialog asks first. There is no
  Scenläge: the live view is it on a phone and a tablet (Lars, 2026-11-01).
- **The info sheet** (Lars, 2026-11-29: one text for more about the event and the presentation, the rest of the page
  quiet; it was a menu, with the event and the description atop the left column and status lines at the columns' feet):
  the name and time in the bar open a sheet named for the presentation, the same on a computer and a phone. What it
  shows and edits is in practice the event (Lars, 2026-11-29: a presentation mostly has one): its when and where and
  who does what as text (one with no one in it a grey dash), or Lägg i kalendern; the description; then grouped as iOS's
  sheets are (Lars, 2026-12-16): Noter och länkar on its own, as it is used on the day; the theme with Spara offline as a
  switch; while this window presents it Fjärrstyrning (its switch, Kopiera länk and the QR code) and Anslut tillfällig
  utgång; Skriv ut and Spara som mall; Historik; and to the trash when not presented
  (`apps/web/src/pages/presentation-editor/PresentationInfo.tsx`). The event's box, with its ›, opens the event's page,
  the one place an event is changed (Lars, 2026-12-12: the sheet's own form of the event, from 2026-11-29, read as a
  second thing beside the page), whose ‹ comes back to the presentation; the presentation's theme is a row of the
  sheet. One without an event has the pen at the top right, ✕ then at the left as iOS's sheets have them, which turns
  its name, a date to give (which makes its event), its theme and its description into fields that save as they change;
  ✓ turns it back. A template keeps its dialog, and Skapa presentation keeps its own (without the theme).
  Skriv ut… in it opens a dialog for a körschema, for those who lead, or a programblad with the songs' and Bible
  readings' texts, for the congregation, with the pages as they print (docs/printing.md). The start page's ⋯ has Skriv
  ut… too, the list as it shows (its filters and month) as a sheet: a row per event, a column per kind of Medverkande
  (`EventsPrint.tsx`). Both open the system's print dialog, where Spara som PDF is (`ui/print.tsx`; only what is put
  in `.print-root` is printed, app.css).
  The columns' feet keep only a line for what is wrong: a sync that waits or fails, a file this device lacks.
  While presenting, a phone held upright has the picture small at
  the left, half the width, with Släck at its right and Visning's button under Släck, as wide, to keep room to scroll the
  parts (Lars, 2026-11-08: the picture over Släck took too much).
  A phone lying down has two columns: the running order at the left, the picture and Släck at the right, the +
  at the foot of the order (Lars, 2026-11-02). In a low window, as a phone's browser with its bars, the picture is smaller
  than its column, so Släck and the outputs under it are always whole (issue 139).
  A computer's window zoomed to 400 % is wider than it is tall too, 320 × 256, and had the two columns with no room for an
  item's name (issue 80, LIVE-R79): two columns are from 560 px (`lying` in app.css; the smallest phone lying down is
  568), and under 560 px wide and 345 px high (`low`) the whole page scrolls, the round buttons at its foot. Up
  to 427 px wide the ordinary layout has room for an item's row above the round buttons from 344 px; an iPhone SE with
  its keyboard up, about 407 px, stays above the limit. Nothing else is hidden or made smaller for it. The dialogs and
  Visning scrolled to their ends there already.
- **Before presenting**, a slide clicked (a computer's tile, a phone's part row) is outlined in blue and nothing else,
  to click around and point one out to someone (Lars, 2026-11-03, as the current app), and moved by the keys that
  step while presenting (→ ← ↑ ↓ PageDown PageUp, and ⌘↓ ⌘↑ to an item's first slide); Starta presentation still starts
  black and lets go of it. Its item is the one selected, on a phone too (Lars, 2026-11-18: a phone had no selection),
  so + adds after it. The selection, the slide made ready and what each key does are the page's state in the core,
  the same on every shell (docs/view-models.md).
- **A presentation has one window** on an iPad and a Mac (Lars, 2026-11-18, as a Keynote document has): opened from
  another window, the window that has it comes forward, and the one it was opened from stays where it was. Different
  presentations in different windows: preparing next Sunday beside today's. A browser cannot be kept from a second tab
  of it; there each tab is a window of its own, as below.
- **Each window its own selection** (Lars, 2026-11-18): the arrows, a row chosen and a slide made ready stay in the
  window they were made in. What is shown is the same in every window (its marks, the live picture); a step into
  another item moves the selection of the window that stepped, and the others keep theirs, a remote control's step
  too.
- **One presentation presented at a time** (Lars, 2026-11-18): while one is, another's ▶ is not offered, in any window
  of the device; the core refuses a start (`liveChangeView`). In its place the page says which one is shown, and leads
  to it (issue 170, spec 04 LIVE-R85; `pages/live/OtherShown.tsx`; a new feature, `otherShown`): a flat grey pill in a
  computer's bar, and on a phone, whose bar has room for an icon only, a line of its own under the bar. Grey and not
  orange, as nothing is wrong.
- **While presenting**, ↵ shows the next slide, unless one is made ready, outlined in blue: the arrows make one ready
  and move it through the slides as they stand (← → a slide, ↑ ↓ a row), ⌘↑ ⌘↓ the item before or after, a number
  that slide; it is said over the live picture with its item's name, ↵ shows it and the outline goes, Esc lets it
  go (Lars, 2026-11-07). On the slide shown the blue wins over the red, VISAS still saying it. A click on a slide, and
  a clicker's Space PageDown PageUp, show at once (`pages/presentation-editor/useEditorKeys.ts`). Under the mouse a
  slide shows nothing but the pointer, as Keynote's.
- **The picture** that is shown, with **Släck** right under it and no arrows beside it (a part is shown by a tap
  or a click on it, or by the keys; the arrows drew the eye: Lars, 2026-11-03 on a phone, 2026-11-08 on a computer) (Starta presentation brings it in softly: on a phone its block takes its room first, on a computer the live column
  slides in from the right as a macOS sidebar, then the picture fades in out of a slight blur; Avsluta presentation plays it backwards before the presentation ends, or ends it at once if the page is left meanwhile, gone back from or reloaded, or goes to the background, a phone locked or another app opened (issue 75); all of it by transform and opacity, which
  the graphics card draws (the computer's slides narrow at once as the column starts in, and widen once it is out), "Mjuk" of the variants
  tried, Lars, 2026-11-03; none of it with less motion asked for) (Släck only blacks the outputs, and
  rests while they are black: a part tapped or a key shows one again, as ProPresenter's Clear; no "Visa igen").
  Meanwhile no part is marked as shown, not VISAS, nor the item's dot; only the bar's LIVE stays. The part last
  shown keeps a thin grey border, no words: → (or a pedal) shows the one after it (Lars, 2026-11-01). An audio or video slide shown has its controls on the picture (see "Audio and video while
  presenting" below).
- **"Ingen utgång är på"** stands under the picture and Släck while none is, in orange (issue 74, spec 04 LIVE-R74;
  `pages/live/NoOutputLine.tsx`). Its room is there all the while this window presents, so nothing moves under a finger
  as it comes and goes. The orange is the one an output without contact has under Utgångar (`WARNING_TEXT`,
  `ui/Toggle.tsx`), orange-700 on light since then, as orange-500 on white was too faint to read (2.9:1).
- **On a phone the button under Släck says it** instead, and what the picture shows on once an output is on (issue 115, spec
  04 LIVE-R77; `pages/live/phone/DisplayButton.tsx`): it was a round grey screen with no words, under a line that said
  what was wrong and not where to change it. The line is still there for a screen reader. It is flat and grey
  (`GREY_TINT`, `ui/glass.ts`) and only its icon takes a colour, as Släck, lifted, is the one to find at once (Lars,
  2027-01-01: the two looked alike, and the orange words drew the eye first). The controller's says
  Överlägg, as that is all there is behind it. The two buttons' icons were both a screen and hard to tell apart: Släck's
  is now a screen struck through, wherever Släck is, and the outputs' a screen with an arrow up in it (Lars,
  2026-12-31). It is not AirPlay's symbol, which Apple says not to use in a button of one's own
  (developer.apple.com/design/human-interface-guidelines/airplay). The rows under Utgångar keep the plain screen, as
  they are screens.
- **The running order** fills the rest, with no heading row; Lägg till is a round glass + floating at the bottom right, as iOS 27's Notes and Reminders put
  "new" (no Redigera, as iOS 27's lists have none; Klar takes the +'s place while moving). + first asks which
  kind, a menu with Sång first, Bildspel last and under a line Programpunkt (spec 03 2f), then opens that kind's dialog alone,
  without a row of tabs (Lars, 2026-11-04: six tabs do not fit a phone); on a computer the running order's Lägg till is
  the same menu (Lars, 2026-11-05: as ProPresenter's and Planning Center's +, a computer as a phone). An item's parts are its slides as tiles, one to a row upright, two lying down beside the live picture and three lying down before presenting (by the list's width; Lars, 2026-12-15: a third of the narrow column was too small), as a computer draws them, so a phone and a computer are known
  again between them (Lars, 2026-12-15: worth the room; before, one group of rows with each part's whole text), and the foot of the list
  has more room than the + takes, so the last item's … scrolls clear of it (Lars, 2026-11-04). An overview
  (Lars, 2026-11-26, for anyone given a link to control it too, who must find their way at once): each item is one
  row, its kind's icon, title, overlay and comment as the computer's running order has them, until a tap opens it, which shows nothing on the screens; a
  programme point is a row too, with its icon and nothing to open. An open item keeps the same row, its chevron › turned
  to ⌄ as Notes' sections, its parts under it and the row sticking at the top while they scroll (Lars, 2026-11-26),
  its warnings and its tiles under the row, the row itself a faint blue, as the computer's chosen item is blue
  (Lars, 2026-12-19: the chevron alone was too small a sign); the
  chevron is at the far right, the … left of it, both at the same place in every row, and the shown item's row has the
  red dot at its left. Open are the item shown, following the shown part from item to item however it moves and closing
  again as it moves on, and those the user opened, as many as they like, each open until they close it (Lars,
  2026-12-15: one at a time, opening another closed the one before, and things moved unexpectedly with the tall
  slides); an item just added opens. A tap on an open row closes it, the shown one's too, which opens again with the
  next item shown. A round button at the bottom left, the + at the right its pair, says Fäll ihop alla while any item
  is open, closing every one, the shown one too, and Fäll ut alla while none is, opening every one.
  While the user has
  another item open, one they tapped, the list neither follows the shown part nor moves what they look at, until they
  add something or the item is removed (LIVE-R83); there is no button back to
  the shown part (a red "Till det som visas" was taken away, Lars, 2026-12-16). A part's number and VISAS are on its tile, as a
  computer's; a tap on a tile shows it. Each item is a
  section whose heading (name, LIVE dot, kind, …) sticks at the top until the next pushes it away. The shown part
  has a red ring and VISAS; the ones before look as the rest (not dimmed), as one goes back to them. No NÄSTA on the
  next (Lars, 2026-11-25: the slides' numbers say the order). The slide the arrows or a number made ready, which ↵
  shows, has a blue outline and "Tryck Enter för att visa", and a number typed lights the number of the slide it names; nothing is said
  over or under the live picture, and a number with no slide makes none ready.
- **The list follows the shown part** only when it changed some other way than a tap in the list (the arrows,
  someone controlling it remotely), and only when the part is out of view: nothing moves under a finger. On a phone a part
  tapped while it is half hidden, under its item's row or at the foot, is moved just enough to be seen whole, also the
  one shown already, and one tapped in another item stays where it is as the item shown before closes over it (issue 118).
  Where the whole page scrolls (`low`) it follows only when the live picture is out of view too, so Släck stays in place;
  a start, and zooming in to there, scrolls up to them, and zooming out again goes to the shown part (LIVE-R79).
  It goes on following after an item was added or removed, and another device's change moves nothing on a phone's
  screen but to keep the shown part in view (LIVE-R83).
- **Markera** in an item's … opens the computer's running order in its select mode (Lars, 2026-11-02: one list, as
  iOS's lists edit), that item ticked: one row per item, moved by ≡, the ticked ones moved together by Flytta upp and
  Flytta ned, a step a press (issue 81, PRES-R44), or removed together after a question; the shown item can move by its
  ≡ but not be ticked. Klar ends it.
- **An item's …** (on its heading) opens the same menu as its row's (see Left below).
- **Lägg till** (Sånger, Bibel, Text) adds right after what is shown, or after the last thing added while that is
  still ahead, so several additions keep their order; "Lägg till efter" in an item's … names the place instead.
  Before presenting it adds after the selected item, as Keynote adds after the selected slide, else after the last
  thing added, else last; a phone has no selection. One rule for a computer and a phone, the core's
  (`addPositionView`; Lars, 2026-11-18: the two differed).
- **The item on the outputs cannot be removed, nor ticked, black or not** (Lars, 2026-11-18): removed after Släck,
  the next → would find it gone and start the running order over from its first slide
  (packages/rust-core/test/scenarios.test.ts). A computer allowed it after Släck and a phone did not; now neither does.
  The list goes to the new item and marks it; nothing changes on the outputs. Adding and removing can be undone.
- **Utgångar** is a sheet as high as its content (centred on an iPad held upright, as iPadOS's form sheet, as are
  the other sheets): each output with its state and a switch. The outputs are equals in the list, not nested. Anslut
  tillfällig utgång, from the info sheet, opens a sheet of its own as
  Fjärrstyrning's (Lars, 2026-11-03): the QR code with one line under it, then the address to open (a tap copies it)
  and the four code boxes as rows of one group, with no numbered steps and no "eller".

## Live, columns (computer, iPad lying down)

Editing sits in the middle, before and while presenting: a section's heading names the item (it is not renamed in
the app, which confused: Lars, 2026-11-02), opens its song (Redigera) or edits its pictures, and under it are the item's warnings, its player,
its arrangement and its overlay. Markera in a row's … ticks items to move or remove together, that row first; the column has no … of its own (Lars, 2026-11-02). On a phone
an item's … holds the same but Byt namn (Lars, 2026-11-02): Redigera (plain, not "Redigera sången": Lars, 2026-11-02), the arrangement and the
overlay.

- **The bar** is the presentation's own, the same before and while it is presented, so its name stays in one place
  (the left column has none): "‹ Presentationer" at the left; in the middle the name, LIVE only while following another's session (this window's own has the red ■: Lars, 2026-11-02), and when
  and where, which open the info sheet (above); at the right round icons for Inställningar, no … (Lars,
  2026-11-01), and at the far right ▶ to start or ■ to end, which asks first. The cloud shows there while the
  sync has a problem. A template has no ▶, and its ‹ goes back to Presentationsmallar.
- **Presentationsmallar** (`/templates`; Mallar until 2026-11-29) is a page of its own beside the start page, not in Inställningar (Lars, 2026-11-02: a
  template opened from there left Inställningar for its editor, which felt out of place): reached by "Hantera mallar"
  beside the templates' caption in Skapa presentation, for who may change them; a round ‹ back to the start page, the
  templates as rows, + to make one. The first template is made with Spara som mall, since the picker shows only when
  there are templates.
- **Left:** the items, one row each, the shown one marked by a red dot in the room left of the row (Lars, 2026-11-02) and a tint across the
  whole row. Dragged straight away with the mouse (after 4 px, so a click still selects), Delete removes, and a
  right click or the row's … gives the item's menu, the same as its heading's … in the middle (Lars, 2026-11-03: the two
  differed), grouped as Apple groups a menu (Lars, 2026-11-03): Redigera (a song's page, or a picture item's
  pictures; a programme point's Byt namn) and Kommentar; Arrangemang › and Överlägg ›, each with the chosen one in grey and its choices in a submenu beside it,
  opened by a pointer resting on the row or a tap; Lägg till efter… (the kinds and Programpunkt, beside it)
  and Markera, nothing added above, as Keynote's Ny bild adds after (Lars, 2026-11-18); and Ta bort last, in red. A phone's sheet of an item's … has the same groups in the
  same order (Lars, 2026-11-05: it had the list's first). No Flytta
  upp or ned in the menu: a row is dragged, or moved with Alt+↑/↓, as Apple's lists have it; who cannot drag has them in
  Markera (issue 81). In Markera's select mode every row has ≡, and the shown item cannot be ticked. A click shows the item in the
  middle. A move, removal or addition shows a line with Ångra.
- **Middle:** the item selected at the left alone, its parts as a grid of slides; a click shows one (Lars, 2026-11-25:
  the whole order at once was a lot, so one item, as ProPresenter and EasyWorship show theirs). The selection follows
  the slide picked and the one shown, so ← → and ↑ ↓ past an item's last slide go on into the next, and the middle
  with them; the running order at the left is the way to another (no Nästa under the item: Lars, 2026-11-25). A phone
  keeps the whole order in one list.
  The slides are 384 px, and shrink to no less than 340 px where that fits one more to a row: three on an iPad lying
  down with both columns folded (Lars, 2026-11-03; `apps/web/src/pages/presentation-editor/SlideGrid.tsx`).
- **Audio and video while presenting** (Lars, 2026-11-06): each is shown and played alone, as a slide. An audio
  item has one slide, which the outputs show as the theme's background with nothing on it, and its tile a speaker
  and the file's name; shown, it plays from its start, and any other slide shown stops it (a video does the same).
  Their controls lie on the live picture, on a computer and a phone alike, not in the slides: the audio's name and
  Tona ut at the top, play and pause, the time, the seek bar and the length at the foot (`pages/live/MediaControls.tsx`).
  On the presenting window the live picture shows the video playing, muted, following the one that plays with its
  sound in the output window (Lars, 2026-11-07; docs/live.md "Where audio and video play"); a controller's shows its
  still. Before presenting an item keeps its preview player in the slides. Moving to another page stops neither audio
  nor video: the presentation is still live.
- **No folding of the columns** (Lars, 2026-11-29: never used, so its buttons were noise; folding was there from
  2026-11-03): the running order and, while presenting, the live column are always out on a computer.
- **No Scenläge.** The stage view is gone (Lars, 2026-11-01): the live view does it on a phone and a tablet, and a
  clicker's keys (→ ← Space PageDown PageUp, B and .) work on the live page.
- **Right:** the picture, Släck, the next slide, the overlays as switches (one shown at a time, drawn on the
  picture too), and the outputs folded to one line that says how they are ("3 på · 12 tittare", a green dot) and
  turns orange with what is wrong ("Kyrksal är offline"); a click unfolds the switches.

## The start page and the bar

The start page is one list of what happens in the church (docs/planning.md, "One list"; Lars, 2026-11-28): the
church's name as its title, Lista, Kalender and Tabell as icons, ⋯ and + in its heading row, and the filter "Med
presentation". What follows about the start page's views is from before; docs/planning.md says what they show now,
and how a phone has it: the church's name in the bar, the search and ⋯ in a capsule, + beside it, the filters under
the search (Lars, 2026-12-06, 2026-12-07).

The bar has only the user's picture (+ for Ny presentation is in the page's heading row, as on every page that lists something). The cog and the cloud go: the picture's menu holds the
name (no role or organisation), Inställningar (Mina inställningar is a row in it; since 2026-11-04 not in the menu, as the bar's cog is the one way there), on a computer used without an account that it is, with the way to one (issue 153; the start page has it as a calm grey button beside the church's name, or on a row of its own in a narrow window), Byt organisation (only with two organisations or more), the sync's state only while it has a problem, and Logga ut, with no line under each (Lars, 2026-11-02). The cloud shows
in the bar only when the sync has a problem (pending changes, offline, a server that goes on failing: spec 06 "Sync status"), with a dot on the picture; the menu says
what and offers Synka nu. The page keeps Visas nu at the top (a card as the list's, red only in its pulsing dot and the line "Visas just nu", the whole card opening it with a ›, as Music's Now Playing; the row below has only a small red dot: Lars, 2026-11-03), then Lista, Kalender or Tabell, chosen
in a segmented control under the heading (Lars, 2026-11-27, spec 03 screen 1: a church plans half a year at a time).
Lista is what is planned by month, what has no date folded into one row at the top, no past; Kalender a month with
dots, any month, the past too; Tabell a sheet with columns, the one place with columns (Lista keeps two lines at every
width: Lars, 2026-11-02). Each row has a date tile at its start (weekday, day and month; today's red), its time and place
under its name, and no number of items. Presentationsmallar is beside the + for who may change the templates. The bar has Inställningar's cog beside the picture, as a presentation's bar has it; on a phone, on every page, the
picture's menu has Inställningar instead (Lars, 2026-12-12: the start page alone had it so, and the corner changed between
pages). There is one Papperskorg, a row in
Inställningar's list (Lars, 2026-11-02); no list or page has its own.

## Inställningar

On a phone a list as iOS's Settings: a search field at the top, kept there as the list scrolls (Lars, 2026-11-06), which finds a row by its name or by words of its own ("projektor" finds Fasta utgångar) and what Mina inställningar holds (Färgtema, Språk, Lagring, Inloggningsmetoder) (Lars, 2026-11-03); Mina inställningar as a profile cell under it, then Bibliotek (Sånger,
Biblar, Bilder, Ljud, Videor), Presentation (Överlägg, Etiketter; "Överlägg" in Swedish, as FreeShow says it, since it lies over the picture: Lars, 2026-11-03), Visning (Fasta utgångar, Följ med, Teman, CCLI-rapport),
Organisationen (Användare, Organisationen, Organisationer) and Om Gospel Presenter, each with a coloured icon; a row
opens its page full width, with a round ‹ alone at the left of the dialog's bar (one step up) and the page's name in
its middle (Lars, 2026-11-02); Fasta utgångar (the church's projectors, TVs and computers) and Följ med (links
and QR codes anyone opens in a browser) are pages of their own, each with its floating + (Lars, 2026-11-02: Utgångar
is the word for all that shows, so neither page is "Skärmar" nor "Publika utgångar"). Överlägg, Etiketter,
Fasta utgångar, Följ med, Teman, CCLI-rapport, Enheter and Organisationen
open with a card as iOS's Settings has: the row's icon, the page's name and what it is for; the bar names the page
once the card has scrolled away. On a computer, and on an iPad held upright (from 680 px wide and 500 high,
the `split` variant; Lars, 2026-11-02), as macOS's and iPadOS's Settings: the same list at the
left, the page at the right. It stays a dialog over the page the user is on (on a phone as iOS's page sheet: it slides up to a little under the top, its top corners rounded, the page dimmed behind it; Lars, 2026-11-03); the
list replaces the dialog's side menu. Mina inställningar is grouped rows as iOS's Settings (`ui/Group.tsx`; Lars,
2026-11-02: no box around each choice), what is changed most first and no list or red button on it (Lars, 2026-12-13):
the account as a row (initials, name, address ›) opening its page (Profil, Inloggningsmetoder, Inloggade enheter);
Färgtema as three small window pictures side by side, the chosen one ringed (macOS's Appearance, iOS's Display &
Brightness), and Språk as a row with a pop-up menu, in one group; Kalenderlänkar and MCP, each with its count and a page
of its own; Den här enheten with a row Lagring (›, no size: Lars, 2026-11-03) and, in the desktop app, its switch; Mina
felrapporter; and Superadminläge last, for a Superadmin. Lagring is a page of its
own, as iOS's iPhone-lagring under Allmänt (Lars, 2026-11-03): the switch Spara kommande presentationer offline, Sparat
offline and Cache, each a group, with short texts and no row the user cannot act on;
a device that keeps nothing between reloads says so once, under the switch. The other pages of settings follow it: Organisationens inställningar's remote control is a row with a pop-up
menu and what the chosen one means under it, as macOS's; a user's and an organisation's page have their fields with no
card around them, their logins or members as a group, and Ta bort … as a red row of its own.
A song's page the same way (Lars, 2026-11-02, as Apple would): its facts as one card of rows (Namn, Upphovspersoner,
Förlag, År, CCLI, none side by side, hairlines between them, each a field whose name moves up as it is typed in); each part as a group, its label over its card with ⋯ for Flytta
upp, Flytta ned and Ta bort del, the card holding its text alone; Lägg till del in sky text; and at the foot one group of rows that push a page in, as
iOS's Settings pushes a page (Lars, 2026-11-03: as Historik, not sheets): Arrangemang with the order in grey, Noter och
länkar with how many, and Historik; then Radera sång as a red row. An arrangement's page is iOS's list in edit mode:
its parts with a red ⊖ and ≡, every part of the song under them with a green ⊕, Ta bort arrangemang in red.
The library pages alike (Lars, 2026-11-03): Sånger, Biblar, Bilder, Ljud and Videor have one title, the page's; their +
(and Sånger's Importera) floating at the bottom right; the search under the title, never in a card; the list alone in
its card, Bilder's pictures on the page itself as Photos'; "{n} bilder" under it; and the whole page takes files, shown
only while they are dragged over it (Lars, 2026-11-04: no dashed place drawn all the time).
New songs, slideshows, overlays and themes are made at once and named in their editor (Lars, 2026-11-04,
`ui/justCreated.ts`): + makes "Ny sång" and opens it, the name focused and picked; an editor with Format opens it, the
name in it. Organisationer is "Alla organisationer", so it is not taken for Organisationen above it.
Papperskorg the same, its Töm papperskorgen a red row last. Every list page in Inställningar (the library's, Användare,
Alla organisationer, Papperskorg) has the same search under its title, iOS's filled grey field as "Sök i inställningar"
(ui/ListSearch.tsx); in a library it and the row under it (the order, the views, Välj) stay at the top as the list
scrolls, and a jump to a caption stops below them (`StickyBar` in ui/PageContainer.tsx, Lars 2026-11-06). A picture has no … on it: a right click or a finger held on it opens Radera at that point, in
the menu an item has (PictureMenu); a context menu opens over dialogs. A page opened alone from outside Inställningar (a song
from a presentation) is as narrow as iPadOS's form sheet, 672 px; Inställningar's pages have 20 px at the sides and
28 px between groups. Historik as Mail and Notes: the versions under a heading for each day (Idag, Igår, a date), each row
its time; the preview beside them when the page's own column has room (576 px), else a version tapped opens on its
own with ‹ Versioner (and Escape) back.
Sånger as Music's Låtar and Contacts: the search under the title, the songs in sections by letter with an index along
the edge from 20 songs, how many in grey under the list, + for Ny sång, and beside it a round, quieter button for
Importera från ProPresenter…, floating with + in Inställningar; .pro files dropped anywhere on the page import too, and the import's progress shows only while it runs.
