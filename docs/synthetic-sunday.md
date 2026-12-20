# A synthetic Sunday

The first step built: all five people on the demo (Lars, 2026-12-20); the desktop host's hand-over planned. Agents play the people of a church on the built app. Each is given a goal in
its own words, never the steps or the buttons' names, and says before every step what it looks for and where it
expects to find it. The run notes where they hesitate, go back, guess wrong or give up.

What there is already checks that the app works: `journeys.spec.ts` runs whole Sundays from a script, the soak
presents for hours, the random walk clicks at random (docs/robustness-testing.md), and the old-app-match agent compares
with the Blazor app. This checks whether a newcomer understands it. It does not replace real users; it is a cheap
first sieve before them, for what stops a person in the first minutes.

## Two goals, two places

Where it runs follows from what it asks (Lars, 2026-12-20).

**Does a visitor understand the app?** The demo (docs/demo.md), as the website's Prova demo opens it: no server, no
account, the same content at every start, today's Familjegudstjänst planned. `pnpm --filter @gp/web build:demo`, then
a plain file server over `dist-demo`, as `demo.spec.ts` serves it; each person a browser context of its own, so its
OPFS database is its own. Here "Ingår inte i demo" is friction a visitor meets, and counts. Each person works alone:
the demo does not sync. The first round, as it is the cheapest and what new people meet now.

**Does a church get through a Sunday together?** The built desktop host with its server, as the e2e tests start it
(`launch`, `setUpHost` and `testPort()` in `apps/desktop/e2e/apps.ts` and `apps/desktop/e2e/flows.ts`): Lilla Kyrkan,
its songs and a Bible put in by the script, each person a user signed in or paired in a browser of their own before
the agent takes over. The people run in turn, each on what the one before left: the pastor plans, the volunteer finds
that plan and presents it, the music leader changes it from a phone while it is live, and the newcomer reads it
afterwards. A stumble at a hand-over ("where is what Anna made?", "did my change arrive?") is what the demo cannot
show. What the script sets up is not the agents' to find: the church, its people, the sign-in and the pairing.

## The people

| Who | Knows | Goals, in their words | Device |
| --- | --- | --- | --- |
| The pastor who plans | Word and e-mail; opens the app once a week | Plan next Sunday: three songs found by a line remembered, John 3:16, a slide with the sermon's title; print a sheet for those who lead | Computer, Swedish |
| The volunteer at the desk | 17, fast, reads nothing longer than a line | Run today's service: start, go through it, back to the chorus when it is sung again, a black screen during the prayer, the collection over the song | Computer and output window, Swedish |
| The music leader | The songs, not the app; ten minutes before the start | Move a song earlier, leave out a verse, add a song no one planned | Phone, 390 px, Swedish |
| The newcomer | 72, helps once a month, careful, afraid to break something | Find what is planned on Sunday; read the text of its second song | Phone, 390 px, Swedish |
| The visitor | Another church's planner, in English | The pastor's goals | Computer, English |

On the demo the same people meet today's service as the demo plans it. On the host the volunteer runs the service the
pastor planned, and the music leader changes it while the volunteer presents. The goals never name a page or a button ("make the screen black", not
"Släck"): an agent told the button's name only searches for it.

## The agent's rules

- It starts at the app's first page (on the host, signed in) and has only what is on the screen: the accessibility tree and a screenshot.
  Never the source, the docs, an address typed, or the browser's tools.
- Before each action, one line: what it looks for, where it expects it, why this. After it, one line: was it what it
  expected.
- Its person in the prompt: what they know, how patient they are, what they skip.
- A budget per goal: three times the actions of the shortest path. Then it gives up and says where it was.

## What is measured

Per goal: done or not, checked by the run from the app's state (the presentation holds three items, the output
window is black), never on the agent's word; the actions taken against the shortest path, counted once by hand from
the e2e test that does the same (docs/scenarios.md names them); the go-backs (Esc, back, closing what it opened); the
wrong steps (an action undone by the next); and its lines where it hesitated, each with a screenshot.

## The report

One Markdown file per run, in a folder git ignores, most friction first across the people: the place in the app, how
many people stumbled there, their lines, the screenshot. A stumble one agent made once is noise; one that three
people or three runs made is a finding. The report keeps what they did, not their advice on design.

## How it is built

`pnpm synthetic` (`scripts/synthetic/run.mjs`), outside `pnpm test` and `pnpm e2e`, run only when Lars asks, as
`pnpm test:properties` is: it spends tokens. `-- --runs 1 --model haiku --budget 20 --no-build` for a short try.

It builds the demo, serves `dist-demo` as `demo.spec.ts` does, and gives each run a browser context of its own in
Playwright's Chromium, headless, in Swedish. Each run is a `claude -p` on the person's own Claude Code sign-in (no API
key, no new dependency), started in the run's folder so the repository's CLAUDE.md is not read, with no built-in tools
and one MCP server: `scripts/synthetic/browser-tools.mjs`, served over HTTP on 127.0.0.1 by the script itself, so the
script keeps the browser and checks the app's state once the agent stops. Its tools are look (the accessibility tree
and a screenshot), click, fill, press, choose, drag (as `dragTo` in `apps/desktop/e2e/flows.ts` drags), switch_window
and report; every action asks looking_for and expecting, and from the second on whether the last one did what was
expected. An element is found by role and name as the tree shows it, or by its text; one the agent cannot name that
way is a finding too. An element with no role, named only by its tooltip, is not in the tree but is drawn: look lists
those apart, and an action can name one by its title, as a sighted person would point at it. Playwright's own MCP server was not
used: it would need fetching, and the script could not have kept its browser.

The people (`scripts/synthetic/people.mjs`) hold the persona, the goal, the budget, a guess at the shortest way, and
the check: for the pastor and the visitor, the events and presentations the start page lists before and after, and
on the new presentation each part of the goal; for the music leader and the newcomer, today's presentation read
again. A person may also watch: after each action the script reads what it led to and keeps it on the step, so the
check sees the order things happened in, which the end state cannot show: the volunteer's output window (its
slide's text, its overlay, whether it is black, the slide's kind), the newcomer's screen (whether the second song's
words were on it, and whether only in the song editor's fields). A scripted run of the volunteer's slip passes all
seven of its parts; an untouched demo passes none. Reports (`scripts/synthetic/report.mjs`) go to synthetic-runs/, which git
ignores: per run report.md, log.json, the transcript and the screenshots, and over the runs summary.md.

The model: Sonnet by default, about 0.30 USD and one to two minutes a run of the pastor at the API's prices (as
`claude` reports it; on a subscription it is the plan's quota); Haiku about 0.02 USD, good for trying the script.
Whether the smallest plays the newcomer better is not tried. The visitor runs in a context in English (`en-GB`), so
the demo is the English one, and thinks in English.

## What can go wrong

- The agents are too clever and too patient: they read every label, open every menu and never tire. The budget, the
  goals in the person's words and counting go-backs, not trusting what they think, are meant to hold this; nothing
  proves they do.
- They miss what is only seen: a drag handle, a colour, a slide's look. The screenshot is there for that, but a drag
  that fails says more about the agent than the app.
- They run in a quiet browser, not in a service with a nervous preacher and a projector that is late.
- When real users test, their stumbles are compared with the agents'. Where they differ, the agents' prompts change.

## The first step

The pastor's goal alone, on the demo, three runs, three reports read; worth going on if they find at least one
stumble Lars agrees with and did not know of. The host's round after it is about a day, the set-up from the e2e
helpers most of it.

Run on 2026-12-20, six runs of Sonnet in two rounds (the check of the slide made stricter between them) and two short
ones of Haiku. What they found, for Lars to judge:

- A slide of one's own text was made in none of the eight. Every agent saw Bildspel in +'s menu and none opened it:
  they took Bild for the place, found its library empty with only an import, and put the sermon's title in a
  Programpunkt instead, unsure it would show. Bildspel read as PowerPoint, not as "a slide with a title".
- The song and Bible dialogs stay open after Lägg till: four of six Sonnet runs said they were unsure at first whether
  anything had happened, though "har lagts till" showed.
- An item cannot be moved without dragging, and a new one lands after the one selected: one Sonnet run and one Haiku
  run; one deleted a song and added it again with Lägg till efter. The agents could not drag then; the music leader
  below could.
- What went well, in all eight: Ny, the template Gudstjänst, its date, finding "Blott en dag" by a line of its text,
  and Joh 3:16.

The music leader on a phone (390 px, touch), the same day, six runs of Sonnet in two rounds: today's service, O store
Gud moved first, its second verse left out for today, Den blomstertid nu kommer added last.

- In the first round none moved a song: every agent dragged the row, which a finger does not move (a finger drags by
  ≡, `apps/web/src/pages/live/RunningOrder.tsx`), and none could name the ≡, a `div` with only a title and no role, so
  not in the accessibility tree. Two found Markera and dragged there, still by the row. A screen reader has no way to
  move a row on a phone either. With the tooltips listed (above), all three of the second round moved both songs,
  by … → Markera → ≡; one said the way was hard to find. Since then the ≡ is in the tree, as an img named
  "Flytta {title}" (`apps/desktop/e2e/phone.spec.ts` drags it by that name); a screen reader still cannot drag it.
- Leaving out a verse for today took all three of the second round a new arrangement made in the song's settings
  (Redigera, Arrangemang, Nytt), then chosen for the item; all said it was roundabout with ten minutes left, and that
  it is kept on the song, not only today. In the first round two of three did not dare, as Redigera changes the song
  for every service.
- Lägg till put the new song after the item last touched, not last: five of six had to move it or add it again.

The other three, the same day, three runs of Sonnet each, about 0.13 USD a run of the newcomer, 0.22 of the
volunteer and 0.27 of the visitor:

- The volunteer at the computer (today's service from a slip of six steps, the output window watched) did all six,
  three of three, in 17 actions against a guessed 16. All three first pressed the button "Utgångsfönster Dra det till skärmen
  som ska visa" twice, which opened nothing they could see; the window came with the checkbox Utgångsfönster. None could see the output window, so they trusted the preview,
  and two were unsure whether the screen was still black once the next song was picked: nothing said black was on
  until a slide was pressed. Since then the live picture shows Släck's symbol and "Välj något att visa" while black, and Start begins black as Släck
  leaves it (spec 04, LIVE-R5); not run again yet. All three switched the Kollekt overlay off after the song, unasked.
- The newcomer on a phone (who preaches today, the second song's words read, nothing changed) did it in four
  actions, three of three. Each pressed the song in the running order first and got only a ticked row, then found the
  words by unfolding the song in the presentation. In the Haiku trial the words were read in the song's editor
  (Redigera), the one place a careful person should not be; the check now counts that apart.
- The visitor in English planned the Sunday as the pastor did, 7 of 8, three of three, the slideshow missing as for
  the pastor. All three found the reading labelled "Johannes 3:16" in English, the World English Bible's English
  text under it: the Bible picker's button and the item name the book in Swedish (checked by script on the English
  demo, not yet followed into the code). The song dialog staying open was remarked again, as by the pastor.

What the step showed about the method: three runs of one model on one goal are nearly one run (all three of the
second round took 25 actions, the same way), so variety has to come from other people and other models. The agents
flagged a step as unexpected once in six runs, though their last words named three surprises: the findings are in
the words of report, read by a person, more than in the counts (the music leader, told to answer false for small
things too, flagged three to ten a run). A run that fails everywhere may be the tools' fault: the music leader's first
round looked like "a song cannot be moved on a phone" until a scripted drag of the ≡ moved it. Closing a dialog counts as a step back, so the
dialogs that stay open give every run three; the count says little until that is told apart.

## Open

- Which model plays the newcomer.
- Whether the reports go into git, or only into the ignored folder.
- A second round with what needs more than a browser: a TV by its code, a kiosk, a second computer taking control.
