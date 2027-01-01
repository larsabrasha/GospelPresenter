# The demo

The web app with no server, at demo.gospelpresenter.com (Lars, 2026-12-19: the website's best advertisement). It runs
wholly in the visitor's browser: no sign-in, no account, no sync. Spec 01, "The demo", says what it does for the
visitor; this file says how it is built.

## Build

`pnpm --filter @gp/web build:demo` builds `apps/web` with `VITE_GP_DEMO=1` into `apps/web/dist-demo`.
`DEMO` (`demo/demo.ts`) is a define, `GP_DEMO`, so the real build drops every branch on it; a few of `demo.ts`'s
helpers stay in its bundle, unused. Before the build, `apps/web/scripts/demo-bibles.mjs` makes the demo's Bibles (below) in
`apps/web/demo/bibles/` (not in git), and a plugin in `vite.config.ts` serves them as
`bibles/<file>`; it does not run in the real build. The router and the output window follow the build's base
(`import.meta.env.BASE_URL`), so the demo could also be built under a path; at `/`, as it is, nothing changes.

## Boot

`main.tsx` opens the app as a fixed local session (`demo/demo.ts`): user `demo-user`, named Demo, an Admin of the
organisation `demo-<generation>`, no token. The language is the one chosen on the device, else the browser's. An
address outside the app (sign-in, a public output, a kiosk) opens the start page.

The database is the usual one, on OPFS, the file `gp-demo-user-demo-<generation>.db`. In the worker a demo session
never syncs (no poke socket, no `requestSync`, a transport that only fails), fetches or uploads nothing, never drops a
file or a Bible text as cache (they are its only copies), and reports itself as synced with nothing waiting. `api()`
fails as offline without asking the network; LiveLink opens no socket. Where OPFS is missing (Safari's private
browsing) the database is in memory and gets the content again at every start.

## Content

The first start of a generation fills the database through the core's mutators, in the page's language
(`demo/demoContent.ts`, the texts in `demo/demoTexts.ts`): the website's pictures' content (`e2e/website.spec.ts`).
Five songs, Blått as the default theme, the Kollekt/Offering overlay, three services around today with two songs each,
and today's Familjegudstjänst at 11:00 with its people as text, three songs (the third with a comment, the overlay and
its chorus again at the end), John 1:1–5 and the sermon's three slides, drawn on a canvas. Content that fails halfway
takes the next start to a new generation, so nothing is added twice.

Every text is free of copyright: the songs' authors and translators died before 1955 (checked again 2026-12-19:
Ingemann 1862, Bååth-Holmberg 1920, Sandell 1903, Boberg 1940, Kolmodin 1709, Wallin 1839; Lyte, Newton, Spafford,
Heber, Byrne and Hull before 1936). Den blomstertid nu kommer has only its first verse, which the 1979 revision is
taken not to have changed (an assumption). The names in who does what are made up.

## Bibles

Two translations, seven books of each (Lars, 2026-12-19: the demo needs no whole Bible): 1 Mosebok, Psaltaren, Jesaja,
Matteus, Lukas, Johannes and Romarbrevet. `apps/web/scripts/demo-bibles.mjs` makes a zip of each in
`apps/web/demo/bibles/` before the build, from sources fetched once into `apps/web/demo/sources/` (neither in git),
DEFLATEd: 720 kB and 371 kB. They are imported through the app's own Bible import the first time the Bible picker is
opened with no Bible (`demo/demoBibles.ts`), the page's language's first; "Hämtar bibeln…" stays until both are in,
about half a second here. The picker opens on the reading's Bible (Svenska 1917 in Swedish, WEBC in English), and a
line under it names the seven books, and for Svenska 1917 its source (`demo/DemoBibleNote.tsx`).

- The World English Bible from eBible.org's `eng-web_usfm.zip`, the seven books' USFM files and its `copr.htm`
  unchanged. `copr.htm`: "The World English Bible is in the Public Domain"; its name is eBible.org's trademark, used
  only for the unchanged text. The import names it by that page's title, World English Bible Classic, WEBC.
- Svenska 1917 from Språkbanken's corpus bibel1917 (`bibel1917.xml.bz2`, 2015, DOI 10.23695/pjhm-e314), built on
  Projekt Runeberg's text; Språkbanken gives it as CC BY 4.0, so the line under the picker names Språkbanken and the
  licence. Not on eBible.org (only Folkbibeln, Svenska Kärnbibeln and Standardbibeln for Swedish). The corpus is one
  word or mark to a line, tagged for language research, so `apps/web/scripts/sv1917.mjs` puts the words back together:
  no space before punctuation, `»` (the same mark both opening and closing in 1917) and `'` opening or closing by
  what stands beside them, `--` a dash, cross-references and footnotes left out. A `metadata.xml` names it Svenska
  1917, SV1917, language swe. Unpacking it needs `bzip2`.

The corpus has faults, mended there: three chapters have no title element (Jesaja 4 and 53, Johannes 8; their title is
words in the text), so chapters are counted where the verses start again from 1; three verses have no number
(1 Mosebok 26:20, Lukas 20:22 and 20:23), split from the verse before at their first words; and Jesaja 3:26 ends in a
note, "4:1.". Against the World English Bible every other difference in verses per chapter is the translations': 1917
leaves out Matteus 17:21, 18:11, 21:44 and 23:14, Lukas 17:36 and 23:17, and Johannes 5:4, numbers psalm titles as
verses, and puts Romarbrevet's doxology at 16:25–27. Sample verses (Joh 1:1–5, 1 Mos 26:20, Ps 23:1, Luk 20:47) match
Wikisource's Bibeln 1917, also Runeberg's, even its "Del skola få" for "De skola få" in Lukas 20:47; no misprint is
mended. The Swedish reading's verses in `demoTexts.ts` are this text's John 1:1–5.

## What needs the server

Each says so in one line, "Ingår inte i demo: det kräver ett konto." (`demo/NotInDemo.tsx`), in place of the page or
the part. Whole pages: Konto, Kalenderlänkar, AI-nycklar, Inloggningar, Mina felrapporter, Användare, Enheter,
Organisationer, Felrapporter, Fasta utgångar, Videor (a video is only ever on the server) and a kiosk's pages. Parts:
the public calendar, the export and the import of an export under Organisation, calendar subscriptions, reading a
calendar from an address (a file works), the add dialog's Video tab, and in a presentation's info sheet Tillåt
fjärrstyrning and Anslut tillfällig utgång. A PowerPoint deck is refused as the cloud refuses one. The profile menu has
no Rapportera fel or Logga ut. The output window works: it is the same browser (LiveChannel).

The songs' languages (issue 68) are chosen and the songs translated in the demo as in the app, as both are in the
database; it starts with none. Följ med, where a visitor reads them, is an output of the server's and not in the demo.

A band above every page and dialog (`demo/DemoBand.tsx`) says it is a demo and that everything stays in this browser,
short enough for one line on most screens; what needs an account says so where it is. Börja om asks first, then
starts a new generation; the next start deletes the old files from OPFS. Till webbplatsen opens gospelpresenter.com
in the same tab (the website opened the demo in a new one). It offers no account (Lars, 2026-12-19): an account comes
by invitation, and app.gospelpresenter.com only signs in.

## Hosting

demo.gospelpresenter.com is a Worker of files only on Cloudflare, `gp-demo` (`apps/server/wrangler.demo.toml`; Lars,
2026-12-19: not under the website on GitHub Pages, where the site's one 404 page would have had to be the demo's, and
no headers could be set). Cloudflare's asset serving gives the files the headers of `apps/web/public/_headers`, CSP
included, as the real app's, and an address with no file gets `index.html`, so a deep link into the demo (a reload,
the output window) opens. `pnpm deploy:demo` builds and deploys it from a clean working tree, by hand as the other
deploys (docs/cloudflare.md); no workflow does, so the demo is as new as its last deploy. The website's Kom igång links
to it (Prova demo).

## Tests

`apps/desktop/e2e/demo.spec.ts` builds the demo and serves it as Cloudflare does, from a plain file server: the band
and today's service with no request off the site, a song live in an output window, the Bibles fetched on first use
(Svenska 1917 first, with its line), the corpus's words and marks as running text, a language to translate the songs to, each server page's line, the info
sheet's two, Börja om, a database in memory, and a sign-in's address. Its build is the real one but for the Bibles'
sources, which `e2e/demo-sources.ts` makes up in the real ones' formats, in a directory of the test's own
(`GP_DEMO_DIR`), where the build also puts the demo: nothing is fetched, as Språkbanken's server refuses connections
from some of GitHub's machines (4 of 20 on 2026-12-31). So no test reads the real sources; the demo's own build does.

Not done: the demo's build carries `kiosk.sh` and `kiosk-preseed.cfg` from `public/`, unused; Spara offline in a
presentation's info sheet is shown though it means nothing there.
