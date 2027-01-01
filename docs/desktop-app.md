# The desktop app's packages

The desktop app packaged as D32 decides (ADR 0007): electron-builder, a `.dmg` to install and a `.zip` for the
updater on macOS, an NSIS installer on Windows and an AppImage on Linux. Version 2.0.0-beta.2 (Lars, 2026-10-31: the
rewrite ships as 2.0), app id `com.gospelpresenter.desktop` (the phone app's is `com.gospelpresenter.app`, a separate
app).

**Making them.** From the repository's root:

```sh
pnpm --filter @gp/desktop release                 # this system's packages, in apps/desktop/release/
pnpm --filter @gp/desktop release -- --dir        # the .app (or folder) alone, no installer: quicker to try
```

`apps/desktop/release.mjs` builds through turbo with `GP_COMMIT` (the sign-in page's version) and `GP_RELEASE=1` (a
main process that refuses a fake Google, `build.mjs`), both part of turbo's hash so a release build is never taken for
a development one; then it runs electron-builder with `apps/desktop/electron-builder.yml`. On a Mac it makes both
arm64 and x64, about 130 MB each. Only `dist/main.mjs` and `dist/preload.cjs` go into `app.asar`, everything bundled;
the web app goes beside it in `Resources/web/dist`, where the main process looks (`../../web/dist` from `dist/`).

**Releases.** A pushed tag `v…`, the version in `apps/desktop/package.json` (`v2.0.0-beta.1`), builds the packages
in GitHub Actions (`.github/workflows/desktop-release.yml`, as 1.x did; Lars, 2026-11-26) into a draft release, each
on its own system: macOS arm64 and x64 (`.dmg`), Windows (NSIS `.exe`), Linux (AppImage, `.deb`, `.rpm`, `.pacman`,
the native three under the package name `gospel-presenter`). A version with a dash is a pre-release. The draft is
published by hand. The server and web app have tags of their own, `web-v…` (`web-release.yml`): the Docker image
gets the version's tag and a draft release says how to pull it; Cloudflare is deployed by hand
([cloudflare.md](cloudflare.md)).

**Google in a package.** A desktop host signs in with Google and passkeys alike, as the web does (Lars, 2026-11-26).
A release carries its own Google client, built in by `build.mjs` from the repository's secrets `GP_GOOGLE_CLIENT_ID`
and `GP_GOOGLE_CLIENT_SECRET` (the workflow refuses to build without them); `GP_GOOGLE_CLIENT_ID` and
`GP_GOOGLE_CLIENT_SECRET` in the environment still win. That client is of Google's type "Desktop app", a client of
its own beside the web's, never the web's: an installed app holds nothing secret, and Google does not treat a desktop
client's secret as one. The sign-in is protected by PKCE (`google.ts`) and by its redirect to loopback,
`http://127.0.0.1:47800/api/auth/google/callback`, which a desktop client allows. Someone who took the client from a
package could show Google's consent screen in Gospel Presenter's name, for name and e-mail only; the web's client is
untouched.

**What a package holds.** The callback scheme `gospelpresenter`, registered by the package itself (Info.plist on a
Mac, the installer elsewhere), so the system browser can hand back a sign-in. The icon,
`apps/desktop/build/icon.png`: the logo on a white plate with rounded corners in Apple's 824-of-1024 grid, made from
the current app's 1024 px favicon. A packaged app keeps its data in the system's place for it (on a Mac
`~/Library/Application Support/Gospel Presenter`), or `GP_DATA_DIR`. What is for development only, a packaged app
ignores (`app.isPackaged`): a fake Google (`GP_GOOGLE_TEST_ISSUER`), and since 2026-12-05 pairing without a code
(`GP_DEV_PAIR`, [sign-in-and-pairing.md](sign-in-and-pairing.md)).

**Signing.** macOS: ad-hoc only, no Developer ID and no notarization (D32). A downloaded copy is blocked at its first
start; the user allows it under System Settings → Privacy & Security → "Open Anyway". Windows: not signed, so
SmartScreen warns. A copy built on this computer carries no quarantine and starts at once.

**Tried** (2026-11-03, on an Apple Silicon Mac): the arm64 `.app` starts from a fresh data folder, is the host on
127.0.0.1:47800, serves the web app with this commit as its version, and its signature verifies
(`codesign --verify --deep --strict`). Not tried: the x64 build on an Intel Mac, the `.dmg` installed from a download,
signing in through the system browser with the packaged scheme, and the Windows and Linux packages, which are not
built on a Mac.

**Updates** (Lars, 2026-12-13; spec 06 DESK-R12–R15). electron-updater reads this repository's published GitHub
releases (`apps/desktop/src/updates.ts`): 2 minutes after the start, then every 6 hours. Windows and an AppImage
download a newer version quietly and install it as the app quits; the bar shows "Starta om för att uppdatera" to do it
now. A Mac cannot, as Squirrel.Mac refuses an app without a Developer ID, and Lars does not pay Apple for one; a deb,
rpm or pacman package would ask for the computer's password. Those only check, and the bar shows "Ny version", a link
to the release (`update-mode.ts`). Neither shows while this window presents, nor on the host while any device presents
through it (a restart would close their connections); the main process refuses to restart with an output open, or
on the host while its server has a live session (`RunningServer.presenting`). A beta finds betas, a stable version stable ones. The release workflow uploads the feed files
(`latest*.yml`, `beta*.yml`) and the Windows blockmap with the packages; a draft is not seen until it is published.
A development build never checks.

**Closing** (issue 150; spec 06 DESK-R18). A change is first only in the page (a field waits 500 ms after the last key),
then in the page's database worker, and about 10 ms later where it is safe: on the server's disk from a host's window,
whose database is in memory; in the device's own file (OPFS) from a client of a server and a browser tab, and from
there to the server when it answers. The page and its worker end together, and nothing in a page can hold that back: a
window closed just after the last key lost the change in every one of these. So the main process holds back `close` and
`before-quit`, as [Electron lets it](https://www.electronjs.org/docs/latest/api/browser-window#event-close), and asks
the page to save (`save-now`; `apps/desktop/src/closing.ts`). The page writes its fields, waits for the worker and, with
the database in memory, for the server (`apps/web/src/leaving.ts`), and answers; with nothing to save that takes some
milliseconds. Not answered in 3 s, the window is destroyed, which a hanging page cannot stop. Answered "not saved", the
app asks; not while the computer is being turned off (`powerMonitor`'s `shutdown`), when it closes as before. Outputs
stay until the page has answered. "Starta om för att uppdatera" saves the same way before it restarts; a kiosk is not
asked, as nothing is typed there. The app's own reloads wait too, and ask in the page (`okToLeave`) when something could
not be saved: before the session is changed, as a browser's question came after it and the one who stayed then had the
other organisation's session under the old page. Signing out asks so in a browser only; the desktop app saves for up to
2 s and signs out, and what a host's window could not save is then lost (issue 160). A browser closing a page waits for
nothing, so there its own question (`beforeunload`) shows while something is unsaved: for half a second after the last
key, while a name typed in an event's field is not added, or as long as a browser without a file of its own cannot reach
the server. iPhones and iPads never show it; there the page saves as it goes out of
sight. Windows tells an app nothing it can wait on when it is turned off, so there the last half second can still be
lost. Tested in `apps/desktop/e2e/closing.spec.ts`, `leaving.spec.ts` beside it and `apps/web/test/leaving.test.ts`; the question itself is
stood in for, and Alt+F4 on Windows, which gives the same `close`, is not tried.

**Not done yet.** "2.0" in the version the app shows (today the commit alone). Updating has not run end to end: it
needs two published releases with the feed. The Windows and Linux packages are built only in GitHub Actions and not tried on those
systems; the AppImage runs without `--no-sandbox`, which 1.x's needed on some distributions.
