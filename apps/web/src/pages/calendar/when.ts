// What a change typed in an event's Börjar or Slutar makes of its times (EventWhen.tsx, NewEventDialog.tsx).
import { endDateFrom, endsBeforeStart, keepLength, type EventWhen as When } from '@gp/core';

/**
 * `patch` with the end it gives (the core's `keepLength`), counted from `from`: the times as they were when the field
 * got focus. A time is typed a digit at a time, 20:00 as 02:00 first, so each digit counted from the one before moved
 * the end to another length, or to the day after. The end is named also where it stays, for what an earlier digit made
 * of it. An end date that is wrong already has no length to keep: it stays, so that the start can be what puts it right.
 */
export function typedWhen(from: When, patch: Partial<When>): Partial<When> {
  const moved = keepLength(from, patch);
  const out = { ...patch };
  if (patch.time && patch.endTime === undefined) out.endTime = moved.endTime ?? from.endTime;
  const wrongDays = !!from.endDate && !!from.date && from.endDate < from.date;
  if (patch.endDate === undefined) out.endDate = wrongDays || moved.endDate === undefined ? from.endDate : moved.endDate;
  return out;
}

/** An event as it will stand with `patch` written: the core moves the end with the start (`updateEvent`). */
export const whenWith = (stored: When, patch: Partial<When>): When => ({ ...stored, ...keepLength(stored, patch), ...patch });

/**
 * What to write of a change typed in an event's Tid: the change alone, so the core moves the end from what is stored
 * where it is written, and an end someone else gives the event meanwhile is kept. Only where part of the typing is
 * written already, which left the event as `made`, would the core count from that: then the end is named, counted from
 * `from`, unless what is stored now says that someone else has changed it since.
 */
export function whenToWrite(patch: Partial<When>, { from, made, stored }: { from: When; made: When | null; stored: When }): Partial<When> {
  if (!made) return patch;
  const out = { ...patch };
  const ends = typedWhen(from, patch);
  const ours = (end: 'endTime' | 'endDate') => stored[end] === made[end] || stored[end] === from[end];
  if (ends.endTime !== undefined && ours('endTime')) out.endTime = ends.endTime;
  // The end date goes with the end time: with one someone else has given, the core says which day it is.
  if (ends.endDate !== undefined && ours('endDate') && (patch.endTime !== undefined || ours('endTime'))) out.endDate = ends.endDate;
  return out;
}

/** A change written while its field was still typed in: the event as it was `before`, and as the last such write `made` it. */
export interface HalfTyped {
  before: When;
  made: When;
}

/**
 * What to write to take a half-typed change back: what it changed, as it was before, but not what someone else has
 * changed since (`whenToWrite` tells the same way). An end that stays is named, or the core would move it with the
 * start. Nothing where the event would then end before it starts.
 */
export function whenBack({ before, made }: HalfTyped, stored: When): Partial<When> {
  const out: Partial<When> = {};
  const ours = (k: keyof When) => stored[k] === made[k] || stored[k] === before[k];
  for (const k of ['date', 'endDate', 'time', 'endTime'] as const) {
    if (before[k] !== made[k] && ours(k) && (k !== 'endDate' || ours('endTime'))) out[k] = before[k];
  }
  if (out.time !== undefined && out.endTime === undefined) out.endTime = stored.endTime;
  if (out.endDate === undefined && (out.date !== undefined || keepLength(stored, out).endDate !== undefined)) out.endDate = stored.endDate;
  return madeWrong(before, { ...stored, ...out }) ? {} : out;
}

/** The days from an event's first to its last. */
const days = (w: When) => (w.date && w.endDate ? Date.parse(w.endDate) - Date.parse(w.date) : 0);

/**
 * Whether `next` ends before it starts by what was changed. An event stored as 22:00 to 01:00 on one day (an import's,
 * or from before the forms said so) may still move to another day: its times and its days are as they were.
 */
export function madeWrong(stored: When, next: When): boolean {
  const asStored = stored.time === next.time && stored.endTime === next.endTime && days(stored) === days(next);
  return endsBeforeStart(next) && !asStored;
}

/** Whether an event's times go past midnight into the day after its start, 23:30 to 00:30, which the form says under Slutar. A template's, without dates, do where the end is before the start. */
export const endsNextDay = (w: When): boolean => !!w.time && !!w.endTime && w.endTime < w.time && (!w.date || w.endDate === endDateFrom(w.date, w.time, w.endTime, true));
