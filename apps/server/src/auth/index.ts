// Sign-in, sessions, membership and pairing over HTTP (spec 01, ADR 0007
// decisions 6 and 12). The same routes run on Node and in the Worker; pairing
// exists only where the server is a desktop host. Sign-in is with Google or
// a passkey: there are no passwords.
//
// One file per concern. `authRoutes` registers the route groups in a fixed
// order, the order the routes had in one file: Hono matches in registration order.
import { Hono } from 'hono';
import { accountRoutes } from './account-routes.ts';
import { calendarFeedRoutes } from './calendar-feed-routes.ts';
import { clientErrorRoutes } from './client-error-routes.ts';
import { debugRoutes } from './debug-routes.ts';
import { invitationRoutes } from './invitation-routes.ts';
import { kioskRoutes } from './kiosk-routes.ts';
import { authKit, type AuthDeps } from './kit.ts';
import { loginRoutes } from './login-routes.ts';
import { mcpKeyRoutes } from './mcp-key-routes.ts';
import { newFeatureRoutes } from './new-feature-routes.ts';
import { oauthRoutes } from './oauth-routes.ts';
import { orgRoutes } from './org-routes.ts';
import { pairingRoutes } from './pairing-routes.ts';
import { passkeyRoutes } from './passkey-routes.ts';
import { reportRoutes } from './report-routes.ts';
import { sessionRoutes } from './session-routes.ts';
import { adminSessionRoutes } from './admin-session-routes.ts';
import { signInRoutes } from './sign-in-routes.ts';
import { userRoutes } from './user-routes.ts';

export { authenticate, credentials, SOCKET_PATHS, WS_PROTOCOL, type Caller } from './caller.ts';
export { deviceOf, isApiPath, pairingGuard, type Pairing } from './pairing-guard.ts';
export { protectedResourceUrl } from './oauth-routes.ts';
export type { AuthDeps } from './kit.ts';

export function authRoutes(deps: AuthDeps) {
  const kit = authKit(deps);
  const app = new Hono();
  signInRoutes(app, kit);
  passkeyRoutes(app, kit);
  loginRoutes(app, kit);
  sessionRoutes(app, kit);
  adminSessionRoutes(app, kit);
  accountRoutes(app, kit);
  userRoutes(app, kit);
  mcpKeyRoutes(app, kit);
  kioskRoutes(app, kit);
  calendarFeedRoutes(app, kit);
  oauthRoutes(app, kit);
  invitationRoutes(app, kit);
  orgRoutes(app, kit);
  newFeatureRoutes(app, kit);
  pairingRoutes(app, kit);
  clientErrorRoutes(app, kit);
  reportRoutes(app, kit);
  debugRoutes(app, kit);
  return app;
}
