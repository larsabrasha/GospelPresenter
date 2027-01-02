// The renderer's only door to the main process. contextIsolation and the
// sandbox are on, so this is all a page can reach.
import { contextBridge, ipcRenderer, webFrame } from 'electron';
import type { UpdateState } from './update-mode.ts';

/** The page's own saving (apps/web leaving.ts); a page without any (the sign-in, an output) has nothing to save. */
let saveNow: () => Promise<boolean> = async () => true;
// Before the window closes (closing.ts): every page answers, so only one that hangs makes the window wait its time out.
ipcRenderer.on('save-now', async () => ipcRenderer.send('save-now-done', await saveNow().catch(() => false)));

contextBridge.exposeInMainWorld('gpDesktop', {
  openOutput: (target: string) => ipcRenderer.send('open-output', target),
  closeOutput: (target?: string) => ipcRenderer.send('close-output', target),
  outputsOpen: () => ipcRenderer.invoke('outputs-open') as Promise<string[]>,
  onOutputsChanged(cb: (open: string[]) => void) {
    const on = (_e: unknown, open: unknown) => Array.isArray(open) && cb(open.filter((x): x is string => typeof x === 'string'));
    ipcRenderer.on('outputs-changed', on);
    return () => void ipcRenderer.off('outputs-changed', on);
  },
  outputDisplays: () => ipcRenderer.invoke('output-displays') as Promise<{ id: string; name: string }[]>,
  onOutputClosedHere(cb: (name: string) => void) {
    const on = (_e: unknown, name: unknown) => typeof name === 'string' && cb(name);
    ipcRenderer.on('output-closed-here', on);
    return () => void ipcRenderer.off('output-closed-here', on);
  },
  onDisplaysChanged(cb: () => void) {
    const on = () => cb();
    ipcRenderer.on('displays-changed', on);
    return () => void ipcRenderer.off('displays-changed', on);
  },
  isHost: Boolean(ipcRenderer.sendSync('is-host')),
  cloud: String(ipcRenderer.sendSync('cloud')),
  connectServer: (typed: string, end?: boolean) => ipcRenderer.invoke('connect-server', typed, end) as Promise<'ok' | 'invalid' | 'unreachable' | 'refused' | 'presenting'>,
  leaveServer: (hash?: string, end?: boolean) => ipcRenderer.invoke('leave-server', hash, end) as Promise<boolean | 'presenting'>,
  serverFixed: Boolean(ipcRenderer.sendSync('server-fixed')),
  drawPptx: (deck: Uint8Array) =>
    ipcRenderer.invoke('draw-pptx', deck) as Promise<{ charts: boolean; pages: { full: Uint8Array; thumb: Uint8Array }[] } | 'invalid' | 'pages' | 'unavailable'>,
  /** The window's title bar is hidden on a Mac: the page's bar holds the window's buttons and moves the window. */
  macFrame: process.platform === 'darwin',
  /** A choice in the menu bar the page has no key for (Inställningar…). */
  onMenu(cb: (command: string) => void) {
    const on = (_e: unknown, command: unknown) => {
      if (typeof command !== 'string') return;
      // Chromium opens a file picker (Ny in Bilder) only just after a key or a click in the page, and `true` counts as
      // one. The command never waits for it, nor fails with it: Rensa must black the screen whatever the page is doing.
      webFrame.executeJavaScript('0', true).catch(() => {});
      cb(command);
    };
    ipcRenderer.on('menu', on);
    return () => void ipcRenderer.off('menu', on);
  },
  onSaveNow(cb: () => Promise<boolean>) {
    saveNow = cb;
  },
  deviceName: String(ipcRenderer.sendSync('device-name')),
  kiosk: Boolean(ipcRenderer.sendSync('kiosk')),
  restartKiosk: () => ipcRenderer.send('kiosk-restart'),
  kioskUpdateWaitMs: Number(ipcRenderer.sendSync('kiosk-update-wait')) || undefined,
  capturePage: () => ipcRenderer.invoke('capture-page') as Promise<string | null>,
  setupToken: () => ipcRenderer.invoke('setup-token') as Promise<string | null>,
  lanUrls: () => ipcRenderer.invoke('lan-urls') as Promise<string[]>,
  lan: () => ipcRenderer.invoke('lan') as Promise<boolean>,
  setLan: (on: boolean) => ipcRenderer.invoke('set-lan', on) as Promise<string[]>,
  diskSpace: () => ipcRenderer.invoke('disk-space') as Promise<{ total: number; free: number }>,
  /** A newer version: downloaded and ready, or out to download by hand; null with none. */
  update: () => ipcRenderer.invoke('update-state') as Promise<UpdateState | null>,
  onUpdate(cb: (state: UpdateState) => void) {
    const on = (_e: unknown, state: UpdateState) => cb(state);
    ipcRenderer.on('update-changed', on);
    return () => void ipcRenderer.off('update-changed', on);
  },
  /** Quits and installs the downloaded version; false when there is none or an output is open. */
  installUpdate: () => ipcRenderer.invoke('install-update') as Promise<boolean>,
  callbackScheme: String(ipcRenderer.sendSync('callback-scheme')),
  openSignIn: (path: string) => ipcRenderer.invoke('open-sign-in', path) as Promise<boolean>,
  onSignInCallback(cb: (token: string) => void) {
    const on = (_e: unknown, token: unknown) => typeof token === 'string' && cb(token);
    ipcRenderer.on('sign-in-callback', on);
    return () => void ipcRenderer.off('sign-in-callback', on);
  },
  onSignInEnded(cb: (why: 'not-linked') => void) {
    const on = () => cb('not-linked');
    ipcRenderer.on('sign-in-not-linked', on);
    return () => void ipcRenderer.off('sign-in-not-linked', on);
  },
});
