// An event template's weekday (docs/planning.md, "Templates"), apart from the pages so it can be tested.
import { t } from '../i18n.ts';

/** The days in the order the select lists them: from the Swedish first day of the week, Monday (TemplateDetailsDialog.razor). */
export const WEEKDAYS = [1, 2, 3, 4, 5, 6, 0] as const;

export function weekdayName(day: number): string {
  return t(`weekday.${day}` as 'weekday.0');
}

/** "Söndag 11:00": the day and the time, either alone, or null when the template has neither. */
export function scheduleLine(template: { weekday: number | null; time: string | null }): string | null {
  const parts = [template.weekday !== null ? weekdayName(template.weekday) : null, template.time].filter(Boolean);
  return parts.length ? parts.join(' ') : null;
}
