// Roles and permissions (spec 01 "Role and permission"). Permissions follow
// from the role only. Only the permissions something checks are listed.

/**
 * The role a caller acts with: their membership's (`MemberRole`), or `superAdmin` while a Superadmin has
 * superadminläge on (docs/accounts-and-roles.md), or `kiosk` for a kiosk's token, which is no member (PERM-R11), or
 * `guest` for a guest's token at a kiosk (PERM-R12), which has no permission at all.
 */
export type Role = 'user' | 'admin' | 'superAdmin' | 'kiosk' | 'guest';

/** The roles a membership can have. */
export type MemberRole = Exclude<Role, 'superAdmin' | 'kiosk' | 'guest'>;

export type Permission =
  | 'ViewPresentations'
  | 'ManagePresentations'
  /** Owning a live session and recording a song shown for the CCLI report: every member's, and a kiosk's (PERM-R11). */
  | 'Present'
  | 'ViewSongs'
  | 'ManageSongs'
  | 'ViewTemplates'
  | 'ManageTemplates'
  | 'ViewBibles'
  | 'ManageBibles'
  | 'ViewThemes'
  | 'ManageThemes'
  | 'ViewImages'
  | 'ManageImages'
  | 'ViewAudios'
  | 'ManageAudios'
  | 'ViewVideos'
  | 'ManageVideos'
  | 'ViewOverlays'
  | 'ManageOverlays'
  | 'ViewEvents'
  | 'ManageEvents'
  | 'ManageRentals'
  | 'ViewUsers'
  | 'ManageUsers'
  | 'ManageRemoteDisplays'
  | 'ManageOrganizationSettings'
  | 'ViewCcliReport'
  | 'ManageCcliReport'
  | 'ManageOrganizations';

const everyone: Permission[] = ['ViewPresentations', 'ManagePresentations', 'Present', 'ViewTemplates', 'ViewSongs', 'ManageSongs', 'ViewBibles', 'ViewThemes', 'ViewImages', 'ManageImages', 'ViewAudios', 'ManageAudios', 'ViewVideos', 'ManageVideos', 'ViewOverlays', 'ManageOverlays', 'ViewEvents', 'ManageEvents'];
/**
 * Importing and deleting Bibles, and making and editing templates, is for admins (D24); everyone uses them.
 * The organisation's settings (remote control, CCLI collection) and the CCLI report are for admins too (SONG-R4, 02 Q11),
 * and so are rentals while that experiment is on (docs/planning.md, "Rentals"; Lars, 2026-11-30).
 */
const admin: Permission[] = [
  ...everyone,
  'ManageTemplates',
  'ManageRentals',
  'ManageBibles',
  'ManageThemes',
  'ViewUsers',
  'ManageUsers',
  'ManageRemoteDisplays',
  'ManageOrganizationSettings',
  'ViewCcliReport',
  'ManageCcliReport',
];

const grants: Record<Role, ReadonlySet<Permission>> = {
  user: new Set(everyone),
  admin: new Set(admin),
  superAdmin: new Set([...admin, 'ManageOrganizations']),
  // What presenting reads, and presenting itself; nothing it could change (PERM-R11).
  kiosk: new Set(['ViewPresentations', 'ViewSongs', 'ViewBibles', 'ViewThemes', 'ViewImages', 'ViewAudios', 'ViewVideos', 'ViewOverlays', 'ViewEvents', 'Present']),
  // Nothing: what a guest reads is its own pull's rows, and what it sends the live hub checks itself (PERM-R12).
  guest: new Set(),
};

/** The one mutator a kiosk may run (PERM-R11): the window that presents records a song shown (SONG-R51). */
const KIOSK_MUTATORS: ReadonlySet<string> = new Set(['recordCcliUse']);

/**
 * Whether `role` may run the mutator `name` at all, before the mutator checks its own permission: a kiosk only the
 * one it needs to present, so no mutator that forgets a check lets it change anything (PERM-R11); a guest none (PERM-R12).
 */
export function mayRun(role: Role, name: string): boolean {
  return role === 'kiosk' ? KIOSK_MUTATORS.has(name) : role !== 'guest';
}

/**
 * The permission policy: a pure function, used by mutators on both ends, by
 * the server's API and by the UI. An unknown role has no permissions.
 */
export function can(role: Role, permission: Permission): boolean {
  return Object.hasOwn(grants, role) && grants[role].has(permission);
}
