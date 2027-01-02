# Bug reports ("Rapportera fel")

Decided on 2026-11-05 (Lars): anyone signed in reports a problem, a Superadmin (in superadminläge) sees every report in one place, and
a report carries what is needed to see the error and do the same again. Modelled on hovstaspelet's testpilot reports.
No video for now (Lars chose "Ingen film nu").

**Sending.** The picture's menu in the bar has Rapportera fel, for everyone; the desktop app also has it under Hjälp
(`report` command, `apps/desktop/src/menu.ts`). The dialog (`apps/web/src/report/BugReportDialog.tsx`) takes what
the user writes, and up to five screenshots (issue 158). "Visa allt som skickas" shows everything that is sent before it
is sent: who (name, e-mail, organisation) and the state, as JSON, and each screenshot large. Sent without the network, a
report says so and stays in the open dialog, text and pictures, to send again; it is not kept to be sent later.

**The screenshots** (`ReportShots.tsx` and `shots.ts` in `apps/web/src/report/`). The desktop app takes the window as it
showed when the report was chosen (`capture-page` in `apps/desktop/src/main.ts`), which is the first of the five; there
and elsewhere the user adds pictures, several at once or one at a time. Each shows small, with a ✕ that takes it out of
the report, and is then never sent. At five the line beside the button says so, and the button opens nothing. Any picture
the browser can read is taken, so an iPhone's HEIC in Safari; a file it cannot read is named, and the rest stays.

A picked picture is always drawn anew as a JPEG on the device, at most 1600 points wide, so it loses what its file says
beside it, such as where a photo was taken. Each, the window too, is there in two sizes: one as large as all of a report's pictures may be together
(`BUG_REPORT_LIMITS.shot`), which one picture alone is always sent in, and one within a fifth of that. All are large
while they fit together; else the largest is changed for its small one, one by one, until they do (`chosenSizes`), and
back again when another is removed. So five always fit. The small one is made with a lower quality first, as text is read
better so than in a smaller picture, and then only as much smaller as it has to be. What the dialog shows is always the
picture that is sent, the same data URL.

**The state** (`apps/web/src/report/reportState.ts`), taken when the dialog opens, not when it is sent: the page's path,
the app (desktop host or client, phone app, browser), the version, the server, the user's and organisation's ids and
role, the device (user agent, window size, touch, languages, theme), the sync (storage, connection, changes waiting,
refusals), what is live (ids only), and the last steps.

**The steps** (`apps/web/src/report/trail.ts`) are a ring of the last 60 in the page's memory, one push each: a page
opened (path only), a press on a button, link, menu row, tab or option (its name as shown or as a screen reader says
it), an app command (a key or the menu bar), a change saved (the mutator's name, never its arguments), what went live,
and an error nothing caught. The same step again in a row counts up (`times`) rather than taking another place, so a
field saved as it is typed in is one step. Mouse moves and keystrokes are not steps. Nothing is kept on disk or sent
until a report is. An error's step has its own text, as the user sees it before sending; the server's log gets only
its code and place (docs/cloudflare.md, "Logs").

**What is never sent**: what is typed in a field (only presses count, and `data-private` hides a part of a page from
them), a search, the session or device token, an invite's token (the fragment is never read), a setup or pairing
code, a song's words or any other content of the organisation (only ids). A screenshot shows what the screen
showed; the user sees each first and may take it out.

**Storing** (`apps/server/src/global/bug-reports.ts`): the global table `bug_reports` (schema version 9), with who and
where copied in (so a report outlives a deleted user or organisation), the screenshots as data URLs, one a line in the
column `shot`, and the state as JSON. So a report with one screenshot is stored as it was before there could be more, and
the schema did not change. The server refuses more than `BUG_REPORT_LIMITS.shots`, more than `BUG_REPORT_LIMITS.shot`
characters in all (1.5 million: a row in Cloudflare's D1 holds at most 2,000,000 bytes), and any that is not a JPEG, PNG
or WebP as its data URL says. In the API the first screenshot is `shot` and the rest `moreShots`, both ways: an app of
before sends only `shot`, and sees only the first; a server of before takes only the first and says nothing of the rest.
Should the server be taken back to one of before issue 158, a report with several screenshots shows a broken picture
there, as that server takes the whole column for one; those with one screenshot show as they did, nothing is lost, and
the pictures are back with the newer server.
The newest 500 are kept, with their threads. `POST /api/reports` takes one from anyone signed in; `GET /api/reports`, `GET`, `PATCH {done}` and
`DELETE /api/reports/{id}` are a Superadmin's in superadminläge (ManageOrganizations).

**Felrapporter** (`/admin/reports`, `apps/web/src/pages/BugReports.tsx` and `BugReportDetail.tsx`), in Inställningar
for the Superadmin: newest first, a dot on those not done; one opened shows the text, who and where, the screenshots,
the steps before it with their seconds, and the whole state, with Markera som klar and Ta bort.

**The thread** (Lars, 2026-11-05: answer the one who reported, as a chat). Each report has a thread between the
Superadmin and the one who reported (`bug_report_messages`, at most 200 a report), shown as a chat on both sides
(`apps/web/src/report/ReportThread.tsx`): on the report's page in Felrapporter, and under Mina inställningar → Mina
felrapporter (`/my-reports`, `apps/web/src/pages/MyBugReports.tsx`), where a user sees only their own reports. An answer
from the Superadmin (`POST /api/reports/{id}/messages`) is also mailed to the one who reported, when the server sends
mail and they have an address, in the language their app had, with a link to the thread (`bugReplyMail`). Each side's
last reading is kept (`admin_read_at`, `reporter_read_at`): opening the report reads it. Answers the user has not
read put a blue dot on the picture in the bar and a row in its menu, asked for (`GET /api/my-reports/unread`) when the
app starts and when it comes back into view, never on a timer (`apps/web/src/report/unread.ts`). An answer from the
one who reported (`POST /api/my-reports/{id}/messages`) shows in Felrapporter as new answers, and opens a report
marked done again.

**Errors sent later (2026-12-30, issue 67).** An error nothing caught is sent to the server's log without anyone
reporting it (docs/cloudflare.md, "Logs"). One that cannot be sent waits on the device (`apps/web/src/errorQueue.ts`,
`gp.errorQueue` in localStorage), with whose it was, the organisation it happened in and when, and goes up to 30 seconds
after the server is reached again, one at a time, with how old it is (`ageMs`). What could not be sent is tried again by
itself too: after a minute or so, then twice as long each time and never more than three quarters of an hour, so a server
in trouble is not asked more for it. It waits in the storage until the server has answered, so an app closed meanwhile
loses nothing; one closed just as the answer was on its way sends it again, and so may two tabs over http, where the
browser cannot let one of them do it alone (over https and in the desktop app it can). So the same line twice in the log
may be one error. Ten at most, the oldest staying, and seven days. It stays when the network, the
session, the limit of reports or the server was at fault, and is let go when the server refuses it otherwise, when another
organisation is signed in to, and when the user signs out. When the server ended the session, "Logga in igen" in the
strip under the bar keeps what waits: the same user in the same organisation sends it, and it is let go when it is anyone
else who signs in. The user's id stays on the device, never sent with a report. What waits is already without the error's
text. The demo keeps and sends nothing. Tested in `apps/web/test/errorQueue.test.ts` and
`apps/desktop/e2e/client-errors.spec.ts`.

**Only signed in.** Every route asks for a session; nothing takes a report without one. A church's own desktop host
keeps its reports, for its own Superadmin, and sends nothing on (Lars, 2026-11-05: first "Vidare till molnet", then
"only those signed in may send", and few churches will run their own host). A key per host, made by the cloud's
Superadmin, would let a host send them on later without an open door.
