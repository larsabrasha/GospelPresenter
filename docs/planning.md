# Planning: the calendar, who does what at each event

Step 1 built (2026-11-28); "Later" is not. Lars, 2026-11-17: the church plans every gathering in a shared spreadsheet, and the app
should take its place. It is not an app of its own ("Gospel Planner" was weighed): the people who plan are the people
who make the running orders, and accounts, roles, sync and offline are already here; a second app would be a second
thing to install, sign in to and keep in step. It is held to the app's aim: simple, for small churches, not Planning
Center. Lars, 2026-11-28: one list on the start page, of what happens in the church, each row an event with its
presentation when it has one (two parts, Kalender beside Presentationer, were built first and taken back the same day:
"Kalender" in several places confused); an event's fields are its own and free, made from templates;
a name in a field is a link to a person in the app or free text. Later the calendar is to hold the renting out of the
church's rooms and a public calendar too (not in step 1), so nothing in it is tied to services.

## What the spreadsheet shows

The church's sheet (kept out of the repository: it names members; the copy of 2026-11-17 runs from December 2025 to May
2027, 90 rows) is a row per gathering and a column per task: date and time, gathering (its title), meeting leader,
sermon, music, intercessors, sound, pictures (the ones who run this app), other (a note), and the children's group. Most
rows are Sunday services at 11; others are a café every other Friday 15–18, a day of prayer across two days, a seminar
at 14 and 16, the annual meeting, a weekend away, a summer party, several with no tasks filled in, and the coming
Sundays with a date only. What it tells the design:

- **A cell is text, not a person.** It holds couples ("A and B"), short names (initials, a first name and a letter), a
  group's initials, "and others", notes ("plays the hymns"), a doubt ("Per A??"), and "-----" for a task not needed.
  Requiring an account, or one person, per cell would make it harder than the sheet.
- **The tasks are the church's own, and differ by gathering.** Another church has no children's group called that, and
  has a coffee rota; a café needs other tasks than a service, and a room let out other tasks again (the key, the
  cleaning).
- **Times are looser than a date.** A range, two times on one day, two days, no time, a feast's name beside the time
  ("kl 11 pingst", "Långfredag").
- **Not every gathering has a running order.** A café or a day of prayer has none; a service has one.

## One list

The model in one sentence: "Startsidan visar det som händer i kyrkan. En presentation är det som visas på skärmen vid
en händelse." A row is a **händelse** (English: event).

- **The start page** has the church's name as its title, and at its right Lista, Tabell and Vecka as icons (Tabell not
  on a phone, nor in a window lower than 500 px, a phone lying down: Lars, 2026-12-13), then the search and ⋯ in one capsule, then +, all as tall as the capsule (Lars, 2026-12-07: a computer
  as a phone has it, below); the title and the filters keep Lista's column in every view,
  only Tabell's and Vecka's own content as wide as the window. ⋯ (Importera från Excel and Skriv ut…; for an Admin, under a line, Presentationsmallar and Händelsemallar; Lars, 2026-11-29: the word that tells them apart first) and +, which
  opens Ny händelse at once: no menu of presentation or event before it (Lars, 2026-11-29: fewer choices; a
  presentation without an event is rare), the template being the one choice, and Bara en presentation its last row.
  `n` does the same. A row opens its event; the button at its end, "Presentation", opens its presentation, shown only
  when it has one (Lars, 2026-11-28; the same button is Tabell's column Presentation and Vecka's screen; Lars,
  2026-11-30: not Skärm; Lars, 2026-12-10: no "+ Presentation" on a row, a presentation is made from the event's
  Program). Presentations without a date fold into one row at the top of Lista. An
  event's page is `/calendar/{id}`; `/calendar` alone leads to the start page. Back from an event, or anywhere, the
  start page stands where it was scrolled to, each view its own place, as every page does (docs/look.md).
- **Search and quick filters**, under the title, always on a computer (Lars, 2026-12-08: behind 🔍 from 2026-12-07, and always before), on a phone once 🔍 opens them, on a computer without ✕ (Lars, 2026-12-09: one way to clear each thing, the field's own ⓧ its text and Rensa the filters; Escape the one, then the other); each with its icon, adding up: a search through the titles, places, descriptions and what
  the fields say (all of it, past events too, while something is typed: in Lista and Tabell what is to come under Idag och
  framåt, the nearest first, then what has been under Tidigare, the latest first, a heading only over something; issue
  156: oldest first before, so last Sunday stood under years of others; with Datum on, the month in its order); **Datum** (Välj dag before; Lars, 2026-11-30,
  variant A of a mockup), a month above the list or the table (each week's number at its row's left; Lars, 2026-12-08), which then shows that month, or a day tapped in it, the
  past too, the chip showing what it has chosen ("December", "Idag", "tors 5 november") with ✕ while it is on; filters
  are white with a hairline, ✓ and light blue while on, and Rensa after them turns them all off; **Med presentation**, what the start page
  showed before; **Mina**, events with the signed-in member in a field as a person (Saknar folk, events with a field
  missing someone, went: Lars, 2026-11-29, what is missing is not to be pointed at); **Lokaler**, while the church
  has a room (Lars, 2026-12-08: beside Kalendrar, over Vecka alone before), the rooms ticked in a list in a dropdown
  under a chip that says which are shown, Alla lokaler, one room's name or how many, the events without a room a box
  of their own (Utan lokal), an event shown while one of its rooms is, in Lista, Tabell and Vecka alike. Kalendrar's and
  Lokaler's lists start with Markera alla (Lars, 2026-12-09; Kalendrar had Visa alla after its list before): ticked
  while all are, half while some are, a tick turning them all on and, with all on, off. On a computer the filters wrap
  rather than scroll sideways, so Rensa is never cut (Lars, 2026-12-09). The quick filters are this device's, as the view is; the search is not kept. The view, the search and
  the filters, Datum's month or day too, are also in the address, to be bookmarked (Lars, 2026-12-09; `startUrl.ts`):
  an address that names them shows them over the device's, and the page writes what it shows into it without a step
  in the history, Lista unnamed as the default (Lars, 2026-12-10), so Lista with nothing on is the bare `/`. Vecka's
  day is in it once it is not today (`week=`, Lars, 2026-12-13): a swipe or an arrow is no step in the history, and back
  from an event's page comes to the week, and on a phone the day, it was opened from, not to today's.
- **On a phone** (Lars, 2026-12-06, variant D of a mockup: the page took too much room, and the search is seldom
  used; the heading row the same on a computer since 2026-12-07, the search not since 2026-12-08) the church's name is in the bar beside the logo, in place of the app's name, and Inställningar in the picture's
  menu under the name rather than a cog (Lars, 2026-12-07; in ⋯ before). Under the bar one row: Lista and Vecka at its left, and at its right the search and ⋯ in one capsule (calmer
  than two round buttons). The search opens as a field on a row of its own under it, that row staying (Lars,
  2026-12-06), and the filters under it as chips, not in ⋯ (Lars, 2026-12-07). It stays open while a filter is on,
  through a reload, so a narrowed list shows why; its ✕ empties the search, turns the filters off and closes it, and
  🔍, lit while it is open, does the same. ⋯ has what it has elsewhere.
  + is at the right of the capsule, as tall as it, as a computer has it at the right
  (Lars, 2026-12-07: it floated at the bottom right before, a second floating button beside the search of everything).
- **Vecka** (Lars, 2026-11-30, from a mockup: as Apple's Calendar and Outlook show rooms): a week, Monday to Sunday,
  Sunday's name red and Saturday's and Sunday's columns a shade darker, as Apple's Calendar has them (Lars, 2026-12-10),
  the whole day, 00–24, opened scrolled to 07 or to an earlier event, the hours scrolling under the days' names on a
  computer and the page under the strip on a phone (Lars, 2026-12-13, as Apple's Calendar; 08–22, widened, before), an
  event past midnight on both days and one ending at 00:00 not on the day it ends, as calendars show them, each event in its calendar's colour
  ([calendars.md](calendars.md); Lars, 2026-12-07, in place of its first room's), the rooms Lokaler leaves out
  hidden (among the filters since Lars, 2026-12-08; a chip over the week before, as iPhone's Calendar: 2026-11-30). An event in two rooms is one block naming both (Lars, 2026-12-01: once, not once per room), shown while one of them is; blocks that overlap stand side
  by side, and a room taken twice at once is ringed in red with Krock. An event without a time stands over its day's
  hours, in that row on a computer; one without an end lasts an hour. A block opens its event. A free hour tapped opens Ny händelse with that day
  and time (over the template's, an hour long) and the rooms as chips, the one room shown picked already. On a computer
  a row heldag stands under the days' names, as Apple's Calendar's all-day row, holding the events without a time; a
  day of it clicked opens Ny händelse with that day and no time (Lars, 2026-12-10), 24 px of it free under the day's
  events to click (issue 82; 2 px before). The week's
  number, its days under it, and ‹ Idag › at its right, in one capsule (Lars, 2026-12-07), are one row; the number and its days open a month, as iOS's Calendar's
  title, where a day chosen shows its week (Lars, 2026-12-07); the search, hidden until 🔍,
  searches and filters the week too, all but Datum (Lars, 2026-12-07; before, none stood over Vecka: 2026-11-30). A phone shows the week as a strip of days, a dot
  in each calendar's colour under a day with events, and the day picked under it (`WeekView.tsx`, `week.ts`); the week's
  title, ‹ Idag › and the strip stay at the top while the day scrolls under them (Lars, 2026-12-10). Both are swiped as
  iOS's Calendar's (Lars, 2026-12-10; `WeekPhone.tsx`, `ui/swipe.ts`): the strip to the week before or after, the
  same weekday picked in it, the day to the day before or after, into the next week from Sunday; the finger takes
  them along, the next week or day seen beside as it moves, and let go a quarter of the way or flicked it goes on, else
  back. So the next is there as it comes, Vecka reads the weeks either side of the one shown too.
- **Empty**, it explains itself: "Planera det som händer", what it holds, Ny händelse and Importera från Excel (no "ni" or "vi" in the app's words: Lars, 2026-11-28). No setting turns the calendar on or off.
- **A presentation is what shows at an event** (Lars, 2026-11-28): a presentation with a date has its event, and
  the date is the event's. Ny presentation with a date (from a template too) makes the event with it: the
  presentation's name, date, time and place, seen only inside the church, no fields; its id is the presentation's,
  the same on every device. A presentation without a date has none: a draft, or one used again and again (a welcome
  picture); given a date, it gets its event then. The upgrade to schema 30 gave each presentation with a date, out of
  the trash, its event the same way.
- **One date, the event's**: a presentation has no time or place of its own (Lars, 2026-11-29): its info sheet shows
  its event's date, time and place, and its box opens the event's page, where they are changed (Lars, 2026-12-12),
  written on the event, which its presentation follows (it keeps a copy,
  for its sorting and its bar). Skapa presentation (Bara en presentation) asks no date, time or place (Lars, 2026-12-07); a
  date given in the info sheet to one without an event makes the event (`eventFollowsPresentation`), so a church that only makes presentations never opens Kalender.
  One name and one description (Lars, 2026-11-29): a linked presentation is named by its event's title (a blank title
  leaves the name) and has its description; a presentation renamed gives the event its title. A presentation's date
  taken away lets its event go; the event stays in
  the calendar, as an event has a date. An event has at most one presentation and a presentation at most one event.
- **The link**, shown from both sides with the same icons. An event with a presentation shows a screen icon (a chip in
  Lista, the last column in Tabell; Lars, 2026-12-07: right after the title before) and, on its page, its **Program** (Lars, 2026-11-29: planning writes
  the order of the service, not slides for the wall): the presentation's running order, the same list and the same
  editing as on the presentation's page (Lars, 2026-11-29): Lägg till's every kind through the same dialogs, rows
  dragged into order, each row's menu (Lägg till efter, Kommentar, Arrangemang, Markera, Ta bort), what is added going
  after the selected item, else last (what is added is selected, so several keep their order), and Öppna
  presentation › by the heading for the slides, as iOS puts "Visa alla" (Lars, 2026-11-30, variant E of a mockup). It is
  drawn as Medverkande is: a white card, rows edge to edge with hairlines, the selected one light blue, Lägg till its
  last row. It is the presentation's own running order, not a list of its own: the first
  item added makes the presentation, with the event's title, linked; Börja från en mall… starts it from a presentation template
  instead (`EventProgram.tsx`). Empty, it says so as iOS shows an empty list (Lars, 2026-11-30, from a mockup): an
  icon, Inget program än, what belongs there in a sentence, Lägg till filled, and Börja från en mall… quieter under it
  (`ProgramEmpty.tsx`). A picture item's pictures are edited in the presentation. The event's page offers no Ta bort presentationen
  (Lars, 2026-12-10: tried beside Radera händelsen, it did not look well); a presentation goes to the trash from its
  own page. A presentation shows its event in its info sheet, the box opening the event's page, whose ‹ comes back to the
  presentation (Lars, 2026-12-12). One with a date
  whose event went to the trash offers Lägg i kalendern, making a new one.

## The calendar

An event is in one of the church's calendars, such as Gudstjänster or Barn och unga: [calendars.md](calendars.md).

- **An event**: a date, a start time, an end date and an end time when there are any, a title, a place, a description,
  its fields, its note, whether it is shown outside the church (below), and the presentation it is linked to, if any. Deleted, it goes
  to the Papperskorg as a presentation does; its presentation stays.
- **All day**, as iOS's Calendar (Lars, 2026-11-28): an event has times or is all day, and no time is all day (as an
  .ics event of a date only is); with an end date, all of several days. A switch Hela dagen hides the times; turned
  off, it gives 11–12 to change. A new event without a template, and a new template, start at 11–12, as iOS gives a
  new event an hour; imported rows without a time are all day.
- **Its length** (Lars, 2026-11-28): an event from a template takes the template's start and end time, so its length.
  A start moved moves the end as far, as Apple's and Google's calendars do: the end time with the start time (unless
  the change names the end too), past midnight for an event of 12 hours at most (a longer one's stays where it would
  pass it), the end date with the date. No end is made up where there is none: the sheet has start times only.
- **Ending after midnight** (issue 172): an end time before the start, with no end date chosen, is the day after when
  that makes the event 12 hours at most: 23:30 to 00:30, 20:00 to 08:00. The end date is stored as any other, and the
  form says it under Slutar: "Slutar nästa dag, måndag 4 januari 00:30." It goes away again when the end is moved to
  before midnight. Longer than 12 hours (11:00 to 10:00) is most likely a slip and is an end before the start (below):
  9 typed for 21 always makes an event 12 hours too long, so that slip never passes. Such a night, a camp's, is made
  by choosing its end date. The rule is the core's (`endDateFrom` and `keepLength` in `packages/core/src/calendar.ts`),
  the same for the two forms, a change through MCP, the import from Excel and a date given through the presentation.
  The event's page, Lista, Tabell, the printouts and Vecka's card write "23:30 – mån 00:30"; Vecka draws it on both
  days, and the feed, the rooms' clashes and the kiosk go by its end date. An event stored before this stays as it is
  until its times are changed.
- **Ending before it starts** (issue 83): Ny händelse and the event's Tid do not take it. The error stands under
  Slutar and nothing is saved until the times are right (`endsBeforeStart` in `packages/core/src/calendar.ts`). In Tid
  what is typed is saved as in other fields, half a second after the last key and when the field is left, and a moved
  start moves the end from the times the field got focus with: 20:00 is typed by way of 02:00. Where a pause saved a
  first digit (an end at 01:00) and what is typed then is wrong (17:00 on an event that starts at 18:00), the half-typed
  time is taken back when the error shows for half a second, and at once when the sheet closes or the page goes out of sight: the event has the
  times from before the typing, but for what someone else has changed meanwhile (issue 136). A start emptied makes
  the event all day once it is left so, as a 12-hour field is empty for a moment while typed in. An event stored as 22 to 01 on one day, an import's or an old
  one, says nothing until it is changed, and may move to another day as it is. A template from 22 to 01 gives its event
  the next day as its end date, however long the night: it has no date, so its times are not checked, but its form says
  "Slutar nästa dag, 01:00." too. An import from Excel leaves a row out that ends before it starts, and names it among
  the rows left out; an MCP client is refused (`invalid-args`) and told to name the end date.
- **The description**: free text about the event, written for whoever comes ("Vi firar nattvard. Kyrkkaffe efteråt").
- **Fields** (the tasks: "Medverkande", as a church's programme says it, the word everywhere a field is spoken of (Lars, 2026-11-29; "Vem gör vad" and "uppgift" before): an event's own list, each a name and what is in it, in an order. Any member
  adds a field to an event, renames it, moves it or removes it; nothing is shared between events but the names offered
  (the names other events' fields have). What is in a field is a list of entries, each either a **person** (a member of
  the organisation, a link) or **text** (anything typed: "Maria Ek m fl", "–", "spelar psalmerna"). Typing offers the
  organisation's members first, then the texts written before in fields of that name; picking a member makes a chip,
  anything else stays text. Nothing checks a text.
- **A person**: a chip opens the person: their name, their picture, and their coming events with the fields they are
  in ("Förebedjare sö 29 nov, Predikan sö 20 dec"); their e-mail address for an Admin only, as Användare shows it. A
  chip keeps the member's name as it was when picked, so it shows offline; the members offered come from
  `GET /api/people` (any member: ids and names, no address or role), kept on the device for when it is offline. The app
  keeps no pictures of its members, so the person's view shows their initials. A member who leaves stays a chip with
  their name; their view then says they are no longer in the church.
- **Templates** (Händelsemallar, beside the Presentationsmallar): a title, a weekday (Veckodag in its Tid, Ingen or a
  day from Monday; Lars, 2026-12-07: here, and no longer on a presentation template, which has only its name and its
  running order, its day, time and place an event's), a time, a place, a description, the fields (with
  what is in them, when the template fills one in), Intern or Publik, and the note. Ny händelse asks
  in two steps (Lars, 2026-12-07, variant A3 of a mockup): first what it starts from, the templates under Mallar,
  each with its weekday, time and rooms (or place), "Söndag · 11:00–12:00 · Kyrksalen", and under Utan mall Tom händelse (an event with no fields) and Bara en
  presentation; then its title (the template's name to start with) and when, its date, Börjar, Slutar and its rooms, the template's to start with (a new start keeps
  the length; the date the weekday's next, today while the template's start is still to come, else today; a free hour
  of Vecka its own day), and Skapa at its top right; ‹ (Tillbaka) or Escape goes back to the first step. Both are sheets, as the event's Tid and Plats. The event is a copy, changed afterwards on its own, and nothing
  links it to the template. A template may name a presentation template (Presentation on its page; Lars, 2026-11-29:
  Gudstjänst holds the usual tasks and makes the presentation): an event made from it gets a presentation from that
  template, named for the event, linked, so Ny händelse from Gudstjänst gives the tasks and the running order in one
  tap. The template keeps the name in its `presentation_id`; a presentation template in the trash makes none. An Admin makes and edits the templates, as the presentations', under Händelsemallar in ⋯ or by Hantera mallar beside Ny händelse's Mallar (Lars, 2026-12-12; not in Inställningar, where a row would leave it for the page), a page laid out as
  Presentationsmallar's (Lars, 2026-12-07): ‹ and + in one row, under them the card a page in Inställningar has at its
  top, an icon, the title and what they are for (Lars, 2026-12-10), then the picture and Skapa mall while there are none. While
  the organisation has none, Ny händelse offers Gudstjänst with Mötesledning, Predikan, Musik, Ljud and Bild, made on
  the device; no template is stored for a new organisation.
- **The note** (Anteckning, schema 32; Lars, 2026-11-30): free text for those in the church only, never shown outside
  it, under the description and told so ("Syns bara här i appen, aldrig publikt"): who rents the hall, a key to fetch.
  A template's is copied with the rest; the search finds it.
- **Who may see it outside the church** (Lars, 2026-11-30): a pill among the chips under the title in the event's (and
  the template's) header, Intern with a lock or Publik with a globe (the word on a phone too since 2026-12-02), always in sight, as a document's
  sharing is; a tap opens the two, each told under its name. Not a row of the form, as it is seldom changed. Intern, only the
  organisation's members; Publik, anyone sees its title, time, place and description in the public calendar (below,
  "Calendar feeds"), and Lista and Vecka mark it with a globe. Intern on a new event and a new template; an event from a template
  takes the template's.
  Synlighet before it, with Dölj publikt, Visa som upptaget and a word for it, was hard to explain and could go wrong:
  schema 32 hid each event shown as busy and dropped its word (`busy_word` stays, always null). A rental is a template
  (Uthyrning), its renter in the note; that its room is taken shows by the rooms. Fields are never shown outside the
  church.
- **Rooms** (Lokaler; Lars, 2026-11-29, schema 31): the church's rooms, a name each, kept by an Admin under Inställningar
  (Organisationen, Lokaler). An event, or a template, takes one or several of them: on its page in the sheet its place
  chip opens (Plats: the rooms, then Annan plats; Lars, 2026-12-02), in a presentation's info sheet a row
  (Lokaler, the rooms taken or Ingen, ›) that opens a sheet of the rooms; a tick on each taken, as Apple's Calendar has its Plats (chips until Lars,
  2026-11-29: they looked chosen whether they were or not), beside its
  place as written ("Annan plats" once it has a room), for somewhere else or a word to add; where it is shows as the
  rooms by name and then that text, on the start page, in Tabell, the info sheet, the printouts and its presentation's
  place. An event made from a template takes its rooms. When another event, out of the trash, takes one of its rooms
  while it does, the form says so in amber ("Lillsalen är bokad 11:00–12:00 av Fika"): a warning, saved all the same,
  the first step towards letting rooms out. An event with a start and no end holds its room an hour; one all day, its
  days. A room deleted leaves the events that took it, which keep their text.
- **Empty**: a field with no one in it shows a grey dash on an event's page, in the info sheet and in the printouts,
  and is blank in Tabell, as a sheet's cell (Lars, 2026-12-07), and nothing points it out: no "2 saknas" on Lista's row and no filter for it (Lars, 2026-11-29: "saknas"
  sounded negative, and should not show at all). A field not needed is removed from the event, or holds "–".
- **The views**: Lista (a row per event by week, as activities come back week by week (Lars, 2026-12-10; by month
  before), each heading the same from its left, "Vecka 50 · 7–13 dec", the year when not this year's, and "(denna
  vecka)" or "(nästa vecka)" after it; a date tile of the weekday and the day, the month left to the heading, a
  Sunday's weekday red as an almanac's red days (Lars, 2026-12-10), the time and place, the first filled fields,
  the presentation button) and, from a tablet's width, Tabell (the window's whole width; Lars, 2026-12-08: up to 1600 px before, it scrolled sideways with room at its sides) (the sheet, by week as Lista, each week's heading a row of its own kept at the left as it scrolls sideways, and a Sunday's weekday red (Lars, 2026-12-10); as tall as the page's room under its heading and scrolling itself, a sheet's frozen panes, so the columns' names stay at its top and the week's heading right under them, the next week's covering it (Lars, 2026-12-10): date and time kept in view while it scrolls sideways, with a shadow at their right while it is (Lars, 2026-12-10), the title,
  a column per field name among the events shown, those of the event templates first in the templates' order (by title)
  and each template's, the others after them in the order they first come (Lars, 2026-12-08: in the order they first
  came alone, the columns moved as events passed), then the presentation's (Lars, 2026-12-07); a cell is
  edited in place, every cell alike: one where the event has no field of that name makes it with the first name typed;
  Lars, 2026-12-07; a click anywhere in a cell writes there, a hovered cell lightens and the one written in is framed in
  blue, as a sheet's, an empty one then saying "Lägg till namn": Lars, 2026-12-08). On a phone, Lista only.
  Lista and Tabell show what is to come, and what has been when asked for (Visa tidigare, below); Vecka, Datum and the
  search reach it too. An event's page (Lars, 2026-12-02, from a mockup:
  the narrow form left most of a computer's screen empty, and told the time and the place in a dozen rows), in the
  page's column of at most 720 px: a header of the title, typed in where it stands as the heading ("Lägg till titel", focused,
  while empty; under ‹, which stands alone on its row as iOS 27's large title has it, the title and the chips in line
  with the cards below: Lars, 2026-12-07), and under it a chip for each thing told of the event as a whole, which wrap: the
  day and the times, which open a sheet Tid (Hela dagen, Börjar, Slutar), the place, which opens Plats (the rooms,
  Annan plats), a rental's renter, and who may see it; the sheets save as they are changed, and ✕ closes them, as
  every sheet's (Lars, 2026-12-02: not Klar).
  A room taken by another event at the same time is warned of under the chips. Then, in one column read downwards:
  the description and the note (first, as a rental has only them), Uthyrning, "Vem gör
  vad" (Medverkande since 2026-11-29; a row per field, edited in place, Lägg till medverkande at its foot, a link that adds a row above it to name: Enter or leaving
  it adds it, empty or Escape takes it away; Lars, 2026-12-07), and "Presentation" ("På skärmen" until Lars, 2026-11-29; the link
  above). A presentation's info sheet keeps the form of rows.
- **Visa tidigare** (issue 156; Lars, 2027-01-01, from sketches, in place of 2026-12-07, when "Tidigare händelser (n)"
  at the list's end went as a list of the past grows long, and nothing then said that there was more): a grey button
  over the first week of Lista and Tabell, while the church has events behind it. A press shows the four nearest weeks with something
  in them that fits the filters, oldest first, above what is there; the next press four more, and "Inget tidigare."
  stands in its place once there are none. Under them a line, Idag och framåt, with Dölj tidigare at its end. This
  week's days that have been are under Tidigare denna vecka, and a past event's date has no white sheet, its name and
  buttons as clear as any. What one looks at stays where it is on the screen as the weeks come and go (`usePast.ts`:
  the place of what is under them is measured before they are drawn, and the page scrolled by as much as it moved).
  Back from an event the same weeks stand where they stood; a reload, another view, another filter, or the church's name pressed starts
  at today, so the page opened for today's service never opens at Christmas. With Datum on or a word in the search the
  button is not there. "Inget planerat framåt" has it beside Ny händelse. By the keyboard the focus goes to the latest
  of the weeks that came, and ↑ goes on back. Skriv ut… takes the weeks shown with it. All that has been is read, but
  only while some of it is shown ([performance.md](performance.md), "The start page"). Tabell has the same, the button a
  row under the columns' names, which stays at the left as the table scrolls sideways; a column only the weeks that have
  been have a field for (or Lokal, when only they have a place) comes last of all, after Presentation, and none of
  those there were moves or gets narrower (`heldColumns.ts`), so no row to come gets higher: the table scrolls sideways when they do
  not all fit. Each column keeps its place until Dölj tidigare, whoever writes in it or takes the last name out of it, and
  a new one comes last, so the cell being written in is never moved. An earlier week's rows leave the year to its heading.
- **Who may**: any member edits events and their fields, as in a shared sheet; an Admin edits the templates.
- **Rentals** (Uthyrning; Lars, 2026-11-30, from a mockup; schema 33): an experiment, off for every church until a
  Superadmin, in superadminläge, turns it on for one under Organisationen, Experiment (`org_settings` `rentals`). While
  it is on, an event or a template has a group Uthyrning after its note: Lokalen hyrs ut, a switch, and then Hyresgäst
  and Kontakt (free text, three lines); an event with a renter, empty while unnamed, is a rental. Its page has a violet
  pill with a key and the renter among the chips under the title, Lista names the renter where other events have their first fields, and
  Uthyrningar, a filter chip, shows only the rentals. Only an Admin (`ManageRentals`) makes a rental, changes it,
  removes it or makes an event from a rental's template, which the others are not offered; the core refuses them, on
  the server as on the device, and the event's page shows them a rental as text: when and where, the note, the renter,
  and who changes it. Nor do they change it through its presentation: a rename, a new date, time or place of the
  presentation, or linking the presentation to another event, is refused when it would write a rental, and emptying
  the trash leaves a trashed rental there. Off, nothing of it shows and the core refuses a renter; what was written stays, and any member
  edits such an event again. The contact is on every member's device, as all the church's data is (local-first): the
  app hides it from no one who sees the event. A rental's template is a template with the switch on.
- **Sync and offline**: as everything else: the organisation's tables, mutators and views in `packages/core`.
- **History** (Lars, 2026-12-10: as a song's, and as Google Docs' version history): an event's page opens Historik, a
  row above Radera händelsen. Before the server runs a change to what an event holds (its title, times, place and
  rooms, who may see it, its calendar, description, note, renter and contact, and its fields: their names, who is in
  them and their order), it keeps the event as it was (`event_versions`, schema 36; event-versions.ts), as it keeps a
  song: one person's changes within 30 minutes of the newest version make no new one, anyone else's do, and devices
  write none. A change from the linked presentation (its name, date, time or place) keeps one too; the link itself and
  the program are no part of it. The versions sync to every device, so the history reads offline; to keep that small,
  an event keeps at most 20, and none once its last day is 30 days past: whenever the server keeps a version, the
  history of every event past that goes (Lars chose this over a history kept on the server alone). A template and an
  event in the trash keep none. The page lists the event as it is now (Nuvarande version) and then each version kept,
  newest first by day, each with the time and the member whose change made it, and what that change was, "Predikan:
  ~~Kalle~~ → Lisa"; the oldest kept says only that it is from before its time. Återställ, after a question, gives the
  event the version: its fields with their ids, its rooms that are still there, its calendar or the one that took its
  events; the renter and the contact only for an Admin while the church has rentals on. It keeps the event as it was
  first, and the presentation follows as it follows any change. A rental a member may not change shows its history
  without Återställ.
  A presentation has its own history the same way (Lars, 2026-12-10), a row Historik in its info sheet that opens a
  page of its own (`/presentations/{id}/history`). It keeps the presentation whole: its name, date, time, place,
  description and theme, and its running order, each item with its title, note, arrangement and overlay
  (`presentation_versions`, schema 36; presentation-versions.ts). Every change to these keeps one by the same rules,
  a change from its event too; one 30 days past its date keeps none, and one without a date keeps at most the 20. The
  page shows the running order's changes as short lines: "Lagt till: Härlig är jorden", "Tagit bort: Läsning",
  "Flyttat: Psalm 1" (only the item moved, not those it passed), "Anteckning på Psalm 1: ~~Solo~~ → Kör". Återställ,
  for everyone who may change presentations, gives back the items with their ids; one whose song, picture or slide
  has gone for good since comes back shown as missing, as it is today, and an arrangement, overlay or theme removed
  since is none. While the presentation is shown anywhere, the question says the running order changes on every
  screen at once. The event and its presentation keep a history each: what they share (name, date, time, place)
  shows in both, and a restore in one keeps a version in the other.
- **Import**: a spreadsheet (xlsx or CSV; Google Sheets exported as either) with a header row: the first column is the
  date and time, the second the title, every other column a field, which an event gets where its cell is not empty. A
  cell is text, split on nothing; a cell that is exactly a member's full name is that person. Dates without a year
  ("Sö 4/1 kl 11") take the year that makes the weekday right, near the rows around them; a date without a weekday
  ("12-13/9") takes its neighbours' year. Read: "kl 11", "kl 11.00", "kl 15-18" (an end time; "kl 22-01" the day after),
  "Lö 3/1-Sö4/1 kl 11-11" and "12-13/9" (an end date). Anything else in the first column ("och 16", "pingst",
  "Sommarfest?") is kept in the description. A row with a date and nothing else is an event without a title. Imported
  events are Dölj publikt. Before anything is saved, the import shows how many events it read and the rows whose date it
  could not read or that end before they start ("kl 11-10"), which it leaves out.
- **Import from a calendar** (Lars, 2026-12-08, for a church's Google calendars): Importera från kalender in ⋯, beside
  Importera från Excel. An address or a file: an `.ics` address (`webcal://` read as `https://`), a Google Calendar link
  (each calendar it names, `src` or `cid`, read at its public address), or an `.ics` file chosen. An address is fetched
  by the server (`POST /api/calendar-import`), as MCP's pictures are (https only, never this machine or a private
  network, at most 5 MB and 20 seconds), since a browser may not read another site's calendar; the core reads the text
  on the device (`eventsFromIcs`). Before anything is saved it shows each calendar read, its name and how many events,
  ticked, and the calendar its events go to: the church's calendar of the same name, else for an Admin a new one of that
  name, else the first. The events from today: each that ends today or later, and a repeating one as each time from
  today to a year ahead or its own end (daily, weekly on its days, monthly on a day or a weekday such as the second
  Sunday, yearly; every n; a count or a last day), its dates left out left out and a time moved as moved. A rule it
  cannot read leaves the event out, named. Title, description and place as the file has them, the times in the church's
  time zone, a day's event without a time, several days with an end date; imported events are Intern, as from Excel.
  Each event's id comes from its UID and its start, so importing again adds only what is new (not what was put in the
  trash); what changed in the other calendar is not changed here.

## Step 1

The calendar's tables (`events`, `event_fields`, schema 29; each dated presentation's event, schema 30), mutators and
views in the core, and `GET /api/people`; the start page as one list of events (Lista, Kalender, Tabell, "Med
presentation"), an event's page with its fields, persons and description, a person's view, the templates for an
Admin, an event's note (schema 32), Intern or Publik (stored and offered; nothing outside the church shows it until the
public calendar is built), a presentation with a date always an event's, and the import. Its row in
`docs/scenarios.md` and the e2e tests it names.

## Later

- **A public calendar's page**: a web page of the events that are Publik, to link to or embed; the feed is built (below).
- **Repeating**: an event made again every week or every other week up to a date, as separate events changed one by one
  afterwards; no rule kept that edits all of them.
- **A month view** in Kalender, as the start page's.
- **Renting out rooms**: the church's rooms as a list rather than a place typed in, two events in one room at once shown,
  the tenant and how to reach them, perhaps a price.
- **Reminders** by e-mail a few days before (the server sends e-mail already: docs/sign-in-and-pairing.md, "E-mail"),
  to the persons in an event's fields.
- **Linking what exists**: offering to link an imported event and a presentation with the same date and time. Step 1
  links them only by hand.
- **Comments on an event** (Kommentarer; Lars, 2026-12-13: a thread on each event rather than a chat, perhaps later).
  Not built; designed in a mockup, not kept in the repository:
  - Any member reads and writes, as any member edits events; always internal, never in a public feed, even on an event
    that is Publik. A thread belongs to its event and goes with it to the trash. Not part of the event's history (that
    shows changes, not talk). Comments are rows that sync, so they are written offline too.
  - **On the event's page**: a row in a card of its own right under Anteckning and its line "Syns bara här i appen",
    before Medverkande (Lars: higher up, by the note), as Historik's row: the bubble's icon, Kommentarer, the newest
    comment under it ("Bo: @Anna kan du …", cut to one line), "2 nya" in blue when some are unread, and ›. With none,
    "Skriv den första". Historik stays last.
  - **The note stays** (Lars agreed, 2026-12-13): Anteckning is what holds now, one text anyone corrects; comments are
    the talk that led there. The note is also printed in the körschema, sent in a member's calendar feed, filled in by
    templates, shown on a locked rental, and read by MCP.
  - **One floating view**: the row opens it (a panel at the right on a computer, about 400 px; a sheet nearly the
    screen's height on a phone), as does a bubble with the count of unread in the top bar. Its two modes, as a
    segmented control: the event's (named by its title; oldest first, a day's heading, a blue "Nytt" line where the
    unread begin, the box to write at the foot, in focus on a phone) and Alla (the current events that have comments,
    nearest first, each a card with its two newest and Öppna ›, which shows that event's thread; nothing is written in
    Alla, so an answer always lands in one event; Markera alla som lästa at the foot). Others' comments are grey
    bubbles at the left with initials, name and time; one's own blue at the right (Lars). One's own has ⋯: Ändra,
    Ta bort (an Admin removes any); a changed one says "ändrad". An empty thread says "Inga kommentarer än" and that
    the person named with @ gets an e-mail.
  - **@ names a member**: typing @ offers the organisation's members (`GET /api/people`, as a field's persons), each
    with the fields they are in on this event. The one named gets an e-mail when the comment reaches the server, with
    the text and a link to the event.
  - **Not decided**: which events Alla and the top bar's count take (proposed: those one is in or named in, a week
    back and ahead, and any with unread); whether those in an event's fields get every comment by e-mail or only when
    named; Web Push (works on iOS from 16.4 for an app added to the home screen, with VAPID and no Apple account; not
    with the desktop host's self-signed certificate; in a Worker without the `web-push` package).
  - **New in the data**: what each person has read, per event, synced between their devices, for "Nytt", "2 nya" and
    the top bar's count.
- **Changing several events at once** (Lars, 2026-12-13): picking events in the start page's Lista or Tabell and
  setting one thing for all of them, such as the room, the calendar, a person in a field or Publik; and moving them to
  the trash together. Not designed yet: how one picks (Välj, as the libraries have, or ⌘-click), and what a field
  that differs between the picked events shows.

## Calendar feeds

Built 2026-12-03 (Lars: the old app's calendar link, and one of only the events one takes part in). An iCal feed a
calendar app (Google, Apple, Outlook) subscribes to, at `/api/calendar/{secret}.ics`, fetched with no session: the
secret is its credential. The core writes it (`views/calendar-feed.ts`, `ics.ts`); the server finds which feed a
secret is (`apps/server/src/global/calendar-feeds.ts`, global schema 14).

- **A member's own link** (Kalenderlänkar, a row under Mina inställningar with a page of its own): a name and what it holds, Där jag medverkar
  (the events where a field holds them as a person, the start page's Mina; text that happens to be their name does not
  count) or Alla händelser (internal ones too). It shows what the member sees signed in (Lars, 2026-12-03): the
  description, then Medverkande (each field and who is in it, "–" when no one), the running order (each item's mark
  and title), the note, a rental's renter and contact while Uthyrning is on, and the event's address in the app. Its
  secret (`gpcal_`) is shown once, kept as its hash (AUTH-R13); at most 10 a person; its words in the language the app
  had when it was made. It holds the events of the organisation it was made in while its maker is a member there;
  deleted with them, with the organisation, and by a link that replaces the person's logins. Any member makes one,
  from a sign-in of the last ten minutes or a desktop host's own window, as an MCP key (Lars, 2026-12-03): the link
  outlives the session and reads notes and renters' contacts, so a stolen session leaves none behind.
- **The church's public link** (Publik kalender, under Organisationen, an Admin's): off until turned on; the events
  that are Publik with their title, time, place (rooms and text) and description, never a field, a note, a renter or a
  link into the app. Its address is short, to put on the church's website (Lars, 2026-12-03):
  `/cal/{name}-{secret}.ics`, the church's name made plain (lower case, no accents) and a secret of 16 letters and
  digits. The server finds it by the secret alone, so a church renamed keeps its address working. The secret is kept as
  it is and shown to an Admin as often as asked; Byt adress gives a new one and the old one answers 404.
- **What a feed holds**: the events out of the trash, not the templates, from 30 days back (AUTH-R15), oldest first.
  Times in UTC, from the wall clock the church wrote in its zone ("Time zone" below), with `X-WR-TIMEZONE` naming it;
  every calendar reads UTC alike and shows it in the reader's own zone. All day as dates, in no zone, the end the day
  after the last; a start with no end an hour, with an end date and no end time to the end of that day, as a room's
  clash counts it. An event's address in the app is under `APP_URL` (the Worker) or `GP_APP_URL` (Node) when set,
  else under the address the calendar fetched from. The calendar app is
  asked to fetch it again every hour; the server sends `no-store`, so a deleted link stops at once. On Cloudflare one
  address fetching the same feed more than 30 times in a minute gets 429 (docs/cloudflare.md, "Floods").
- **On a desktop host** the address is the host's LAN address when it has one (as an output's), so only a calendar
  on the church's network reaches it.

## Time zone

Built 2026-12-03 (Lars: the app is for anyone anywhere, and a church's zone is the level that fits). An event's times
are the wall clock the church wrote; the church's zone, an IANA name such as `Europe/Stockholm` or `America/Chicago`,
says where that clock hangs (`time-zone.ts`, the setting `timeZone` in `org_settings`, `setTimeZone`). An Admin
chooses it under Organisationen → Tidszon, from the zones the device knows; until then it is `Europe/Stockholm`, the
zone of every church before there was a choice. No guess from a browser: a Superadmin makes a church, often for
someone elsewhere. Not per event and not per person: the app shows the church's clock, and a calendar link gives the
instants, which a calendar shows in its reader's zone. What reads the zone so far: the calendar feeds. "Today" in the
calendar's views is the device's own day.

## Left out

Availability and blocked-out dates, swapping a task with someone, scheduling people automatically, SMS, a person's
task history and counts, permissions per field, phone numbers, a register of people without accounts, and inviting
volunteers without accounts to sign in. A volunteer who only cleans or makes coffee needs no account: their name as
text in a field, and the calendar link or an e-mail from someone who has one.

An event's history thinned out as Time Machine does (every version of the last day, then one a day) in place of the
20 newest: weighed and left until it is seen how the history is used (Lars, 2026-12-10). It would make a row's change
span several people's, so a version would then need to keep all who changed it.

## Open

- Whether an event's title comes from a short list of kinds (service, communion service, café) or is free text, as in
  the sheet. Step 1: free text, offering the titles written before; the templates give the common ones.
