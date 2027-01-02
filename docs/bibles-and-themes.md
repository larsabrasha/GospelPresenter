# Bibles and themes

## Bibles

A translation is two things: a row in `bibles` (name, abbreviation, language, verse count and the
hash of its text), which syncs like any other row, and its text, which does not. The text is one
immutable document, `{"v":1,"books":[{"code":"GEN","verses":[[1,1,"…"],…]},…]}`, named by the
SHA-256 of exactly that JSON. It is kept one row per book in `bible_texts`, plus a row in
`bible_blobs` that says the text is complete, on the server (in the organisation's database or
Durable Object) and on each device that keeps it (below). Import reads the zip on the device (USX from a DBL zip, or
USFM; the Rust core's `bibleImportView`, `crates/gp-core/src/bible_import.rs`, in the database's worker), stores the text there and runs the `importBible`
mutation, online or not. Before that mutation is pushed, the device uploads the text once
(`PUT /api/bibles/{hash}`, Admin; `BibleTextUploads` in `packages/sync/src/client/bibles.ts`, as the
sync client's `beforePush`), and the server refuses the import unless it has the text. So a
translation imported while the server cannot be reached is there at once on that device, and reaches
the server when it can be: an upload that cannot reach the server or fails on its side holds back
that import and the mutations after it (the ones before go); the server refusing an upload (4xx)
lets the import through to be refused with a reason. A queued import's text is never dropped. If the
server still lacks the text when the import arrives (`bible-text-missing`), the device queues the
import once more while it still has the text, which uploads it again; refused a second time, it
stays refused. Every other device sees the row arrive in a pull. Which texts a device keeps is its
own choice, as in the current app (BIBLE-R15). Since 2026-11-04 (Lars, as iOS's Settings) a translation's row in
Biblar says "Tillgänglig offline" in grey when kept, and opens its page (`pages/BibleDetail.tsx`): its name, saved as it
is typed; its abbreviation and verses; "Tillgänglig offline" as a switch (none on a desktop host, which keeps them
all); and Ta bort bibel in red, asked first. The choice is a local, unsynced table, `kept_bibles` (by translation id, so a re-import stays
kept). A kept text is downloaded once (`GET /api/bibles/{hash}`, any member, only from
its own organisation), its hash checked, and kept; searching and adding verses then needs no network.
"Gör tillgänglig offline" downloads at once, and without a connection says so and keeps nothing. A
translation imported on a device is kept there. One not kept is fetched when Bibeltexter needs it, held
in that window only and never stored; offline it cannot be had, and Bibeltexter says so. A text no kept
translation names is dropped on the next sync, unless a queued import still has to upload it. A desktop
host keeps every text whatever was chosen and shows no button (it serves the LAN, as the current app's
server, which had none); its server holds them, and its own window fetches one when it needs it
([The host's own window](media-and-files.md#the-hosts-own-window)); neither does a device that keeps nothing between reloads, which says why.
`syncBibleTexts`, `keepBible` and `dropBible` are in `packages/sync/src/client/bibles.ts`, tested in
`apps/server/test/bibles.test.ts`; the button's states in `apps/desktop/e2e/milestone4.spec.ts`. An added reading is split into slides when it is added and kept on the
item (`content`), so re-importing or deleting the translation leaves it as it was.

Why not rows in the change log: 31 000 verses would be 31 000 changes for every device's first pull,
in every organisation, and an import or a re-import would replay through every client's rebase. A
whole translation is about 5 MB and never changes in place (a re-import is a new text), so it is
fetched like a file. Measured in `apps/server/test/bibles.test.ts` with a generated full-size
translation (66 books, 31 102 verses, 5.09 MB of JSON), on a laptop: upload 125–135 ms; a new
device's first sync is a 3–5 ms pull (one row) plus 80–270 ms to download, verify and store the text
(Node 80 ms, workerd 265 ms); reading every book back 20–25 ms; the device database grows by 5.25 MB.
The server's database grows by about the same. Books are stored separately so no row comes near
a Durable Object's 2 MB limit; a book is refused above 1.8 MB.

To use a real translation: as an admin, open Biblar and choose a zip (or drop it on the page). A
Digital Bible Library or bible.com export (`metadata.xml` with `USX_1/` or `USX_2/`), or an eBible.org
USFM zip (`…_usfm.zip`), works. Many translations are under copyright: import only one the church
may use. The repository has none; the tests use a few public-domain verses of the World English
Bible (`packages/core/test/node/bible-fixtures.ts`) and generated text.

To check a real translation, point `GP_REAL_BIBLE_ZIP` at its zip (anywhere outside the repository;
never commit one):

```sh
GP_REAL_BIBLE_ZIP=/path/to/bible.zip pnpm --filter @gp/rust-core test real-bible
```

`packages/core/test/node/real-bible.test.ts` imports it as the app does, reads references and slides through the core,
and checks its shape only: the 66
books of the Protestant canon, 29 000 to 60 000 verses, no empty verse, no markup or control
characters left, no space before punctuation, within the server's limits, five known references
(`1 Mos 1:1-5`, `Ps 23`, `Joh 3:16`, `Rom 8:28-30`, `Upp 22:21`) found and split into slides, and every
chapter split into slides with no word lost. It asserts no verse text. Without the variable it is
skipped. Bibel 2000 (`b2000-sv-1.rvbible.zip`, a DBL zip) gave 66 books, 31 127 verses, 3.82 MB of
JSON, 1 189 chapters and 15 034 slides, imported in about 180 ms on a laptop.

### A guest's own Bible

A guest who follows on a phone gets a Bible slide's verses out of the Bible an Admin has chosen for their language (LIVE-R84, BIBLE-R17; when
and how it is sent: [Live](live.md)). `packages/core/src/bible-match.ts` does it in two steps, and each says nothing rather than guess:

1. Which verses an item has. It keeps only its text, its verses' numbers and a title, so the title is read as a reference and the Bible the item
   is from must have exactly those numbers and words there. With another title, the text must be in one place, and one only, in
   that Bible. A passage over two books (a title of both) is not found. An item of 1.x names no Bible: each is asked where the title
   says, which reads one book of it, and only if none has it there is each searched from end to end.
2. The same verses in the guest's Bible (`versification/`), below. They are shown whole, one after the other as they stand there; if one is missing, empty
   or unsure, the slide is the original.

The choice is the row `watchBibles` in `org_settings`, `{ lang: bibleId }`, made in Organisationens inställningar (`settings/WatchBibles.tsx`, the
mutator `setWatchBible`). A Bible's language is as its file says it (`swe`, `en-GB`), read as the app's code (`bibleLanguage`), or as an Admin has
set it on the Bible's page (`setBibleLanguage`), and only a Bible in the row's language can be chosen. Removing a Bible or changing its language takes
it out of the row in the same change. A device of an older version can still leave a Bible there that is gone: the page then shows Ingen, and the
server finds nothing. A file without an abbreviation is stored as `UNKNOWN` (`NO_ABBREVIATION`), its id made of its text (`importedBibleId`); the place
guests see leaves the word out (`placeOf`).

### Verses that are numbered differently

Psalm 51:3 in a Swedish Bible is 51:1 in an English one and 50:3 in a Russian. The same number is another verse in 28 to 62 % of
the Psalms, by language. `versification/tables.ts` has how six traditions number the Bible: SIL's versification files, which Paratext reads too
([libpalaso](https://github.com/sillsdev/libpalaso/tree/f1f70e93a79d55b1769a4e20fb36047f2fa08d99/SIL.Scripture/Resources)), under the MIT
license (`versification/LICENSE`, beside them as the fonts' is). They are written shorter but say the same, a mistake in Isaiah 3
of one of them too (no answer there). They are 28 kB, 7.5 gzipped; with the code 51 kB of the Worker's 2,293. Only the server loads
them, through `@gp/core/bible-match` (`packages/architecture/test/boundaries.test.ts` holds it to that), and only when a Bible is chosen.

A Bible does not say which tradition it follows. It is told by the last verse of each chapter of the book, or, where the whole book fits none,
of the chapter and those beside it; empty verses at a chapter's end are left out of it first, and counted if nothing fits. All that fit must lead
to the same verse. Not answered besides: a number the next one does not follow (a file's "5-6" in one is kept as 5); a chapter out of order.

What SIL's tables lack is in `versification/corrections.ts`, apart from them:

- A link: 2 Corinthians 13:12–14 in English Bibles (the greeting is two verses there; without it the blessing became "All the saints greet you"). Between two
  Bibles that both have it in two, each verse keeps its number; so do Acts 19:40 and 41.
- Verses that Bibles which number alike divide or order each in its own way, with nothing to tell which: the original in every Bible. Numbers 20:29,
  Matthew 23:13–14, Philippians 1:16–17; and Matthew 5:4–5 in a Bible whose chapters may be the Vulgate's, which has the meek before those who mourn.
- The same, where the Bible's own lengths tell: John 10:11–12 (Luther 1912 has the good shepherd in 12), John 11:34–37 (the Swedish of 1917 has "Jesus
  wept" in 34), Judges 20:22–23 and Esther 1:7. Shown when both Bibles have them as most do. In 65 Bibles the two kinds were far apart everywhere (the
  numbers are in the file), and between them it is the original.
- **Bibles that go their own way**, in more places than can be listed: the original in every verse, for who reads one and for a slide from one. Schlachter
  1951 (Genesis 27:6, Numbers 31:33–35, Joshua 15:32–38 …), the Douay-Rheims and the Vulgate it is made from (Hosea 6:2, Acts 9:6 …), the néo-Crampon,
  Wycliffe's, and English Bibles made from the Septuagint, as Brenton's (Exodus 37:1, Numbers 26:34–37, Malachi 4:4 …). Nothing in their numbers or lengths
  shows it, but their words do: each is known by a verse that stands where others have another one (Matthew 5:4 about the meek, in nine languages; Hosea
  6:2, Exodus 21:16 and 37:1, Genesis 27:6, 1 John 5:7). So the file's name, the abbreviation and a new import do not matter, and another Bible with the
  same fault is stopped too. Of 104 Bibles it stops eleven: Schlachter, the Douay-Rheims, the Vulgate, the néo-Crampon, three Wycliffe's, three
  Septuagints, and the Dutch Petrus Canisius of 1939, where only Matthew 5:4–5 is known to be wrong: all of it is the original all the same, to be safe.
  Where the guests' Bibles are chosen, such a one cannot be, and its row says why: the page asks the server (`GET /api/bibles/own-way`, `ownWayTexts` in
  `live-bible.ts`), as the tables are only there. Not reached, or without the text yet, nothing is said, and a guest who reads in it gets the original.
  **It does not see** a Bible with faults of other kinds, one with the meek first in a language whose word for them is not in the file (unless its chapters
  are the Vulgate's: then those two verses are the original), an edition with other words in those very verses, or a file without the books they are in.

Some files have numbers of their own inside a chapter that ends as it should, so the verses' lengths are a guard: a long verse is long in every language.
Where the verses one or two steps beside fit better for six in a row or for the whole chapter, or one verse is over twice as long or short as it
should be, there is no answer (`same-verses.ts`). Tried with a Swedish Bible to eleven whole ones from eBible.org (not in the repository):

| | NT | Psalms | The rest of the OT |
| --- | --- | --- | --- |
| Verses that are shown; the rest are the original | 89–96 % | 72–90 % | 87–98 % |
| Stopped by the guard, of all | 1–3 % | 7–19 % | 1–7 % |

With a fault made in every chapter (two verses joined, another split, all between them one off; four Bibles), 5 % of the moved verses were still shown, and
under 1 % where nearly the whole chapter had moved; with the whole chapter's lengths alone to go by, it was over half of the first. Stretches of one or two
verses are the weak place: a third of those pass. So a guest can get the verse beside the right one where a file is wrong in that very way. Files that are
wrong exist: a Spanish one of the eleven has chapters with numbers of its own.

Tried besides against a key of its own, STEPBible's TVTMS, and a word list by language, from the Swedish of 1917 to eight Bibles (World English, Luther 1912,
Segond 1910, Reina-Valera 1909, Synodal, Kulish, Van Dyck, Uwspółcześniona Gdańska): thirteen wrong verses in 234,244 shown, all at the places above,
and none found in the 234,272 shown since. Half a verse can still be missing where Bibles divide a verse differently (Psalm 13:6, 1 John 5:7–8, Numbers
20:28), and in two places the right verse comes with a part of its neighbour: Song of Songs 7:1 (and 6:12) from a Swedish Bible, where "Return, return, O
Shulammite" comes before "How beautiful are your feet", and Isaiah 63:19 in the Synodal, with the beginning of 64:1. In other Bibles a few wrong ones are known and still shown: Ruth 2:4 and Exodus 38:16 in an Arabic one (`arbnav`), 1 Samuel 19:22, 1 Chronicles
22:15 and 1 Peter 4:5 in a Spanish one (`spavbl`). Not tried: Bibel 2000 and other Bibles that are not free. No one who reads the languages has looked at
them all.

## Themes

Two built-in themes, Mörkt (`classic`) and Ljust (`light`), and the organisation's own: see [themes.md](themes.md).
Inter, Montserrat and Lato (OFL, `apps/web/src/assets/fonts/OFL.txt`) ship with the app, so nothing is fetched from
the internet; Tahoma, the built-in themes' face, is the system's where it has it, else Geneva or Verdana. The three
files are Latin subsets (215–232 characters each): `apps/web/test/fonts.test.ts` reads them and checks that each has
every character of a Swedish Bible (ASCII and `«»ÄÅÖäåéö—’…`) and of common Nordic and European song texts
(`ÆØæøÜüÉé–“”‘’•`), and that `OFL.txt` carries each file's own copyright notice. They lack Latin Extended-A (Polish,
Czech, Hungarian, Finnish `š ž` and the like) and `† ‡`: for those, the browser takes the glyph from the system's
sans-serif, so such a word shows in a mixed typeface.
