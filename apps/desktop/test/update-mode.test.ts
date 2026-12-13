import { describe, expect, it } from 'vitest';
import { releaseUrl, updateMode } from '../src/update-mode.ts';

describe('how an installation takes a newer version', () => {
  it('replaces itself on Windows', () => {
    expect(updateMode({ packaged: true, platform: 'win32', appImage: false })).toBe('install');
  });

  it('replaces itself as an AppImage', () => {
    expect(updateMode({ packaged: true, platform: 'linux', appImage: true })).toBe('install');
  });

  it('only tells on a Mac, which refuses an update without a Developer ID', () => {
    expect(updateMode({ packaged: true, platform: 'darwin', appImage: false })).toBe('notify');
  });

  it('only tells as a deb, rpm or pacman package, which would ask for a password', () => {
    expect(updateMode({ packaged: true, platform: 'linux', appImage: false })).toBe('notify');
  });

  it('never looks for one in a development build', () => {
    expect(updateMode({ packaged: false, platform: 'win32', appImage: false })).toBe('off');
  });

  it("links to the version's release, whose tag has a v", () => {
    expect(releaseUrl('2.0.0-beta.7')).toBe('https://github.com/larsabrasha/GospelPresenter/releases/tag/v2.0.0-beta.7');
  });
});
