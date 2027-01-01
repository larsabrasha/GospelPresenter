# Calendars: which calendar an event is in

Lars, 2026-12-07, from a proposal with mockups and ten questions: a church keeps its events in calendars of its own,
such as Gudstjänster, Barn och unga or Uthyrning, and a calendar link chooses which of them it holds. The calendar
itself, its events, the templates and the feeds are in [planning.md](planning.md); this file is what calendars add.

Built in the core and the server (schema 35, global schema 16, the feeds, MCP) and in the web app's pages
(`pages/calendar/Calendars.tsx`, `CalendarPill.tsx`, `pages/settings/FeedCalendars.tsx`).

## The model

- **One calendar per event** (not several, as tags would be): a field on the event, `calendar_id`. A template has one
  too, and an event made from a template takes it; one made without takes the church's first calendar, as does an
  event made from a presentation's date and an imported one.
- **Always one at least.** The upgrade to schema 35 gives every church one calendar, Kalender (id `calendar`, the
  same on every device), and puts every event and template in it. Nothing of calendars shows in the app while a
  church has only that one: no chip, no row, no filter, no category in a feed. Sidan Kalendrar is there for an Admin.
- **Kept by an Admin** (`ManageOrganizationSettings`), under Inställningar → Organisationen → Kalendrar, beside
  Lokaler: a name and a colour each (0–7, the eight colours Vecka draws with), in an order an Admin drags. The first is
  the one an event gets when nothing names one. At most 30.
- **Removed**, a calendar asks which calendar its events go to, and they go there, templates and the trash too; the
  last one cannot be removed. The removed row stays, naming that calendar (`moved_to`), and is shown nowhere: a
  calendar link that held it holds that one instead, and a device that picked it offline puts its event there.
- **Any member** chooses an event's calendar, as they change the rest of an event; an Admin a template's.

## Where it shows (with two calendars or more)

- **An event's page**: a chip first among those under the title, the calendar's colour and name, opening the church's
  calendars as Intern and Publik open their two. A presentation's info sheet has a row Kalender.
- **Ny händelse**: the templates show their calendar's colour; the second step has a row Kalender under Lokaler, the
  template's to start with.
- **The start page**: a filter Kalendrar among the filters, a list to tick under Markera alla, for Lista, Tabell and Vecka alike,
  kept on the device as the other filters are. Lista and Tabell mark each row with its calendar's colour while the
  church has two or more: a thin, rounded bar, as Apple's Calendar marks an event in its list, in Lista between the date
  and the title, in Tabell before the weekday (Lars, 2026-12-10, from mockups; a column Kalender, a tint over the whole
  row and a stripe at its edge tried and left: the colours are soon learnt, and a tint was too much); no dot before the
  title (Lars, 2026-12-08: it did not fit there). The calendar's name is said to a screen reader after the title.
- **Vecka** colours its blocks by calendar (Lars, 2026-12-07, in place of by room), with one calendar too: then they are
  all one colour. The rooms stay a filter, each block names its rooms, and a room taken twice at once is still ringed in
  red with Krock.

## Publik and Intern

Unchanged: each event is Intern or Publik on its own. A calendar decides nothing of who may see an event.

## Calendar feeds

- **A member's own link** chooses which events (Där jag medverkar or Alla händelser, as before) and which calendars:
  Alla kalendrar (null, the calendars made later too) or some, ticked. Both hold at once.
- **Changed afterwards**: a link's name, which events and which calendars change under Kalenderlänkar
  (`PATCH /api/auth/calendar-feeds/{id}`), its secret and address kept, so a calendar subscribed to it goes on. Ändra
  on the link's row opens it, with Ta bort kalenderlänk at its foot (Lars, 2026-12-07, from the mockup). A link of
  another church's changes its name and events here, its calendars being that church's.
- **The public link** holds the events that are Publik in the calendars an Admin ticks under Publik kalender (all to
  start with). Turned off, it forgets them.
- **In the feed** each event names its calendar as CATEGORIES while the church has two or more (Lars, 2026-12-08). A link is one
  calendar in Google, Apple and Outlook, one colour there: two colours there are two links.

## Subscriptions

Lars, 2026-12-13: a church shows another's calendar beside its own, such as Sweden's public holidays, so planning
sees them. Subscribed to, not computed (a holiday worked out could be wrong) and not imported (an import is a copy that
never changes); fetched by the server once a day for every device, so no device asks the other site itself.

- **Kept by an Admin** under Kalendrar, below the church's calendars, as Prenumerationer: a name, an address and a
  colour (0–7) each, at most 10 (`calendar_subscriptions`, schema 37). The address is read as Importera från kalender
  reads one: `webcal://` as `https://`, a Google Calendar link as its calendar's public `.ics`. Fyll i Sveriges
  helgdagar fills in Google's (`sv.swedish#holiday@group.v.calendar.google.com`). Each row says when it was fetched
  and how many coming events it has, or what failed: Kunde inte hämtas (no answer, or a name with no address for now), Adressen går inte att
  hämta (not https, or not on the internet), Kalendern är större än 1 MB, Adressen ger ingen kalender, Kalendern gick
  inte att läsa (a fault in reading it, logged).
- **Fetched by the server** (`apps/server/src/calendar-subscriptions.ts`), as an import's address is (https only, never
  the server's own machine or network, 20 s), but at most 1 MB, so reading it, which holds the server's thread
  though not the organisation's queue, stays short: looked for each hour, by the Worker's trigger or the Node server's
  timer (the desktop host's too), and fetched when it was last fetched a day ago or more. A new subscription, or one
  whose address changed, is fetched at once (`POST /api/calendar-subscriptions/refresh`, an Admin's), once the
  device has sent it; offline, on the next hour's look. A changed address forgets the events of the one before.
- **Its events** (`subscribed_events`) are written by the server only (`storeSubscriptionFetch` in the core): those
  from today as the address has them now, repeats a year ahead as an import makes them; those past as last read,
  until a year has gone. A row read the same as before is not written, so a day's fetch sends the devices only what
  changed. A fetch that fails keeps what was read before.
- **Where they show**: the start page's Lista, Tabell and Vecka, each in its subscription's colour, named after its
  time in Lista, with no fields and opening nothing; a church with only those coming shows them, not its empty page; the filter Kalendrar lists the subscriptions after the church's
  calendars, and counts them (one calendar and one subscription show the filter and the bars). **Not** in the
  calendar links, the printouts, Datum's month, MCP, or anything else that reads the church's own
  events.

## MCP

`list_calendars`; `list_events`, `get_event` and `list_event_templates` give each one's calendar; `create_event` and
`update_event` take one, and `list_events` keeps those in the calendars named (docs/mcp.md).
