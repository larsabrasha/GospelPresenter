// What the desktop app's preload gives a page (apps/desktop/src/preload.ts). Absent in a browser.
interface Window {
  gpDesktop?: {
    /** Opens the output on a display (its id) or in a window of its own ('window'), or brings it forward. */
    openOutput(target: string): void;
    /** Closes the output on `target`, or every output with none. */
    closeOutput(target?: string): void;
    /** Where an output is open now. */
    outputsOpen(): Promise<string[]>;
    /** Called whenever an output opens or closes, however it closed, with where they are open. Returns an unsubscribe. */
    onOutputsChanged(cb: (open: string[]) => void): () => void;
    /** Every display the main window does not stand on, named by the operating system. */
    outputDisplays(): Promise<{ id: string; name: string }[]>;
    /** Called with a display's name when the main window was moved onto it and its output closed. Returns an unsubscribe. */
    onOutputClosedHere(cb: (name: string) => void): () => void;
    /** Called when a display comes or goes, or the main window moves to another. Returns an unsubscribe. */
    onDisplaysChanged(cb: () => void): () => void;
    /** The window's title bar is hidden on a Mac: the page's bar holds the window's buttons and moves the window. */
    macFrame?: boolean;
    /** A choice in the menu bar the page has no key for (Inställningar…). Returns an unsubscribe. */
    onMenu?(cb: (command: string) => void): () => void;
    /**
     * Called before the window closes, which waits a few seconds for the answer: whether everything is saved
     * (leaving.ts). One per page. Absent before this version.
     */
    onSaveNow?(cb: () => Promise<boolean>): void;
    /** This app runs the host (the embedded server), rather than being a client of another machine's server. */
    isHost: boolean;
    /** Our cloud's address, which the first start offers first. Absent before this version. */
    cloud?: string;
    /**
     * From the host's own page: makes the app a client of the server typed (`app.gospelpresenter.com`, a LAN host's
     * address), kept for the next start, the window going there. Refused unless it is a server's address that answers.
     * 'presenting' while an output is open here or a device presents through this computer, unless `end`: the outputs
     * close with the change (useServerChange.ts).
     */
    connectServer?(typed: string, end?: boolean): Promise<'ok' | 'invalid' | 'unreachable' | 'refused' | 'presenting'>;
    /** From a server's sign-in page: back to this machine as the host ("Annan server…"), its start at `hash`; 'presenting' as above. */
    leaveServer?(hash?: string, end?: boolean): Promise<boolean | 'presenting'>;
    /** The environment (`GP_SERVER`) decides the server: no page offers to change it. */
    serverFixed?: boolean;
    /**
     * Draws a PowerPoint deck's pages on this computer (crates/gp-pptx), whichever server the app uses: every slide at
     * every click, a JPEG and a thumbnail each. `unavailable` without the program. Absent before this version.
     */
    drawPptx?(deck: Uint8Array): Promise<{ charts: boolean; pages: { full: Uint8Array; thumb: Uint8Array }[] } | 'invalid' | 'pages' | 'unavailable'>;
    /** This machine's name, for the server's device lists. */
    deviceName: string;
    /** Started in kiosk mode (`--kiosk`, docs/kiosk.md): the window is the kiosk's one screen. Absent before this version. */
    kiosk?: boolean;
    /** The e2e tests' wait before a free kiosk installs a downloaded version (useKioskUpdate); absent otherwise. */
    kioskUpdateWaitMs?: number;
    /** Starta om (LIVE-R59): the kiosk's app quits and starts again. Only in kiosk mode. */
    restartKiosk?(): void;
    /** The window as it shows now, as a JPEG data URL ("Rapportera fel", docs/bug-reports.md). Absent before this version. */
    capturePage?(): Promise<string | null>;
    /** The host's first-run setup token, while setup is pending on this machine's own server. */
    setupToken(): Promise<string | null>;
    /** Addresses other devices on the LAN can open, when the host listens there. */
    lanUrls(): Promise<string[]>;
    /** Whether this computer lets the church's phones and screens in on the network (Enheter i nätverket). Absent before this version. */
    lan?(): Promise<boolean>;
    /** Lets them in, or only this computer; kept for the next start. Answers the addresses they open. */
    setLan?(on: boolean): Promise<string[]>;
    /** The size and free room of the disk the app's data is on, in bytes (`fs.statfs`). */
    diskSpace(): Promise<{ total: number; free: number }>;
    /**
     * A newer version of the app (apps/desktop/src/updates.ts): downloaded and installed at the next start (`ready`),
     * or out to download by hand from `url` (`available`, a Mac and the Linux packages); null with none. Absent before
     * this version.
     */
    update?(): Promise<import('./appUpdate.ts').AppUpdate | null>;
    /** Called when a newer version is found or downloaded. Returns an unsubscribe. */
    onUpdate?(cb: (state: import('./appUpdate.ts').AppUpdate) => void): () => void;
    /** Quits and installs the downloaded version, the app starting again; false with none, or with an output open. */
    installUpdate?(): Promise<boolean>;
    /** The scheme this installation receives its sign-in on (spec 01 device sign-in, ADR 0005). */
    callbackScheme: string;
    /**
     * Opens a sign-in path of this window's server (`/api/app-login?…` or
     * `/api/auth/google/start?…`) in the system browser, and waits up to 5
     * minutes for the callback. False if the main process refused it.
     */
    openSignIn(path: string): Promise<boolean>;
    /** Called with the session token when the system browser hands it back. Returns an unsubscribe. */
    onSignInCallback(cb: (token: string) => void): () => void;
    /** Called when the system browser hands back that the Google account is not linked. Absent in a desktop app older than this. */
    onSignInEnded?(cb: (why: 'not-linked') => void): () => void;
  };
}
