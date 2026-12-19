# The demo

The web app with no server, at demo.gospelpresenter.com (Lars, 2026-12-19: the website's best advertisement). It runs
wholly in the visitor's browser: no sign-in, no account, no sync. Spec 01, "The demo", says what it does for the
visitor; this file says how it is built.

## Build

`pnpm --filter @gp/web build:demo` builds `apps/web` with `VITE_GP_DEMO=1` into `apps/web/dist-demo`.
`DEMO` (`demo/demo.ts`) is a define, `GP_DEMO`, so the real build drops every branch on it; a few of `demo.ts`'s
helpers stay in its bundle, unused. Before the build, `apps/web/scripts/demo-bibles.mjs` fetches the demo's Bibles from
eBible.org into `apps/web/demo/bibles/` (not in git, fetched once), and a plugin in `vite.config.ts` serves them as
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

The World English Bible, eBible.org's `eng-web_usfm.zip`, imported through the app's own Bible import the first time
the Bible picker is opened with no Bible (`demo/demoBibles.ts`). Its `copr.htm`: "The World English Bible is in the
Public Domain"; its name is eBible.org's trademark, used only for the unchanged text. The import names it World English
Bible Classic, WEBC, so the English demo's reading is WEBC's.

Svenska 1917 is not on eBible.org (it lists only Folkbibeln, Svenska Kärnbibeln and Standardbibeln for Swedish). Not
added: which source, if any, waits for Lars. The Swedish reading's verses are in `demoTexts.ts`, with no Bible behind
them.

## What needs the server

Each says so in one line, "Finns inte i demon: det kräver ett konto." (`demo/NotInDemo.tsx`), in place of the page or
the part. Whole pages: Konto, Kalenderlänkar, AI-nycklar, Inloggningar, Mina felrapporter, Användare, Enheter,
Organisationer, Felrapporter, Fasta utgångar, Videor (a video is only ever on the server) and a kiosk's pages. Parts:
the public calendar, the export and the import of an export under Organisation, calendar subscriptions, reading a
calendar from an address (a file works), the add dialog's Video tab, and in a presentation's info sheet Tillåt
fjärrstyrning and Anslut tillfällig utgång. A PowerPoint deck is refused as the cloud refuses one. The profile menu has
no Rapportera fel or Logga ut. The output window works: it is the same browser (LiveChannel).

A band above every page and dialog (`demo/DemoBand.tsx`) says it is a demo, that everything stays in this browser and
that sync, phone control and kiosks need an account. Börja om asks first, then starts a new generation; the next
start deletes the old files from OPFS. Skaffa ett konto opens app.gospelpresenter.com.

## Hosting

demo.gospelpresenter.com is a Worker of files only on Cloudflare, `gp-demo` (`apps/server/wrangler.demo.toml`; Lars,
2026-12-19: not under the website on GitHub Pages, where the site's one 404 page would have had to be the demo's, and
no headers could be set). Cloudflare's asset serving gives the files the headers of `apps/web/public/_headers`, CSP
included, as the real app's, and an address with no file gets `index.html`, so a deep link into the demo (a reload,
the output window) opens. `pnpm deploy:demo` builds and deploys it from a clean working tree, by hand as the other
deploys (docs/cloudflare.md); no workflow does, so the demo is as new as its last deploy. The website's Kom igång links
to it (Prova demon).

## Tests

`apps/desktop/e2e/demo.spec.ts` builds the demo and serves it as Cloudflare does, from a plain file server: the band
and today's service with no request off the site, a song live in an output window, the Bible fetched on first use,
each server page's line, the info sheet's two, Börja om, a database in memory, and a sign-in's address.

Not done: the demo's build carries `kiosk.sh` and `kiosk-preseed.cfg` from `public/`, unused; Spara offline in a
presentation's info sheet is shown though it means nothing there.
