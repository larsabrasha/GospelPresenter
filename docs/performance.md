# Performance

How fast the most used flows are, measured, and what made them so. The measurements are
`apps/desktop/e2e/performance.spec.ts`, on the host's own window, with 3 000 songs (five parts of four lines
each, as long as a hymn), 50 presentations (the newest with 30 songs) and a whole Bible (31 000 verses). Each
flow is a median of three or six runs, in ms, timed in the page from the click or key until what it waits for
is in the DOM and laid out; paint is not counted (the test windows are hidden). "4×" is the same with the CPU
slowed four times (Chrome's throttling), about a tablet. The tests fail at about 2-3 times these numbers, so a
slowdown shows and a busy machine does not.

GitHub does not run these tests, nor `start-performance.spec.ts` and `library-performance.spec.ts` below (the
limits follow Lars's Mac, and GitHub's machines missed them now and then, 2026-12-31): run them locally when a change can
change speed (`AGENTS.md`, "Which e2e specs").

## The numbers (2026-10-30, on Lars's Mac)

| Flow                                                                | Before | After | Before, 4× | After, 4× |
| ------------------------------------------------------------------- | -----: | ----: | ---------: | --------: |
| The start page from another page                                    |     12 |    16 |         26 |        16 |
| The window's start (a reload, until the start page lists)           |    157 |   668 |        255 |       743 |
| Sånger reloaded, until it shows 3 000 songs                         |    477 |   710 |      1 051 |     1 063 |
| Open a presentation of 30 songs                                     |     86 |     7 |        152 |        30 |
| ⌘↓ to the next item in the editor                                   |      2 |     2 |          6 |         8 |
| → to the next slide live                                            |      2 |     2 |          8 |         9 |
| → live, until the output window shows the next slide (receivers 4×) |        |     2 |            |         7 |
| → live, until a paired screen on the LAN shows it (receivers 4×)    |        |    15 |            |        14 |
| Open Lägg till, until songs are listed                              |    200 |    19 |        669 |        71 |
| Add a song with Ctrl+Enter, until the running order has it          |    706 |    80 |      2 459 |       146 |
| Ctrl+2 to the Bible tab                                             |     19 |     5 |         74 |        15 |
| Ctrl+1 back to the song tab                                         |     54 |    12 |        227 |        31 |
| "Joh 3:16-17" in the Bible search                                   |      3 |     3 |          9 |        10 |
| A book (Psaltaren), until its 150 chapters show                     |     11 |     5 |         48 |        42 |
| A chapter, until its verses show                                    |      6 |     3 |         26 |        10 |
| A song added by another device, until it shows                      |    614 |    13 |        676 |        32 |

Song search in Lägg till, one key at a time from all 3 000 songs down to "herre" and back to empty
(`h, he, her, herr, herre, herr, her, he, h, empty`):

|                                           | Keystrokes                                       |
| ----------------------------------------- | ------------------------------------------------ |
| Before, the whole list                    | 106, 35, 25, 18, 19, 19, 22, 47, 70, 72          |
| After, until the first rows are right     | 45, 121, 35, 12, 10, 9, 10, 9, 11, 16            |
| After, until every hit is in the list     | 158, 165, 63, 37, 34, 32, 32, 51, 115, 96        |
| Before, 4×, the whole list                | 392, 142, 98, 82, 80, 75, 78, 185, 288, 260      |
| After, 4×, until the first rows are right | 102, 108, 40, 31, 38, 29, 47, 44, 38, 71         |
| After, 4×, until every hit is in the list | 729, 357, 189, 177, 185, 171, 190, 264, 568, 527 |

A step of scrolling through the list: 4-5 ms (12-13 ms at 4×), before and after.

The numbers move by 20 % or more from run to run; the second keystroke, "he", jumps between about 30 and 120 ms.

## What changed, and why

- **The window's start is slower, by design.** The host's own window keeps its database in memory
  ([The host's own window](media-and-files.md#the-hosts-own-window)), so it pulls everything when it opens:
  2.1 s at first, 0.67 s now. What took the time: a pull page was 500 changes, so 37 round trips, and the server
  read each row with its own query (now 5 000 a page, each page's rows read with one query per table and 100
  ids; a page also ends once its rows pass 4 MB of JSON, `PULL_BYTES`, measured in SQL first, so large slideshows
  are not read whole into memory); the client prepared one statement per row (now one per run of rows of a table). The host window no longer
  downloads every Bible text into memory either: it fetches one from the server when Bibeltexter needs it. Not
  done: a snapshot of the database to start from.
- **Song search runs in the database's worker** (`SongSearch`, `packages/sync/src/client/song-search.ts`), so
  the page never loads the lyrics. The worker prepares every song's text (lower case, without accents) once and
  keeps it in memory; a change to the songs or their parts drops it, and the next search prepares the library
  again (about 0.1 s for 3 000 songs). The song tab asks for it when it opens, ahead of the first key. Preparing
  works out each character once and keeps it: 4.6 times faster than before. A table of the prepared texts, kept
  up to date by triggers, was tried first and dropped: more parts to keep right, and no faster in use.
- **The song list in Lägg till** draws only the rows in view and ten more on either side (`useWindowed`,
  ui/windowed.ts, 2026-11-25), the rest kept as room above and below, and each row says how many there are
  (`aria-setsize`). It replaced drawing a new list in steps of 300 (`useStepped`), which on an iPhone held the
  list's scroll for seconds while 900 songs were drawn. With 3 000 songs a keystroke shows its hits in 2-23 ms
  (9-30 ms at 4×), the whole list with them; a scroll step 4-5 ms. Each row is drawn again only when it changes.
- **A running order's slides** are read with four queries for all its songs (`readItemSlides` in packages/core), not four for
  each song in turn: after every change, a presentation of 30 songs waited on 120 answers.
- **The song library reloads only when the songs change** (`useSongSearch`; `SyncClient.onChange` gives the
  tables a transaction wrote). Every other page reloads on every change, as before: cheap now that the worker
  answers at once.
- **Sorting by name** uses one `Intl.Collator` rather than `localeCompare` per comparison: 3 ms rather than 86
  for 3 000 songs.
- **A slide step reaches the projector at once.** It never goes through sync: the output window on the same
  computer hears it over a BroadcastChannel, paired screens, remote controls and /watch over the live hub's
  socket, which sends it on as it comes; only viewer counts are held back (LIVE-R36). Measured from the key on
  the live page until the receiver shows the slide, by one clock (no "before": it was not measured then).
- **A change from another device shows in tens of ms**, not half a second: the server announces the first
  change of a quiet spell at once, and what follows within 500 ms once at the end of the window (SYNC-R38 as
  changed on 2026-10-30; `PokeCoalescer`, `apps/server/test/poke.test.ts`). A change less than 500 ms after the
  last still waits for the end of its window. The measurement waits out a window before each change.
- **Indexes** on a presentation's items, a song's parts and arrangements, and the items showing a song
  (`orgIndexes` in `packages/core/src/schema.ts`).

## The start page (2026-12-09)

`apps/desktop/e2e/start-performance.spec.ts`, with 3 600 events (two a day over seven years, 1 000 of them coming,
each with seven fields, four filled, a room and one of two calendars; a third with a presentation). Medians in ms
as above; "Med presentation" is the filter, on and off; a search's first key reads every event, past too.

| Flow                                                      | Before | After | Before, 4× | After, 4× |
| --------------------------------------------------------- | -----: | ----: | ---------: | --------: |
| Lista, from an event's page                               |    235 |    96 |      1 264 |        75 |
| Lista, a search's first key                               |    884 |   108 |      5 355 |       177 |
| Lista, a search narrowed to one event / widened again     | 34/671 |   3/5 |  176/4 218 |     17/28 |
| Lista, the search emptied                                 |    608 |    36 |      3 861 |        75 |
| Lista, Med presentation on / off                          | 49/165 |   5/4 |  311/1 086 |     31/29 |
| Lista, an event changed on another device, until it shows |    265 |    43 |      1 417 |        56 |
| Tabell, from an event's page                              |    521 |    89 |      2 188 |       137 |
| Tabell, a search's first key                              |  2 044 |   132 |      8 862 |       249 |
| Tabell, the search emptied                                |  1 858 |    50 |      8 030 |       124 |
| Tabell, Med presentation on / off                         | 97/392 | 11/10 |  445/1 799 |     56/55 |
| Tabell, an event changed on another device                |    460 |   100 |      2 121 |       127 |
| Vecka, from an event's page                               |     70 |    73 |         45 |        31 |
| Lista to Tabell / Tabell to Lista                         | 517/258 | 45/66 | 2 298/1 274 |     94/56 |
| The window's start (a reload, until Lista shows)          |  1 958 | 1 515 |      2 973 |     1 616 |

Vecka's week holds about 14 events, and its search and filters took 2-15 ms before and after.

Visa tidigare (2027-01-01, issue 156), with 2 600 events behind today, normal / 4×; the flows above took as long with it
as without, and a search emptied 2 / 14 and 4 / 17, as what has been is put away before the rows are read again:

| Flow                                          | Lista    | Tabell    |
| --------------------------------------------- | -------: | --------: |
| Visa tidigare, until the four weeks are drawn | 99 / 128 | 121 / 208 |
| Visa tidigare again, four more                |  12 / 48 |  28 / 117 |
| Dölj tidigare                                 |   4 / 16 |    9 / 40 |

The first press reads all that has been, as a search's first key reads every event, and only then: a start page opened
reads how many there are. The rows from today on keep their numbers in the list (`useRovingList`) and are not drawn again.

- **Lista and Tabell draw from their top as far as they are seen** (`useGrowing`, ui/growing.ts): the rows down to a
  screen below the view, more as the page scrolls to them, and room kept under them, as tall as the rest would be by
  the rows drawn, so the scrollbar is about the whole list's. Their rows are of different heights, so
  `useWindowed`'s fixed height does not fit; a row once drawn stays. Tabell's 1 000 rows were 40 000 elements, each
  cell a field to write in.
- **A row is drawn again only when it changes.** Lista's and Tabell's rows are memoised, and a view read again keeps
  what is the same as it was (`keepSame` in db/react.tsx, for every page): a change synced to one event drew all the
  rows again before, and a filter turned off drew those it kept too.
- **The dates are formatted by kept formatters** (`format` in pages/dashboard.ts): `toLocaleDateString` makes one at
  every call, about 40 µs, three times a row.
- **The start page reads less**: Tabell not Lista's rows as well, Datum's month only while its dropdown is open, and
  the presentations without a date and the templates only when a presentation changes, not at every change.
- The window's start is mostly the host's whole pull (above); its 22 000 changes also synced faster, as each page
  of them no longer drew the list again.

## The libraries (2026-12-09)

`apps/desktop/e2e/library-performance.spec.ts`, with Sånger's 3 000 songs, each with an author and a verse; Bilder,
Videor, Ljud, Biblar, Bildspel and Överlägg are drawn by the same page (ui/Library.tsx). Medians in ms as above; each
flow starts from Sånger opened afresh.

| Flow                                                       | Before | After | Before, 4× | After, 4× |
| ---------------------------------------------------------- | -----: | ----: | ---------: | --------: |
| Opened from Teman                                          |    192 |    20 |        767 |        44 |
| A search (one song left)                                   |    264 |    25 |      1 031 |        26 |
| The search emptied                                         |    186 |     5 |        744 |        18 |
| Välj on / off                                              | 127/208 |  3/4 |    502/887 |     11/13 |
| A song changed on another device, until it shows           |    116 |    39 |        324 |        41 |
| Scrolled to the end, every row drawn                       |      – |   240 |          – |       877 |
| A song changed on another device, every row drawn          |    116 |   112 |        324 |       339 |

- **A library draws from its top as far as it is seen**, as the start page's Lista (`useGrowing`): 3 000 songs were
  3 000 rows, each with its ⋯ menu, drawn again at every tick in Välj. With Sånger's letters, the sections are cut
  where the rows drawn end; a letter jumped to in the index along the edge (a touch screen's) draws the rows down to it
  first.
- **The items are found, sorted and put in sections only when the items, the search or the order change**, not at
  every draw.
- The rows are not memoised: the pages hand a library new functions at every draw, which a row would have to be
  told to ignore, a search's highlight among them. Once a library is scrolled to its end, every row drawn, a change
  costs what it did before.

## A long Sunday (2026-12-14)

`apps/desktop/e2e/soak.spec.ts` (docs/robustness-testing.md, "A long Sunday (soak)"): three hours on Lars's Mac, a
step every 3 s, 3 593 steps; the output window and a saved screen showing, a second computer in control. Other
sessions ran e2e suites on the same Mac at the same time. Heaps in MB after a garbage collection; "nodes" the DOM
nodes; "host" the host's main process, where its server runs; "all" every process of the host app (working set).

| Minute | Steps | Live heap | Output heap | Screen heap | Remote heap | Host heap | Host RSS | All, MB | TCP open | Files |
| -----: | ----: | --------: | ----------: | ----------: | ----------: | --------: | -------: | ------: | -------: | ----: |
|      0 |     0 |      10.1 |         4.8 |         4.6 |         6.4 |      13.2 |      256 |   1 022 |       15 |   172 |
|     10 |   200 |      10.3 |         5.6 |         5.1 |         7.4 |      13.8 |      250 |   1 033 |        7 |   164 |
|     30 |   600 |      10.9 |         5.8 |         5.3 |         8.0 |      14.1 |      251 |   1 043 |        8 |   165 |
|     60 | 1 198 |      11.0 |         5.8 |         5.3 |         8.1 |      14.2 |      251 |   1 048 |        7 |   165 |
|     90 | 1 797 |      11.1 |         5.9 |         5.4 |         8.1 |      14.4 |      247 |   1 042 |        8 |   164 |
|    120 | 2 396 |      11.2 |         5.9 |         5.4 |         8.2 |      14.5 |      247 |   1 034 |        7 |   164 |
|    150 | 2 995 |      11.2 |         5.9 |         5.5 |         8.2 |      14.6 |      248 |   1 045 |        7 |   164 |
|    180 | 3 593 |      11.2 |         5.9 |         5.5 |         8.2 |      14.7 |      247 |   1 042 |        7 |   164 |

- **Flat**: the DOM nodes of every window (live 449-613, output 213-219, screen 60-211, remote 258-275: which slide
  shows, never a trend), their listeners (556-586, 204-206, 180-207, 247-250) and documents (5, 1, 1, 1); the host's
  RSS and the whole app's memory; its TCP connections (7, 8 while a video plays) and open files (163-165). The 15
  connections at the start are the setup's, closed by minute 10.
- **Rose, then levelled**: the live window's heap (11.2 MB from minute 120 on), the output window's (5.9 from 80),
  the remote's (8.1-8.2 from 60). The first ten minutes are the pages warming up.
- **Kept rising, slowly**: the host's heap, 13.8 to 14.7 MB from minute 10 to 180, about 0.05 MB each ten minutes,
  never flat; about 0.3 kB a step. A twelve-hour day would add some 3.5 MB. The saved screen's heap rose too, 5.1 to
  5.5, in steps of 0.1 about every 50 minutes. Not looked into: what they keep (a heap snapshot at minute 10 and 180
  would tell).
- The first try stopped at minute 59: the host's window was closed under the test, no crash report, its numbers to
  then the same as above. The cause is not known; the spec now writes why a window or app goes, to `<file>.events`,
  and the run above wrote nothing there before its end.

## Left as it is

- **A search's first key on the start page** reads every event with its fields from the database (about 100 ms
  for 3 600 events, 2.5 MB); the keys after it filter what was read.
- **A first pull of a big library on a new device** spends most of its time applying the rows (about 0.5 s for
  18 000 rows), mostly in the triggers that every write runs.
