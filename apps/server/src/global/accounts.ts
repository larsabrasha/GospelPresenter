// `Accounts`: the global tables' services, built in dependency order.
import { ACCOUNT_LIMITS, NEW_FEATURES, type KioskMe, type Me, type NewFeatureList, type NewFeatureName } from '@gp/core';
import type { Log } from '../server-log.ts';
import { BugReportService } from './bug-reports.ts';
import { CalendarFeedService } from './calendar-feeds.ts';
import { DebugService } from './debug.ts';
import { EmailService } from './emails.ts';
import { InvitationService } from './invitations.ts';
import { KioskService, type KioskCaller } from './kiosks.ts';
import { LegacyUserService } from './legacy-users.ts';
import { LoginService } from './logins.ts';
import { McpKeyService } from './mcp-keys.ts';
import { OAuthService } from './oauth.ts';
import { DesktopOwnerService } from './desktop-owner.ts';
import { MemberService } from './members.ts';
import { NewFeatureChoiceService } from './new-feature-choices.ts';
import { NewFeatureService } from './new-features.ts';
import { PairingService } from './pairing.ts';
import { PasskeyService } from './passkeys.ts';
import { SessionService } from './sessions.ts';
import { SignInService } from './sign-in.ts';
import type { GlobalSql } from './sql.ts';
import { ThrottleService } from './throttle.ts';

export interface AccountOptions {
  now?: () => number;
  /** A session unused for this long is refused (ACCOUNT_LIMITS.sessionIdleMs by default). */
  sessionIdleMs?: number;
  /**
   * The Superadmins' addresses, from the server's configuration (`GP_SUPER_ADMINS`): only an account that has
   * confirmed one of them is a Superadmin. Absent: the mark in the database counts (a desktop host: whoever ran setup).
   */
  superAdmins?: readonly string[] | null;
  /** The new features the server's setting turns on where nobody has made a choice (docs/new-features.md); absent: none. */
  newFeatures?: ReadonlySet<NewFeatureName>;
  /** The tests' own list of new features, for the app's. */
  newFeatureList?: NewFeatureList;
  /** Where the server's events go; nowhere when absent. */
  log?: Log;
}

/**
 * Every read and write of the global tables, one service per concern, all on
 * one database and one clock. Methods return an error code instead of throwing
 * for expected refusals.
 */
export class Accounts {
  readonly now: () => number;
  readonly members: MemberService;
  /** Invitations: pending memberships of an address. */
  readonly invitations: InvitationService;
  /** Confirming a person's own address, and the Superadmins' log. */
  readonly emails: EmailService;
  readonly signIn: SignInService;
  /** One's own sessions under Mina inställningar (D23). */
  readonly sessions: SessionService;
  readonly logins: LoginService;
  readonly passkeys: PasskeyService;
  readonly throttle: ThrottleService;
  readonly pairing: PairingService;
  /** The users an import from 1.x brings along. */
  readonly legacy: LegacyUserService;
  /** "Rapportera fel" (docs/bug-reports.md). */
  readonly bugReports: BugReportService;
  /** The MCP experiment and its keys (docs/mcp.md). */
  readonly mcpKeys: McpKeyService;
  /** MCP's sign-in by OAuth: its clients, codes and tokens (docs/mcp.md, "OAuth"). */
  readonly oauth: OAuthService;
  /** Calendar feeds: a member's own links and an organisation's public one (docs/planning.md, "Calendar feeds"). */
  readonly calendarFeeds: CalendarFeedService;
  /** Kiosks: devices of an organisation that present, and no members (docs/kiosk.md). */
  readonly kiosks: KioskService;
  readonly desktopOwner: DesktopOwnerService;
  /** Debug servers and tests only. */
  readonly debug: DebugService;
  /** A Superadmin's choices of whom each new feature is on for (docs/new-features.md, "Choices"). */
  readonly newFeatureChoices: NewFeatureChoiceService;
  private readonly newFeatures: NewFeatureService;

  constructor(
    readonly sql: GlobalSql,
    opts: AccountOptions = {},
  ) {
    const now = (this.now = opts.now ?? Date.now);
    const idleMs = opts.sessionIdleMs ?? ACCOUNT_LIMITS.sessionIdleMs;
    this.members = new MemberService(sql, now, idleMs, opts.superAdmins ?? null);
    this.sessions = new SessionService(sql, now, idleMs);
    this.emails = new EmailService(sql, now);
    this.invitations = new InvitationService(sql, now, this.emails);
    this.signIn = new SignInService(sql, now, this.invitations, this.emails);
    this.logins = new LoginService(sql, now);
    this.passkeys = new PasskeyService(sql, now);
    this.throttle = new ThrottleService(sql, now);
    this.pairing = new PairingService(sql, now);
    this.legacy = new LegacyUserService(sql, now, this.members);
    this.bugReports = new BugReportService(sql, now);
    this.mcpKeys = new McpKeyService(sql, now);
    this.oauth = new OAuthService(sql, now);
    this.calendarFeeds = new CalendarFeedService(sql, now);
    this.kiosks = new KioskService(sql, now);
    this.desktopOwner = new DesktopOwnerService(sql, this.members);
    this.debug = new DebugService(sql, now, this.members);
    const list = opts.newFeatureList ?? NEW_FEATURES;
    const bySetting = opts.newFeatures ?? new Set();
    this.newFeatures = new NewFeatureService(sql, now, list, bySetting, opts.log ?? (() => undefined));
    this.newFeatureChoices = new NewFeatureChoiceService(sql, now, list, bySetting);
  }

  /** `members.me` with the new features that are on for them there: what the app is told of who is signed in. */
  async me(s: Parameters<MemberService['me']>[0]): Promise<Me | null> {
    const [me, on] = await Promise.all([this.members.me(s), this.newFeaturesFor(s)]);
    return me && { ...me, newFeatures: [...on] };
  }

  /** `kiosks.me` with those that are on in its organisation. */
  async kioskMe(kiosk: KioskCaller): Promise<KioskMe> {
    const [me, on] = await Promise.all([this.kiosks.me(kiosk), this.newFeaturesFor({ orgId: kiosk.orgId })]);
    return { ...me, newFeatures: [...on] };
  }

  /**
   * The new features that are on for a person in an organisation, or without `userId` for a guest or a kiosk there: the
   * one question the server's code asks before it answers something new (docs/new-features.md).
   */
  newFeaturesFor(who: { orgId: string; userId?: string }): Promise<ReadonlySet<NewFeatureName>> {
    return this.newFeatures.on(who);
  }

  /** The new features that are on for everyone now: what `/api/auth/state` says to anyone, and no more than that. */
  newFeaturesForAll(): Promise<ReadonlySet<NewFeatureName>> {
    return this.newFeatures.on({});
  }
}
