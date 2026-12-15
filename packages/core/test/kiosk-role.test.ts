import { describe, expect, it } from 'vitest';
import { can, mayRun, type Permission } from '@gp/core';

// PERM-R11: a kiosk's token reads what presenting needs, presents, and changes nothing.
describe('the kiosk role', () => {
  it('reads presentations, songs, Bibles, themes, pictures, audio, video, overlays and events', () => {
    const reads: Permission[] = ['ViewPresentations', 'ViewSongs', 'ViewBibles', 'ViewThemes', 'ViewImages', 'ViewAudios', 'ViewVideos', 'ViewOverlays', 'ViewEvents'];

    expect(reads.filter((p) => !can('kiosk', p))).toEqual([]);
  });

  it('presents', () => {
    expect(can('kiosk', 'Present')).toBe(true);
  });

  it('has no permission to manage anything', () => {
    const manages: Permission[] = ['ManagePresentations', 'ManageSongs', 'ManageImages', 'ManageEvents', 'ManageUsers', 'ManageRemoteDisplays', 'ManageOrganizationSettings'];

    expect(manages.filter((p) => can('kiosk', p))).toEqual([]);
  });

  it('runs only the mutator that records a song shown for the CCLI report', () => {
    expect([mayRun('kiosk', 'recordCcliUse'), mayRun('kiosk', 'createSong'), mayRun('kiosk', 'setCcliCollection')]).toEqual([true, false, false]);
  });

  it("leaves a member's mutators to their own permission checks", () => {
    expect([mayRun('user', 'createSong'), mayRun('admin', 'setCcliCollection')]).toEqual([true, true]);
  });

  it('lets every member present, as before the kiosk', () => {
    expect([can('user', 'Present'), can('admin', 'Present'), can('superAdmin', 'Present')]).toEqual([true, true, true]);
  });
});
