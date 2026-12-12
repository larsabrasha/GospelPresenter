# Printing

Skriv ut… in a presentation's info sheet, and on an event's page, a round button at the right of its ‹ (Lars,
2026-12-12: from the event, likely the most common way; not on a template's), opens a dialog (`apps/web/src/pages/print/PrintDialog.tsx`; Lars, 2026-12-11, from a
mockup made with him): what to print, the paper, one switch, and the pages as they will print.
Skriv ut opens the system's print dialog, where Spara som PDF is (`ui/print.tsx`). The start page's ⋯ Skriv ut… is
apart: the list of events as a sheet (`EventsPrint.tsx`, docs/layout-2-0.md).

The aim is few choices (Lars: "distraktionsfritt"). The kind decides everything; a programblad has one switch, and the
dialog keeps the last kind, paper and switch on the device for next time (`print:choices` in localStorage).

An event prints its presentation's running order with its own details; an event without a presentation prints its
details and who does what, with no items (`eventPrintSource` in `printData.ts`).

## Körschema

For those who lead the service: the paper in a hand during it, so one A5 page if it can be.

- The title, and under it the day and when it starts ("sön 13 december · 11:00"), no end time and no place.
- The description on one line, cut where it does not fit; the event's note under it as a comment (a speech bubble,
  grey), as the running order shows an item's comment.
- Who does what in three columns, the task's name small over the person's. Tasks no one has are left out.
- Every item, not numbered (Lars, 2026-12-12), with its kind's icon thin and grey, without the app's tile of colour (Lars,
  2026-12-12: from a black-and-white printer the tiles were grey blots), its title, its comment and its overlay's
  chip, as the running order shows them (`live/OverlayChip.tsx`). No headings, lines or checkboxes.
- At the foot "Utskriven fre 11 december 17:51", the time Skriv ut was pressed; the page's number when there is more
  than one.

A körschema has no switch: its items' comments are always printed, as they say who does what (Lars, 2026-12-12: the
switch Kommentarer was only ever a way to save a page). One over one page says so in orange, and that A4 holds more
when the paper is A5.

## Programblad

For the congregation: no comments, notes, overlays or who does what. The title and the day centred, the description
in italics, then the items in order: a song or a Bible reading with its text as its slides have it, each part under
its label, a Bible reading's verse numbers raised and grey as the slide list has them, its translation beside its title (its
reference not said twice), and a song's credits; a
programme point by its title. A picture, a video, a sound or a slideshow is left
out, as it is only for the screen (Lars, 2026-12-12: a fixed rule, not another switch). The switch is Texter: without
it every item is its title only. The page's number at the foot when there are more.

## Paper

A5 (the default: an A4 folded, easy to hold; on A4 paper the printer's own dialog puts two pages on a sheet), A4 and
Letter. The pages are drawn at the paper's size with their own margin (36 px on A5, 64 px on A4 and Letter), and the
printout tells the browser the paper's size and no margin of its own (`@page`), which leaves a browser no room for its
own header and footer, the address and the date (Lars, 2026-12-12). The start page's sheet does the same, its margin a
row at the head and the foot of its table, repeated on every page with the title. The printout is drawn and printed in
the click (Safari on an iPhone prints nothing outside one) and stays, out of sight, until the next one, as Safari on an
iPhone says afterprint while its dialog is still open.

## Pages

The dialog draws every block (the header, Medverkande, each item, each song part) out of sight at the page's width
and measures it (`Sheets.tsx`), then shares the blocks out on pages (`paginate.ts`):

- A block is never cut over two pages; a song's title goes over with its first part.
- The last page never holds one item alone: one more comes over with it.
- A körschema that needs more than one page is laid out again with less room between its items and a smaller margin,
  and takes that layout when it saves a page.

The preview is those pages, scaled to the room the dialog has; Skriv ut prints the same pages. The paper is white
and the text in the app's light colours whatever the app's theme.

## Not built

- Ladda ner PDF, which the mockup had: the system dialog's Spara som PDF does it, on a Mac, Windows and an iPhone.
- An organisation's name and a CCLI line on the programblad, which the mockup had: the editor does not have them at
  hand yet.
- Word (.docx), to make one's own changes before printing: saved for later.
