// A church's time zone (docs/planning.md, "Time zone"; Lars, 2026-12-03): an IANA name, e.g. `Europe/Stockholm`, set by
// an Admin under Organisationen. An event's times are the wall clock the church wrote; the zone says where that clock
// hangs, so a calendar feed can give each time as an instant. Every platform the core runs on has the IANA database
// in `Intl`, so the core keeps no table of its own.

/** The organisation setting that names its zone. */
export const TIME_ZONE_SETTING = 'timeZone';

/** The zone of a church that has chosen none: every church was in Sweden before there was a choice. */
const DEFAULT_TIME_ZONE = 'Europe/Stockholm';

/** The longest zone name taken (the longest IANA name is 32 characters). */
export const TIME_ZONE_MAX = 64;

const formats = new Map<string, Intl.DateTimeFormat>();

/** A formatter of a wall clock in `zone`, or null when `zone` is no zone this platform knows. */
function format(zone: string): Intl.DateTimeFormat | null {
  const known = formats.get(zone);
  if (known) return known;
  try {
    const f = new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
    formats.set(zone, f);
    return f;
  } catch {
    return null;
  }
}

/** Whether `zone` is an IANA zone name. */
export const isTimeZone = (zone: string): boolean => zone.length > 0 && zone.length <= TIME_ZONE_MAX && format(zone) !== null;

/** The zone a stored value names; no value, or one this platform does not know, is the default. */
export const timeZoneOf = (value: unknown): string => (typeof value === 'string' && isTimeZone(value) ? value : DEFAULT_TIME_ZONE);

/** What `zone`'s clock shows at the instant `ms`, as milliseconds since 1970 counted as if UTC, to the minute. */
function wallAt(zone: string, ms: number): number {
  const parts: Record<string, number> = {};
  for (const p of format(zone)!.formatToParts(new Date(ms))) parts[p.type] = Number(p.value);
  return Date.UTC(parts.year!, parts.month! - 1, parts.day!, parts.hour!, parts.minute!);
}

/** How many minutes `zone`'s clock is ahead of UTC at the instant `ms`. */
const offset = (zone: string, ms: number) => Math.round((wallAt(zone, ms) - Math.floor(ms / 60_000) * 60_000) / 60_000);

/** The day, `YYYY-MM-DD`, that `zone`'s clock shows at the instant `ms`. */
export const dayIn = (zone: string, ms: number): string => new Date(wallAt(zone, ms)).toISOString().slice(0, 10);

/** The day and the time, `YYYY-MM-DDTHH:MM`, that `zone`'s clock shows at the instant `ms`. */
export const clockIn = (zone: string, ms: number): string => new Date(wallAt(zone, ms)).toISOString().slice(0, 16);

/**
 * The instant (ms) at which `zone`'s clock shows `wall` (minutes since 1970, counted as if UTC). A time the clock
 * skips, when summer time starts, is the instant an hour later; a time it shows twice, when it ends, the second.
 */
export function instantOf(wall: number, zone: string): number {
  const ms = wall * 60_000;
  const first = ms - offset(zone, ms) * 60_000;
  return ms - offset(zone, first) * 60_000;
}
