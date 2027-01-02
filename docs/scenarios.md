# Scenarios and the tests that run them

What a church does with the app, most common first, and the e2e tests (`apps/desktop/e2e`) that run each one on the
built desktop app with a real server. Each feature has its own spec; `journeys.spec.ts` runs whole Sundays, to catch
what goes wrong between the features. A test is named by its file and the start of its title; the architecture
tests (`packages/architecture/test/scenarios.test.ts`) check that every one exists, so this table cannot go stale.

## A Sunday

| Scenario | Tests |
| --- | --- |
| Prepare and present a service: song, reading and picture on the projector, a TV and the phones at once; CCLI afterwards | `journeys.spec.ts`: "a Sunday" |
| Prepare on a laptop while the church computer is off; present it there on Sunday | `journeys.spec.ts`: "prepared on a laptop" |
| Give the band sheet music, a recording and a Spotify link on a song, gathered under Sunday's presentation | `song-materials.spec.ts`: "a song carries sheet music and links" |
| Present on the projector (its own switch under Utgångar), and Avsluta closes it | `milestone6.spec.ts`: "the output window is a switch" |
| Present with no output on: the computer that presents says so under the live picture until one is, a phone on the button that chooses one, a phone that controls not at all | `no-output.spec.ts`: "with every output off", `no-output.spec.ts`: "on a phone the button under Släck asks", `no-output.spec.ts`: "a phone that controls says nothing" |
| Present from a phone: the button under Släck says which output the picture goes to, or how many | `no-output.spec.ts`: "on a phone the button says what the picture shows on" |
| Present from Chrome on a computer with a projector: Välj skärm, then the projector by its name | `no-output.spec.ts`: "in Chrome with another screen" |
| Keep presenting through a reload; only Avsluta stops | `editor.spec.ts`: "a reload while presenting" |
| Avsluta confirmed and the page left at once, by the way back, a reload or the phone locked: it is ended all the same | `end-presentation.spec.ts`: "going back while Avsluta still fades", `end-presentation.spec.ts`: "a reload while Avsluta still fades", `end-presentation.spec.ts`: "the page put in the background" |
| Last Sunday's presentation was never ended: today's says which one is shown in place of Starta, leads to it, and has Starta again once it is ended, in every tab; one put in the trash meanwhile can be ended too | `other-shown.spec.ts`: "the line names the presentation another tab shows", `other-shown.spec.ts`: "the line leads to the presentation shown", `other-shown.spec.ts`: "a presentation put in the trash" |
| Present from a phone: the picture, Släck, each item a row opened by a tap, and a song added after what is shown | `phone.spec.ts`: "on a phone the presentation is one column before and while presenting" |
| Change the running order while presenting from a phone, or from another device meanwhile: the list goes on following what is shown | `phone-follow.spec.ts`: "on a phone the list follows the slide shown after an added song was removed", `phone-follow.spec.ts`: "on a phone what the user scrolled to stays in place" |
| Show the next song's slide with a tap on a phone, the presenting one or one that controls it: the slide tapped is seen whole as the song before closes | `phone-follow.spec.ts`: "on a phone a slide tapped in the next song", `phone-follow.spec.ts`: "on a phone that controls, a slide tapped" |
| Present by someone who sees poorly, the browser zoomed to 400 %: the picture, Släck and the outputs are reached, and no button lies over the running order | `low-window.spec.ts`: "zoomed to 400 % the live picture", `low-window.spec.ts`: "zoomed to 400 % no round button" |
| Change the running order while live | `editor.spec.ts`: "presenting keeps the running order" |
| Change the running order while live on a computer: drag a row, its menu, Lägg till efter, Delete | `live-order.spec.ts`: "presenting on a computer" |
| Move one or several items without dragging: Flytta upp and Flytta ned in Markera, on a computer, on a phone while presenting and in an event's Program | `move-ticked.spec.ts`: "one ticked item moves", `move-ticked.spec.ts`: "several ticked items", `move-ticked.spec.ts`: "on a phone the slide shown stays shown", `move-ticked.spec.ts`: "in an event's Program" |
| Make the running order the whole service with points that show nothing, and leave a comment for those running it; presenting, the arrows land on a point and nothing shows it | `programme-points.spec.ts`: "a programme point from +", "an item's comment" |
| Present from an iPad lying down, by touch | `live-order.spec.ts`: "on an iPad lying down" |
| A TV in the hall as a saved screen: added under Lägg till enhet by the code it shows at /display, then named | `screens.spec.ts`: "a saved screen added by its code" |
| A borrowed TV as a temporary screen, by code or QR | `screens.spec.ts`: "a TV shows a code", `screens.spec.ts`: "a TV that opens the QR link" |
| Phones follow on a public output | `watch.spec.ts`: "a public output follows" |
| Someone who sees poorly follows on their own phone: the song made larger with Aa, scrolled, and as large the next time; or read aloud by a screen reader, each text once | `watch-text.spec.ts`: "Aa makes the song larger", `watch-text.spec.ts`: "the size chosen with Aa is kept", `watch-text.spec.ts`: "a long verse at the largest size", `watch-text.spec.ts`: "a new text is read aloud once" |
| Someone who reads another language follows on their own phone: the song in it, and the original where there is no translation, or none that goes with the text as it is now | `watch.spec.ts`: "a song reaches a phone in its language", `watch-languages.spec.ts`: "without a translation the original is shown" |
| The same guest at a reading: the verses out of a Bible in their language, with its own numbers, without choosing again; an Admin has imported that Bible and chosen it for the language | `watch-bibles.spec.ts`: "a guest chooses a language once and reads both the song and the Bible text in it", `guest-bibles.spec.ts`: "no Bible is chosen from the start", `guest-bibles.spec.ts`: "a Bible whose file says neither", `guest-bibles.spec.ts`: "a Bible that orders verses in its own way" |
| Overlays (the collection, a welcome), placed over a song and in a corner | `overlays.spec.ts`: "an item carries its overlay", `overlays.spec.ts`: "the overlay is edited over a song", `overlays.spec.ts`: "a point of Placering på bilden" |
| Audio and video during the service | `audio.spec.ts`: "live: an audio slide plays alone", `video.spec.ts`: "live: the output window plays the video" |
| A kiosk at the projector: added by an Admin from its QR code, a presentation chosen on a member's phone, taken control of, ended from the controller's page, disconnected from its page under Utgångar | `kiosk.spec.ts`: "a kiosk added from its QR code" |
| A Sunday at a kiosk: added with its six digits under Lägg till enhet, today's presentation opened from a phone with one tap, its slides driven from the phone, ended from the kiosk's page | `kiosk.spec.ts`: "a Sunday at a kiosk" |
| A helper with no account at the kiosk: the presentation planned in its room now opened from the screen's QR code, driven from the phone; another phone takes over with the printed QR code and the digits the kiosk shows | `kiosk.spec.ts`: "without an account" |
| A presentation handed over to the kiosk from Visning: the six digits the kiosk shows, typed on the computer that presents; the kiosk goes on at the same slide and the computer becomes its remote control | `kiosk.spec.ts`: "a presentation handed over to a free kiosk from Visning" |
| Someone else drives from a second computer or a phone | `remote.spec.ts`: "a second computer takes control", `remote.spec.ts`: "a phone on the LAN", `remote.spec.ts`: "a phone controlling remotely sees each item as a row" |
| The phone that controls loses its network, or it goes silent: it says so though nobody presses, each press is told and changes nothing, and nothing is sent once it is back. It finds back by itself, within seconds of a lost network, but after a silent one it can take a minute or more if the connection died; at a kiosk, Avsluta leaves the phone where it is | `remote.spec.ts`: "a phone that loses its network", `remote.spec.ts`: "a phone whose network was gone", `remote.spec.ts`: "a phone on a network gone silent", `kiosk.spec.ts`: "Avsluta on a phone whose network has gone silent" |
| A clicker: next, previous and black from its keys | `milestone6.spec.ts`: "a clicker's keys" |
| Avsluta on a computer where the presentation was open in more tabs, closed since: the phone that controls says that nothing is live | `remote.spec.ts`: "after Avsluta nothing is left to control" |
| The presenting computer drops out mid-service | `remote.spec.ts`: "when the presenting computer drops out" |
| The TV in the hall loses its network for longer than 15 s and comes back to the slide by itself, switched on again | `chaos.spec.ts`: "a Sunday where the host restarts" |
| The server starts again while presenting, several times: the TV in the hall keeps its slide, follows on by itself and is still switched on; one switched off meanwhile stays off | `server-restart.spec.ts`: "the server starts again three times", `server-restart.spec.ts`: "a screen switched off while the server was away" |
| Avsluta while the server is away: the TV and the phones let the last slide go once it is back | `server-restart.spec.ts`: "a presentation stopped while the server was away" |
| The presenting app closes and starts again: it asks "Fortsätta presentationen?", and yes goes on with the slide and the TV, without "Ta över" | `chaos.spec.ts`: "a Sunday where the host restarts" |
| The CCLI report | `ccli.spec.ts`: "a song with a CCLI number" |

## Preparing

| Scenario | Tests |
| --- | --- |
| Plan who does what at each event in place of a shared sheet: import the sheet, fill a cell in Tabell, a member in a field, a presentation made from the event, only those with a presentation shown (docs/planning.md) | `calendar.spec.ts`: "Kalender says what it is for", `calendar.spec.ts`: "an event from Ny händelse", `calendar.spec.ts`: "an event template naming a presentation template", `calendar.spec.ts`: "a presentation made with a date", `calendar.spec.ts`: '"Med presentation"', `calendar.spec.ts`: "Lokaler" |
| Keep events in calendars of their own, such as Gudstjänster and Barn och unga: an Admin makes one with its colour, an event moved to it, Vecka in its colour, Lista, Tabell and Vecka filtered by Kalendrar, a calendar link holding only it, and a calendar removed with its events moved (docs/calendars.md) | `calendars.spec.ts`: "an Admin makes a calendar", `calendars.spec.ts`: "Kalendrar on the start page", `calendars.spec.ts`: "a calendar link holds only", `calendars.spec.ts`: "a calendar link changed afterwards", `calendars.spec.ts`: "a calendar removed" |
| Bring the events of a calendar kept elsewhere, such as Google Calendar, into the church's calendars: its address or its .ics file read, the coming events and the repeats a year ahead, each calendar into one of the church's or a new one of its name (docs/planning.md, "Import from a calendar") | `calendars.spec.ts`: "a calendar's .ics file imported" |
| Show another calendar beside the church's, such as Sweden's public holidays: an Admin subscribes to its address, the server fetches it once a day for everyone, and its events show in Lista, Tabell and Vecka, opening nothing (docs/calendars.md, "Subscriptions") | `subscriptions.spec.ts`: "an Admin subscribes to a calendar", `subscriptions.spec.ts`: "a subscription whose address gives no calendar" |
| Plan an evening that ends after midnight, such as a vigil: the form says the next day, the event's page, Lista and Tabell too, and an end that is a slip is said and not saved (docs/planning.md, "Ending after midnight") | `form-errors.spec.ts`: "a new event at 23:30 ends after midnight", `form-errors.spec.ts`: "an all-day event given a start at 23:30", `form-errors.spec.ts`: "a new event that ends almost a day later", `week.spec.ts`: "the day's last hour tapped in Vecka" |
| See the rooms' week and book a free hour: each event in its calendar's colour, a room hidden by its box under Lokaler, a free hour tapped and booked in a room (docs/planning.md, "Vecka") | `week.spec.ts`: "a free hour tapped in Vecka", `week.spec.ts`: "a room unticked under Lokaler hides its events in Vecka", `week.spec.ts`: "a room unticked under Lokaler hides its events in Lista", `week.spec.ts`: "an event in two rooms is one block", `week.spec.ts`: "Vecka on a phone" |
| Subscribe to the church's calendar: a member's own link to the events they take part in, and the public link of the events that are Publik for the church's website (docs/planning.md, "Calendar feeds") | `calendar-feeds.spec.ts`: "a member makes a calendar link", `calendar-feeds.spec.ts`: "an Admin turns the public calendar on" |
| Look back at what has been, such as who preached last Sunday or Christmas's services: Visa tidigare over the start page's list, and its table, four weeks at a time, what one looks at standing still, or a search, which has the latest first under Tidigare (docs/planning.md, "Visa tidigare") | `earlier.spec.ts`: "Visa tidigare puts the four nearest weeks above Lista", `earlier.spec.ts`: "back from an earlier event", `earlier-table.spec.ts`: "Visa tidigare in Tabell", `earlier-search.spec.ts`: "↓ runs from what is to come" |
| See who changed an event and what, as a shared sheet's history, and go back to how it was (docs/planning.md, "History") | `event-history.spec.ts`: "a changed event is kept in its history" |
| See who changed a presentation's running order and what, and go back to how it was (docs/planning.md, "History") | `presentation-history.spec.ts`: "a changed running order is kept in the history" |
| A church outside Sweden: its time zone, so a calendar link gives its times right (docs/planning.md, "Time zone") | `calendar-feeds.spec.ts`: "an Admin chooses the church's time zone" |
| A Superadmin sees who is signed in and active now, on a user, an organisation or all, and signs a device out (docs/sign-in-and-pairing.md) | `admin-sessions.spec.ts`: "a Superadmin sees Bo's paired computer", `admin-sessions.spec.ts`: "Alla organisationer says how many", `admin-sessions.spec.ts`: "an organisation's page says who is active now" |
| A Superadmin turns a new feature on for everyone, an organisation or a user, at once or from a start time, and an app that presents gets it afterwards (docs/new-features.md, "Choices") | `new-features.spec.ts`: "a Superadmin turns a new feature on for an organisation", `new-features.spec.ts`: "an app that presents gets a new feature once the presentation has ended" |
| Let a room out, an experiment a Superadmin turns on: an Admin makes an event a rental with its renter, finds the rentals, and the others see one as text (docs/planning.md, "Rentals") | `rentals.spec.ts`: "a Superadmin turns Uthyrning on", `rentals.spec.ts`: "a user sees a rental as text" |
| Print a körschema for those who lead or a programblad with the songs' texts for the congregation, or the coming events with who takes part, or save any as a PDF (docs/printing.md) | `print.spec.ts`: "Skriv ut in the info sheet prints a körschema", `print.spec.ts`: "Skriv ut on the event’s page prints its körschema", `print.spec.ts`: "A programblad prints the songs’ texts", `print.spec.ts`: "A programblad leaves out a picture", `print.spec.ts`: "A programblad prints a Bible reading’s verse numbers raised", `print.spec.ts`: "Skriv ut in the start page’s ⋯" |
| Import songs from ProPresenter | `song-import.spec.ts`: "chosen .pro files become songs", `song-import.spec.ts`: "a name the library has" |
| Write and edit a song; it saves as you type | `milestone2.spec.ts`: "the song saves 500 ms after typing" |
| Close or quit the desktop app just after typing: the text is there at the next start, or the app asks first (docs/desktop-app.md, "Closing") | `closing.spec.ts`: "text typed on a computer whose server does not answer is kept", `closing.spec.ts`: "with text that cannot be saved the app asks" |
| Switch organisation or sign out in a browser with something not saved: asked first, and the one who stays is where they were | `leaving.spec.ts`: "switching organisation in a browser with something not saved, and staying", `leaving.spec.ts`: "signing out in a browser with something not saved, and staying" |
| Have the songs in more languages: an Admin chooses them under Organisationen, the song is translated part by part on its page, and a visitor reads it in Följ med; a language removed and added again has its translations still | `translation-languages.spec.ts`: "a language chosen in the settings", `translations.spec.ts`: "a song is translated part by part" |
| Arrangements | `milestone2.spec.ts`: "arrangements" |
| A song's history, and a version restored | `song-history.spec.ts`: "a changed part is kept" |
| Two people edit the same part | `song-clash.spec.ts`: "a part changed elsewhere" |
| Write in a part that someone else removes meanwhile | `gone-parts.spec.ts`: "a text written offline in a part removed meanwhile" |
| A presentation from a template | `templates.spec.ts`: "PRES-A30, A3, A31" |
| Bible readings | `milestone4.spec.ts`: "a Bible reading, imported from a zip" |
| Pictures, PDF slides, audio and video in a presentation | `milestone5.spec.ts`: "a picture is imported", `slides.spec.ts`: "a three-page PDF", `audio.spec.ts`: "an audio file is imported", `video.spec.ts`: "a video is imported" |
| Keep a PDF as a slideshow in the library, put it in a presentation, and replace it with a new PDF that the presentation then shows | `slides.spec.ts`: "a PDF imported into the library" |
| Put the sermon's PowerPoint (.pptx) in the presentation on the church computer: every click a slide, a chart noted | `powerpoint.spec.ts`: "a PowerPoint deck becomes a slideshow item" |
| Make a slideshow of its own (a welcome, the collection) with texts, pictures and shapes, and show it in a presentation | `custom-slides.spec.ts`: "a custom slide is made" |
| Present by the keyboard alone: Tab to a slide, seen by its ring, and ↵ shows it; Starta and Avsluta hand the focus to each other, and ↵ held never ends it | `focus.spec.ts`: "a slide reached by Tab", "Starta by the keyboard", "Enter held on Starta" |
| Do it all by the keyboard: ⌘K to add a song or go anywhere, the menus, the lists and the slides' editors | `keyboard.spec.ts`: "⌘K searches everything", "the app's keys", "an item's … menu is used by the keyboard" |
| Reach a shape or text covered by another on a slide, and change which lies in front | `custom-slides.spec.ts`: "an element covered by another" |
| Make a theme of its own (its type, capitals, a picture behind), make it the default, see the output show it, and delete it | `themes.spec.ts`: "an own theme, made and changed" |
| Labels | `labels.spec.ts`: "the default labels are listed" |
| The trash | `milestone2.spec.ts`: "trash" |

## Running the organisation

| Scenario | Tests |
| --- | --- |
| First setup and sign-in | `milestone3.spec.ts`: "sign-in", `passkeys.spec.ts`: "the computer without an account: a passkey added" |
| The desktop app's first start: an account on a server, or this computer alone | `desktop-connect.spec.ts`: "the first start offers two choices", `desktop-connect.spec.ts`: "the cloud chosen is kept", `desktop-connect.spec.ts`: "the computer used without an account", `desktop-connect.spec.ts`: "Enheter i nätverket lets" |
| A computer used without an account says so, and leads to an account and back; while presenting it asks first | `without-account.spec.ts`: "the start page, the menu and the sync say", `without-account.spec.ts`: "a copy to bring to the account", `without-account.spec.ts`: "to the account's sign-in and back", `without-account.spec.ts`: "while presenting it asks first", `without-account.spec.ts`: "another device presenting through the computer" |
| Add a user and invite them | `milestone3.spec.ts`: "creating a person on the host", `milestone3.spec.ts`: "invites on the host", `mail.spec.ts`: "a link is mailed" |
| Connect a second computer | `milestone3.spec.ts`: "pairing" |
| A user removed or demoted | `milestone3.spec.ts`: "membership" |
| Several organisations | `orgs.spec.ts`: "an organisation is made" |
| English | `language.spec.ts`: "English chosen" |

## Without the network

| Scenario | Tests |
| --- | --- |
| Work while the church computer is down; the changes land when it is back | `milestone1.spec.ts`: "the second client keeps working" |
| The server answers with errors for a while: the app says that the changes are kept here, the outputs go on, and it is synced again by itself | `sync-status.spec.ts`: "a server that answers each sync with an error" |
| The server, or the network, goes quiet and never answers: the sync is given up and tried again by itself, and every change is there once | `sync-quiet.spec.ts`: "a change made elsewhere arrives by itself", "a network that goes quiet without a word" |
| Keep a presentation offline, and present it with the host gone | `offline.spec.ts`: "a presentation kept offline" |
| Keep the coming week offline | `offline.spec.ts`: "\"Spara kommande presentationer offline\"" |
| Several accounts or organisations on one device: each keeps its own videos, whoever used it last | `kept-videos.spec.ts`: "a video kept in one organisation is still here", "a video that plays in one tab stays on the device" |
| A phone or tablet over https on the LAN | `https.spec.ts`: "a device that trusts the host's certificate" |

## Trying the app

| Scenario | Tests |
| --- | --- |
| Try the demo on the website with no account: today's service, a song on an output window, a Bible, Börja om (docs/demo.md) | `demo.spec.ts`: "the demo opens with no server", `demo.spec.ts`: "a song of today’s service is presented live", `demo.spec.ts`: "the Bible picker fetches", `demo.spec.ts`: "the demo’s Svenska 1917 shows the corpus’s words", `demo.spec.ts`: "each page that needs the server", `demo.spec.ts`: "Börja om asks first" |
