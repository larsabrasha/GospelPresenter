import { newFeaturesOn } from '@gp/core';
import { GoogleOidc, TEST_ISSUER_BUILD } from './google.ts';
import { Accounts } from './global/index.ts';
import type { OrgDurableObject } from './worker.ts';
import { d1Sql } from './worker-store.ts';
import { Passkeys } from './webauthn.ts';

// What a Worker is configured with (wrangler's bindings, vars and secrets), and what is made of it.

export interface Env {
  DB: D1Database;
  /** Where picture blobs are kept (D31). Without the binding the media endpoints answer 503. */
  MEDIA?: R2Bucket;
  ORG: DurableObjectNamespace<OrgDurableObject>;
  SPIKE_DEBUG?: string;
  POKE_WINDOW_MS?: string;
  /** What first-run setup must be given (D19). Unset: setup stays closed. A secret, so never in wrangler.toml. */
  SETUP_TOKEN?: string;
  /** The Superadmins' addresses, comma-separated (docs/accounts-and-roles.md); without it the mark setup gave counts. */
  SUPER_ADMINS?: string;
  SESSION_IDLE_MS?: string;
  /** Tests only: how long a picture blob nothing names is kept. */
  MEDIA_GRACE_MS?: string;
  /** Test builds only (GP_TEST_ISSUER): MCP may fetch a picture from this machine, which the tests serve it from. */
  PICTURE_TEST_LOOPBACK?: string;
  /** Sign-in with Google. Without both, nobody can sign in or set up. The secret is a secret: never in wrangler.toml. */
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  /** The public origin, e.g. https://app.example.org: the redirect URI is `{it}/api/auth/google/callback`. */
  GOOGLE_REDIRECT_BASE_URL?: string;
  /** Test builds only (GP_TEST_ISSUER): a fake issuer instead of Google. A deploy build refuses to start with it set. */
  GOOGLE_TEST_ISSUER?: string;
  /** Passkeys: the RP ID (the domain, e.g. app.example.org) and the allowed origins, comma-separated. Both, or passkeys are off. */
  PASSKEY_RP_ID?: string;
  PASSKEY_ORIGINS?: string;
  /** Tests only: how young a session must be to add a login. */
  FRESH_SIGN_IN_MS?: string;
  /** How long a live socket's session is trusted before its next message checks it (`LIVE_SESSION_CHECK_MS`; tests shorten it). */
  LIVE_SESSION_CHECK_MS?: string;
  /** The built web app (Workers static assets, wrangler.toml's [assets]). Without it, only the API answers. */
  ASSETS?: Fetcher;
  /** E-mail through Resend: the key (a secret), the sender ("Gospel Presenter <noreply@example.org>") and the app's public address for links. All three, or no mail. */
  RESEND_API_KEY?: string;
  MAIL_FROM?: string;
  APP_URL?: string;
  /** The nightly backups (backup-r2.ts): a bucket of their own. Without it, the hourly trigger does nothing. */
  BACKUPS?: R2Bucket;
  /** How many files a backup run copies per organisation (default 15: the free plan's 50 reads and writes a run). */
  BACKUP_BUDGET?: string;
  /** Workers Rate Limiting (wrangler.toml's [[ratelimits]]): one address fetching a valid public link again and again. Without it, no limit. */
  PUBLIC_LIMIT?: RateLimit;
  /** `on` in the test environment's config only: the new features not approved yet are on (docs/new-features.md). Anything else, or none: off. */
  NEW_FEATURES?: string;
}

export function passkeysOf(env: Env): Passkeys | null {
  if (!env.PASSKEY_RP_ID || !env.PASSKEY_ORIGINS) return null;
  return new Passkeys({ rpId: env.PASSKEY_RP_ID, origins: env.PASSKEY_ORIGINS.split(',').map((o) => o.trim()).filter(Boolean) });
}

export function googleOf(env: Env): GoogleOidc | null {
  if (env.GOOGLE_TEST_ISSUER && !TEST_ISSUER_BUILD) throw new Error('GOOGLE_TEST_ISSUER is set, but this build does not allow a test issuer');
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) return null;
  return new GoogleOidc({
    clientId: env.GOOGLE_CLIENT_ID,
    clientSecret: env.GOOGLE_CLIENT_SECRET,
    redirectBaseUrl: env.GOOGLE_REDIRECT_BASE_URL || undefined,
    testIssuer: TEST_ISSUER_BUILD ? env.GOOGLE_TEST_ISSUER || undefined : undefined,
  });
}

/** The new features that are on (docs/new-features.md): the one place the Worker and its objects ask. */
export const newFeaturesOf = (env: Env) => newFeaturesOn(env.NEW_FEATURES);

/** The global tables' services against D1, as the Worker and every organisation's object make them. */
export function accountsOf(env: Env): Accounts {
  return new Accounts(d1Sql(env.DB), { sessionIdleMs: env.SESSION_IDLE_MS ? Number(env.SESSION_IDLE_MS) : undefined, superAdmins: superAdminsOf(env) });
}

/** `SUPER_ADMINS` as a list, or null without it. */
function superAdminsOf(env: Env): string[] | null {
  return env.SUPER_ADMINS ? env.SUPER_ADMINS.split(',').map((e) => e.trim()).filter(Boolean) : null;
}
