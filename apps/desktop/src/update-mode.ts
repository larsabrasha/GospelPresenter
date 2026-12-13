// How this installation takes a newer version (docs/desktop-app.md, "Updates"; Lars, 2026-12-13). Windows (NSIS) and
// an AppImage replace themselves without a password: the update downloads quietly and is installed as the app quits.
// A Mac cannot, as Squirrel.Mac refuses an app without a Developer ID (D32, ad-hoc signed), and a deb, rpm or pacman
// package would ask for the computer's password, which nobody at a church's shared computer knows: those only say
// that a newer version is out, with a link to its release.

export type UpdateMode = 'install' | 'notify' | 'off';

/** What the page is told: a version downloaded and installed at the next start, or one out to download by hand. */
export interface UpdateState {
  kind: 'ready' | 'available';
  version: string;
  /** The version's release on GitHub, where its packages are. */
  url: string;
}

const RELEASES = 'https://github.com/larsabrasha/GospelPresenter/releases';

/** A development build has no feed and nothing to replace. */
export function updateMode(app: { packaged: boolean; platform: NodeJS.Platform; appImage: boolean }): UpdateMode {
  if (!app.packaged) return 'off';
  if (app.platform === 'win32') return 'install';
  if (app.platform === 'linux' && app.appImage) return 'install';
  return 'notify';
}

export function releaseUrl(version: string): string {
  return `${RELEASES}/tag/v${version}`;
}
