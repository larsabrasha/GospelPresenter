// The choice a kiosk's page offers a member's phone (spec 04 §12; docs/kiosk.md "The phone"): the presentation of
// today's event nearest in time as one large button, and under Visa fler every presentation, upcoming first.

/** What the choice reads of a presentation: its event's date (`YYYY-MM-DD`) and time (`HH:MM`), if any. */
export interface KioskChoiceRow {
  id: string;
  eventDate?: string | null;
  time?: string | null;
}

/** Minutes after midnight of `HH:MM`; null for no time or one not written so. */
function minutesOf(time: string | null | undefined): number | null {
  const m = time ? /^(\d{2}):(\d{2})/.exec(time) : null;
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

/**
 * `planned`: the presentations from today on, soonest first (startPageView's months, in order); `undated`, those with
 * no date. `first` is today's nearest in time to `now` (minutes after midnight), before or after; one without a time
 * only when none of today's has one; null with no event today. `all` is upcoming first, then those with no date.
 */
export function kioskChoice<T extends KioskChoiceRow>(planned: readonly T[], undated: readonly T[], today: string, now: number): { first: T | null; all: T[] } {
  let first: T | null = null;
  let best = Infinity;
  for (const p of planned) {
    if (p.eventDate !== today) continue;
    const at = minutesOf(p.time);
    const distance = at === null ? Number.MAX_SAFE_INTEGER : Math.abs(at - now);
    if (first === null || distance < best) {
      first = p;
      best = distance;
    }
  }
  return { first, all: [...planned, ...undated] };
}
