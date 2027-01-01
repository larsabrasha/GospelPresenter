// What a change typed in an event's Börjar or Slutar makes of its times (EventWhen.tsx, NewEventDialog.tsx).
import { endsBeforeStart, keepLength, type EventWhen as When } from '@gp/core';

/**
 * `patch` with the end a moved start takes (the core's `keepLength`), counted from `from`: the times as they were when
 * the field got focus. A time is typed a digit at a time, 20:00 as 02:00 first, so each digit counted from the one
 * before moved the end to another length. The end is named also where it stays, for what an earlier digit made of it.
 * An end that is wrong already has no length to keep: it stays, so that the start can be what puts it right.
 */
export function typedWhen(from: When, patch: Partial<When>): Partial<When> {
  const moved = keepLength(from, patch);
  const out = { ...patch };
  if (patch.time && patch.endTime === undefined) out.endTime = (!endsBeforeStart(from) && moved.endTime) || from.endTime;
  if (patch.date && patch.endDate === undefined) out.endDate = (from.endDate && from.date && from.endDate >= from.date && moved.endDate) || from.endDate;
  return out;
}

/**
 * Whether `next` ends before it starts by what was changed. An event stored as 22:00 to 01:00 on one day (an import's,
 * or from before the forms said so) may still move to another day: its times are as they were.
 */
export function madeWrong(stored: When, next: When): boolean {
  const oneDay = (w: When) => !w.endDate || w.endDate === w.date;
  const sameTimes = stored.time === next.time && stored.endTime === next.endTime;
  return endsBeforeStart(next) && !(sameTimes && oneDay(stored) && oneDay(next));
}
