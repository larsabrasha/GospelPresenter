# Media and files

## Media

**What is synced and what is not.** A picture is a row in `images` (file name, type, the hashes of its two
blobs, size, `created_at`, `deleted_at`), which syncs like any other row, and two blobs that do not: `full`
(fits 1920×1080) and `thumb` (fits 400×225), each named by the SHA-256 of its bytes. Blobs are immutable, so
the same picture twice is one object, and each is fetched like a file, not replayed through the change log
(the reasoning is the Bibles', in [Bibles](bibles-and-themes.md#bibles)). `media_blobs` (not synced) says which blobs a database knows: on a device
the row holds the bytes (so pictures show offline and survive a reset), on the server it records that the
bytes are in the media storage. `addImage` checks both hashes there and is refused with `media-missing`
otherwise, so a mutator still reads only through its transaction.

**Where the bytes live (D31).** Behind `MediaStorage` (`apps/server/src/media.ts`): put, get, delete, by key
`org/{org}/media/{hash}` (`mediaKey` in core: every key starts with the caller's own organisation, and an
organisation id cannot contain `/` or `.`). Adapters: a folder (`media-disk.ts`; `{dataDir}/media` by default on
Node, so on the desktop host and a self-hosted server), R2 through the `MEDIA` binding on Cloudflare (a bucket
`gp-media` in `wrangler.toml`; without the binding the endpoints answer 503, MEDIA-R18), and memory (tests).
Backing up a self-hosted install is copying `/data`. S3 is not built (see [Not done yet](not-done-yet.md)).

**The endpoints.** `PUT /api/media/{hash}` (ManageImages) takes the bytes, up to 10 MiB, and refuses a body whose
SHA-256 is not the hash (`hash-mismatch`), an empty one, and one that does not start like a JPEG or a WebP
(`invalid-image`: the server trusts the signature, never the type the client claims, MEDIA-A6). The same hash
again is 204 and changes nothing. `GET /api/media/{hash}` (ViewImages) answers only for a blob this organisation's
database knows, with the stored type, `Cache-Control: private, max-age=31536000, immutable` (D28), `ETag`
and `nosniff`; another organisation's hash is 404 (MEDIA-A11).

**The pipeline is in the client** (`apps/web/src/media/process.ts`): the page checks type, size (10 MiB) and
name (200 characters), decodes with `createImageBitmap`, fits within both boxes without upscaling, and
re-encodes: JPEG stays JPEG, PNG, WebP and GIF become WebP (a GIF keeps its first frame), see-through kept.
WebKit's canvas (Safari, iOS) cannot encode WebP, so there `@jsquash/webp` (libwebp in wasm, loaded only then)
does; JPEG on white only if that fails too. Re-encoding also drops metadata such as GPS. The worker keeps both blobs in `media_blobs` and queues `addImage`; before that
mutation is pushed, `MediaUploads` (`packages/sync/src/client/media.ts`, chained with the Bibles' uploads by
`chainBeforePush`) uploads them. So importing works offline: the picture shows at once on that device and
reaches the server and the other devices later. An upload that cannot reach the server or fails with 5xx holds
back that add and what follows; one refused with 4xx lets the add go, to be refused with a reason. Every other
device sees the row in a pull and downloads, hash and signature checked, the blobs it should keep (see [Which
files a device keeps](#which-files-a-device-keeps)).

**Clean-up.** Mutators never touch the blobs. After a push that can leave blobs unused (`addImage`,
`purgeImage`, `purgeExpiredTrash`, and for audio, video and slide decks their adds, `purgeAudio`, `purgeVideo`,
and a slideshow made, changed or purged), not after every edit, the server removes the blobs nothing names (`ORPHAN_BLOBS_SQL`),
and a device does the same in `syncMedia`, but only for blobs older than an hour (`ORPHAN_GRACE_MS`), so a
blob uploaded just before its `addImage` arrives is never taken away. Uploading a blob the server has already
starts its hour over, and a device uploads a waiting add's blobs again once half an hour has passed, so an add
that waits longer than the hour (a laptop asleep) still finds them. A device also keeps what a queued
`addImage` names. A blob shared by two images stays until both are gone. The server's clean-up runs in the
organisation's queue, as every write does; it is rare enough that this is not worth the race of running it
outside.

**In the app.** Bilder (everyone may see and import: User, Admin and Superadmin, as spec 05): a grid of
thumbnails, newest first, import by button or by dropping files on the page, "Importerar i av n...", failures
listed with their reason, search by file name, "⋯" moves to the trash without confirmation. Bilder, Videor, Bildspel and Överlägg (Lars, 2026-11-27), and the add dialog's
Bild, Video and Bildspel, show as a list, a grid or one large picture per row (`ui/ViewPicker.tsx`), each view's
choice kept per device. The trash holds
images with songs and presentations (30 days; "Töm" and the lazy purge include them). A picture goes into a
presentation from the add dialog's third tab (Ctrl/⌘+3) and is one slide, the picture contained within the
stage over the theme's media background. Like a song it is a reference by id: a trashed picture still shows
(MEDIA-R8), a purged one leaves an item marked "Bilden finns inte längre". The output reads the bytes through
the operator window's database, like everything else, so it works without OPFS.

An item looked at (`ui/QuickLook.tsx`, as Quick Look on a Mac): the picture, video or sound as large as the window
lets it, ← → and the arrows under it to the one before and after. On a touch screen, as Photos (`ui/lookGestures.ts`,
Lars 2026-11-05): a swipe sideways goes to the one before or after, the item following the finger and giving at
either end; two fingers pinch a picture larger (up to four times) round the point between them, a double tap zooms
it in there or back out, and one finger moves a zoomed picture, the sheet not pulled down meanwhile. A trackpad's
pinch zooms too. Tested in `e2e/quick-look.spec.ts`.

## Editing a picture

A library picture is edited from its menu (Redigera, in Bilder and in Quick Look), as Photos' crop view on an
iPhone (`pages/image-editor/ImageEditor.tsx`, MEDIA-R19): the whole picture with the crop's frame over it (corners
to drag, the frame to move, the outside dimmed, a grid of thirds), Räta upp (a slider, ±45°, double-clicked back to
0), turned a quarter to the left, Spegla, and the formats Fritt, 16:9, Original, 4:3 and Kvadrat as a row; Återställ
starts again from the original, Avbryt or Escape leaves it as it was, Klar saves. A held Jämför, a finger held still
on the picture or a held M shows the original, ORIGINAL in white in the bar while it does.

The edit is data (`images.edit`, `ImageEdit` in core): the original's blobs and size are kept on the row at the
first edit (`original_full_hash` …), each edit is drawn from them again (`media/imageEdit.ts`, `renderEditedImage`)
at the stored sizes, and `editImage` sets the row's own blobs to the edit's, which everything shows. Återgå till
original (the menu, asked first) is `revertImage`: the row's blobs are the original's again, and the edit's blobs
go with the clean-up. An edit made offline uploads its blobs before it is pushed, as an import does. The original
is the imported picture (at most 1920 × 1080), not the camera's file. Tested in `e2e/image-edit.spec.ts`,
`apps/server/test/image-edit.test.ts` and `apps/web/test/imageEdit.test.ts`.

## Audio

An audio file is a synced row in `audios` (file name, type, hash, size, `created_at`, `deleted_at`)
and one blob, stored byte for byte as it was picked (MEDIA-R5), through the same storage, upload
and clean-up as pictures. The server takes a blob it recognises by its first bytes as MP3, WAV, Ogg, MP4/M4A or
WebM, up to 20 MiB, and serves it with that type; a picture stays limited to 10 MiB. A device fetches an audio
file as it does a full picture: for a presentation it presents or keeps offline (see [Which files a device keeps](#which-files-a-device-keeps)). Ljud
(`/admin/audios`) lists the files, with import, drop, search and the trash; there is no playback there (spec 05).
An audio item has one slide, the theme's background with nothing on it (`audioSlide`); in the editor it shows a
player for the file. The server's CSP now allows `blob:`
for media, which the player needs. One file per item: spec 03's item with several audio files is not built.

**Live** (spec 04 §1b, `apps/web/src/live/audio.ts`). The presenting window has one audio engine: the item it
plays is the session's audio. Its slide shown plays it from its start, and any other slide shown stops it; Släck
pauses it, the slide shown again plays on (Lars, 2026-11-06: audio alone, as a video; `AudioEngine.show`,
`followAudio` in `live/owner.ts`). It plays on whatever page is open, until another slide is shown or the presentation ends. Its controls lie on the live picture
(`pages/live/MediaControls.tsx`): play and pause, a seek bar (muted while it moves, until 150 ms after), the time, and Tona ut (5 s, ease-out
cubic, then pause, rewind and the volume back). Audio plays only on the presenting computer. The owner reports
its audio with its live state; a controller sees a mirror, its position carried on from when the report arrived,
and its buttons are commands relayed to the owner like the slide commands. **Starting sound from a controller:**
the desktop app allows sound without a click (`autoplayPolicy`). A browser does not until the user has done
something on the page, and Safari only on an element that has played after such a gesture, so the engine plays
a moment of silence at the operator's first click or key. The e2e shows a controller starting the sound first in
the desktop app; the browser case, Safari above all, is not tested.

## Video

A video (TODO.md "Video, and which files a device fetches") is a synced row in `videos` (file name, type, codec,
hash, size, length in milliseconds, width, height, the hashes of its still's two pictures, `created_at`,
`deleted_at`; organisation schema 13) and one blob, the file byte for byte as it was picked: MP4 or MOV with H.264
or HEVC, at most 2 GiB, never converted. Its still, taken at 1 s or a tenth of the length, whichever is earlier (`stillTime`, Lars 2026-10-31), is stored as a picture is, in both sizes
(`still` fits 1920×1080, `thumb` 400×225). A video item (`type` 'video', `sourceId` the video) has one slide, a
`media` slide whose picture is the still and which carries the video (`videoSlide` in core). Everyone may import,
trash and add videos (`ViewVideos`, `ManageVideos`, as for audio); at most 500, the trash not counted. The trash
holds them with the rest ("Videor"), and the clean-up takes all three blobs once nothing names them.

**What a file is** (`packages/core/src/video.ts`). The import and the server read the same boxes, a range at a
time: the `ftyp` box at the start (brand `qt  ` is MOV, anything else MP4), then the top-level boxes a header at a
time to find `moov`, which may be at either end, and in it the first video track's sample entry (`avc1`/`avc3` is
H.264, `hvc1`/`hev1` HEVC). Anything else is refused: the page names the codec and says to export as MP4 (H.264).
At most 64 top-level boxes are walked (a real file has four or five), so a file of millions of tiny boxes is refused
as having no `moov` rather than read a header at a time.

**The import** (`apps/web/src/media/video.ts`, Video in +'s menu, spec 03 2f). The page checks the type
(the browser's, else the extension), size and name; reads the codec; loads the file once in a `<video>` from an
object URL for its length, size and the still (a device that cannot decode it, HEVC on Linux, is refused: it could
not make the still); hashes it with core's SHA-256 in steps, 8 MiB at a time (`Sha256`, no Web Crypto, as
`crypto.subtle.digest` takes only a whole buffer); then uploads it in parts and records it: the worker keeps the
still's blobs as a picture's, records the video's blob without bytes, and queues `addVideo`, whose still goes up
before it is pushed (`MediaUploads`). The video is never kept on the device, so importing one needs the server; an
upload that cannot reach it waits and goes on by itself.

**The upload in parts** (`apps/server/src/video-routes.ts`, all under ManageVideos):
`POST /api/media/{hash}/upload` with the size starts one, or says where one stands (`received`, always whole
parts) or that the server has the video (`done`); `PUT /api/media/{hash}/upload/{n}` takes part n, 8 MiB but the
last; `POST /api/media/{hash}/upload/finish` checks the hash, makes the object, reads its codec from it and only
then records it in `media_blobs`. The upload is known by the video's hash, in a server-only table of the
organisation (`media_uploads`), with the running SHA-256 of the parts so far, so the server never reads the file
back to check it. A part again is answered with where the upload stands, one out of order is refused (409), and
the first part must start with `ftyp` (the signature, not the claimed type, MEDIA-A6). In storage it is R2's
multipart upload on Workers, and on Node a file beside the key, written at each part's offset and renamed when
finished (`MediaStorage.startUpload`, `putPart`, `finishUpload`, `abortUpload`). A part is claimed before it is
written, and the same part again meanwhile is answered 409 `part-in-progress`, which the page takes as any 409: it
asks where the upload stands and goes on (two writes at one offset would leave the last one's bytes on disk while
the first one's counted in the hash; the claim is in memory, as an organisation's requests reach one process, and
let go after two minutes if its request died). An upload left for six days is given up (R2 drops unfinished ones
after seven), swept when an upload starts and when a part arrives. An organisation holds at most 10 unfinished
uploads and 10 GiB declared in all; one more is refused (409 `too-many-uploads`, which the page shows as a refusal)
until one is finished or given up. The page (`uploadVideo`) asks where the server is, sends the parts
after that, and on a network error or a 5xx waits 1, 2, 5, 10, then 30 s and asks again, for as long as the page
is open; a page that was closed starts over by picking the same file, which hashes to the same name and goes on
from the last part. The phone keeps no copy to go on from.

**Streaming.** `GET /api/media/{hash}` of a video streams it with HTTP Range (206 and `Content-Range`, 416 past
the end), never read into memory on the server (`MediaStorage.read` with a range: a file stream on Node, R2's
ranged get), with `Cache-Control: no-store`. A `<video src>` cannot send the session's header, so a signed-in page
asks `POST /api/media/{hash}/play` for a URL, `/api/play/{token}/{hash}`: a token good for six hours that names one
blob of the caller's organisation, kept hashed in the global tables (`play_tokens`, global schema 7) so the Worker
finds the organisation from it; the desktop host's pairing guard lets it through, as the token is the credential.
The editor's player (`VideoPreview`) loads nothing until played (`preload="none"`) and keeps nothing; the operator
window, the output window and a paired screen stream the same way. `fetchMedia` and `blobUrl` are never used for a
video.

**A hidden presenting tab.** Safari on an iPad pauses a video in a tab that is not in front, and the output window
opened from it is a tab in front of it. The engine then reports the video as playing on from where Safari paused it,
so the output plays it on, muted; once the tab shows again its video goes on from where it should be (Lars,
2026-11-06; `VideoEngine` in `live/video.ts`, tested in `apps/web/test/video.test.ts`). Its sound is the hidden tab's,
so none is heard meanwhile.

**Files.** A device fetches a video's thumbnail always (with the pictures'), and its still with a presentation's
pictures, ahead or on demand as for pictures; never the video. "Alla bilder och ljud finns på den här enheten"
counts the still. On the desktop host the video is on the server's disk once, and `no-store` keeps Chromium's HTTP
cache in Electron's profile from keeping a second copy (that `immutable` would have done so for video was not
measured; `no-store` rules it out).

## A song's material

Sheet music, recordings and links on a song, for the band (spec 02 "Song material", Lars 2026-11-01): the
`song_materials` rows sync; a PDF or an audio file is one blob, uploaded before its `addSongFile` is pushed, as an
audio file's is (`apps/web/src/db/mediaAdds.ts`, `MediaUploads`). The server takes a PDF by its `%PDF-` header
(`isPdf`, `sniffMedia`), up to 20 MiB, and serves it with `Content-Disposition: attachment` and
`Content-Security-Policy: sandbox`, so a browser sent to its address downloads it and nothing in it runs. No device
fetches a song's file by itself: opening it does (`openMedia` in the worker: this device's copy, else the server's,
checked against its hash and kept as cache within the budget). A host's own window reads the server's. The viewer
(`pages/song-materials/MaterialViewer.tsx`) draws a PDF with pdf.js, loaded on first use as for slide decks.
Tested in `apps/server/test/song-materials.test.ts` and `e2e/song-materials.spec.ts`. Not done: a song's files are
not kept offline with a presentation, and a photo of a sheet is not taken (it would be fitted to 1920×1080; save it as
a PDF first).

## Slide decks

A PDF is a slideshow of the library ([custom-slides.md](custom-slides.md#pdfs)): each page a WebP picture
fitting 1920×1080 and its thumbnail fitting 400×225, rendered once at import and stored as media blobs like a
library picture, is the picture of a slideshow's page. `SLIDE_PAGES_SQL` lists the PDF pages of the slideshows a
presentation's items name, for the files a device keeps and which pictures an output may serve.

The import (Lägg till's Bildspel, `SlidesTab.tsx`, and Inställningar → Bildspel) takes only a PDF, up to 50 MB
and 100 pages; a `.pptx` or `.ppt` is refused with how to save it as PDF. `media/slides.ts` renders each page
with pdf.js, loaded only when an import starts and cached by the service worker like the rest of the build,
so import works offline: drawn at the scale that fits 1920×1080 (a 960×540-point slide at twice its size),
then shrunk to the thumbnail. Pages are WebP, or JPEG on a browser whose canvas cannot encode WebP
(Safari), as a picture is. The database worker keeps the blobs and runs the slideshow's mutator (`addSlides` in
`db/mediaAdds.ts`). pdf.js is given no font or wasm files: a PDF that leaves out its fonts is drawn with the
system's, and a page with a JPEG 2000 picture may lose it; PowerPoint, Keynote and Google Slides embed their
fonts and do not use JPEG 2000.

## Which files a device keeps

Every device has every row, but not every file (`syncMedia`, `MediaPolicy` and `keptPresentations` in
`packages/sync/src/client/media.ts`; TODO.md "Video, and which files a device fetches", Lars 2026-10-31). Every
client does the same; no machine is set apart.

**Always:** every picture's and video's thumbnail, which is small and what the library, the pickers and the tiles
show. **Looking around fetches nothing heavier:** opening a presentation, the editor and remote control show a
picture's thumbnail where its full picture is not on the device (`SlideView`), and the editor's player of a video
streams it when played and keeps nothing. **Seeing a picture large fetches it:** Quick Look and the large view of Bilder and
of the add dialog's picture tab show the full picture (`usePictureUrl` in `db/react.tsx`), fetched through `openMedia`
when the device lacks it and kept as cache, its thumbnail meanwhile; the large view fetches a picture only once it is
within a screen of view, so a long list does not fetch every one (Lars, 2026-11-06; `e2e/milestone5.spec.ts`). **An audio
item selected in the editor fetches its file** the same way, and a video item its still: before 2026-11-08 the player
waited for a file only a presented or kept presentation brings, and said "Ljudfilen hämtas..." for ever on a device
that had not imported it (`e2e/audio.spec.ts`).

**Presenting:** Starta presentation fetches that presentation's files at once, quietly: its full pictures, its
audio, its videos' stills, its slideshows' PDF pages (both sizes) and pictures, and every overlay's pictures (any can be switched on).
Never a video: it streams, and its start buffers when the item before it goes live. What presenting fetched stays
afterwards as cache.

**Kept offline**, on a device that keeps its data (OPFS in a browser, the desktop app): every file of the
presentation, whatever its date, its videos whole too, including what is added to it later. It is a choice the device
makes for each presentation by Spara på den här enheten in its info sheet (Lars, 2026-11-29: no longer a line at the
foot of its left column): a switch, a cloud as the row's icon whatever the switch says, and under it what keeping
does, how far it has come or "Allt finns på enheten". Its icon says the same in grey, as Apple's iCloud does: a cloud
with an arrow down, a ring that fills while its files come, a cloud with a tick once all is here (Lars, 2026-12-19:
a sky check beside the switch and the line said it a third time, and a cloud with an arrow beside "Allt finns" said
the opposite). The start page's list and the presentation's menu
have no Spara offline (Lars, 2026-11-02) (`ui/KeepOffline.tsx`, `presentation-editor/OfflineStatus.tsx`;
the local table `pinned_presentations`), or for every presentation dated from today to seven days ahead with "Spara
kommande presentationer offline" under Mina inställningar ("Presentationer de närmaste sju dagarna hämtas till den
här enheten, även video.", off at first, kept in the browser as the theme is). Once a date has passed, its files are
cache. A page plays a kept video from this device's own file ("Videos kept whole" below), so it plays offline. A device that keeps nothing between reloads shows the
icon faded and says why; a desktop host's own window shows none.

**The cache** is every file nothing wants now (not a thumbnail, not waiting to be uploaded, not needed by the
presentation presented here or one kept offline). It is kept within a limit, 2 GiB until changed (MEDIA-R14), the
oldest dropped first, videos too. What is kept offline is outside the limit and is never dropped on its own.

**Lagring på den här enheten** under Mina inställningar (`pages/Storage.tsx`, `storageReport`): how much the app's
files use here; Sparat offline, each presentation kept offline with its date and size and "Sluta spara" for one kept
by hand; Cache, its size, the limit as a menu of fixed sizes (512 MB to 100 GB, 2 GB marked standard; Lars, 2026-11-01) up to the free room on the disk (desktop app,
`fs.statfs`) or what the browser grants (`navigator.storage.estimate()`), and "Rensa cache", which never drops a
file waiting to be uploaded, one the presentation shown now needs, or a thumbnail. A file is counted once however
many presentations use it. On a desktop host's own window it says the files are the server's.

While this window presents, the side menu says, to screen readers, whether everything is on the device ("Alla
bilder och ljud finns på den här enheten"), and, offline, shows how many files are missing and cannot be fetched.
"Today" is this device's own calendar day. Object URLs of pictures and sounds are let go 30 s after nothing shows
or plays them (`holdBlobUrl` in `db/queries.ts`).

### Videos kept whole

A video kept whole is a file in the browser's private storage (OPFS), fetched with Range from where it stopped and
checked against its hash (`db/videoFiles.ts`), and recorded in the local table `video_files`. Each account and
organisation has a folder of its own beside its database, `gp-<account>-<organisation>.videos/{hash}`, and cleans up
only there (issue 161: the one folder they shared, `videos`, was cleaned by whoever was in the app last). The same video
kept by two of them is there twice.

**What the table says is checked against the files** when the database opens, before the page shows anything, and at
each run: a video whose file is gone is not whole, so "Allt finns på enheten" is not said, and it is fetched again. A folder that cannot be read just then is not taken
for gone: nothing is changed, moved or deleted, and the next run looks again.

**A video in a player stays where it is.** A file dropped or moved under a player plays what has been read and then
stands still. So whatever plays a video holds it with a Web Lock (`holdVideo` in `db/videoFolders.ts`), in whichever
window it is, and the worker leaves a held file to its next run. The presenting window and the output hold the video
shown and the next one; they let go when the presentation ends.

**The videos from the folder shared before** are moved at the first run after the update (`db/sharedVideos.ts`), with
nothing fetched again. Every database on the device is asked which videos it names in `video_files`:

- A video one of them names is moved to its folder; one that several name is copied to all but the last. That is for
  every account at once, signed in or not.
- A video none of them names is deleted: nothing can find it. A database from before videos were kept, or one that is
  damaged, names none.
- If one of the databases cannot be read now, because another window holds it, nothing is moved or deleted; the next
  run tries again.

The folder goes when it is empty. Until then a file in it counts as here and plays from there, so the move can stop
anywhere: the app closes, the disk has too little room for a copy (tried again at the next start), or another tab has
the move. Nothing is moved while this window presents or a tab still runs the build from before, as that one holds
nothing it plays.

## The host's own window

The desktop host's own window (`hostWindow` in the worker's session) keeps its database in memory and no
files: the server beside it, on the same machine, holds every row, picture, audio file and Bible text, so a
copy in the window would be the same data twice on one disk (decided with Lars 2026-10-29). On start it pulls
everything before the first page shows (about 0.7 s for 3 000 songs and 50 presentations, see
[Performance](performance.md)); a picture, an audio file or a Bible text is fetched from the server when a
page needs it and held in that window only (`fetchMedia`, `fetchBibleText`). What it uploads (an import) is
kept until the server has it. It shows no "Data sparas bara i minnet" warning, no offline icons and no "Spara
kommande presentationer offline"; Lagring på den här enheten says the files are the server's. A desktop paired to another host is not a host and
keeps its copy on disk, as a browser does.
