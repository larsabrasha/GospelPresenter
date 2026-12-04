import { z } from 'zod';
import { REMOTE_CONTROL_SETTING } from '../mutation.ts';
import { orgSettings } from '../schema.ts';
import { isTimeZone, TIME_ZONE_MAX, TIME_ZONE_SETTING } from '../time-zone.ts';
import { MutationError, requirePermission, type MutatorCtx, type Tx } from './base.ts';

// ------------------------------------------------------------------ remote control

const remoteControlPolicySchema = z.enum(['never', 'presenter', 'always']);

export const setRemoteControlArgs = z.object({ policy: remoteControlPolicySchema });
/** The organisation's remote control policy: the live hub applies it at once, whatever a window reports. */
export async function setRemoteControl(tx: Tx, a: z.output<typeof setRemoteControlArgs>, ctx: MutatorCtx) {
  requirePermission(ctx, 'ManageOrganizationSettings');
  await tx
    .insert(orgSettings)
    .values({ id: REMOTE_CONTROL_SETTING, value: a.policy })
    .onConflictDoUpdate({ target: orgSettings.id, set: { value: a.policy } });
}

// ------------------------------------------------------------------ time zone

export const setTimeZoneArgs = z.object({ zone: z.string().trim().max(TIME_ZONE_MAX) });
/** The church's time zone, an IANA name (docs/planning.md, "Time zone"): where the wall clock of its events hangs. */
export async function setTimeZone(tx: Tx, a: z.output<typeof setTimeZoneArgs>, ctx: MutatorCtx) {
  requirePermission(ctx, 'ManageOrganizationSettings');
  if (!isTimeZone(a.zone)) throw new MutationError('invalid-args', 'zone');
  await tx.insert(orgSettings).values({ id: TIME_ZONE_SETTING, value: a.zone }).onConflictDoUpdate({ target: orgSettings.id, set: { value: a.zone } });
}
