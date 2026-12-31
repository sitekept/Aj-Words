// Calendar days as YYYY-MM-DD strings, the form students' devices store
// (DayDoc.date is the student's local day). Pure.

import { DAY_MS, dayIndex, dayLabel } from "../usage-report.ts";

/** The local calendar day of an instant. */
export const localDay = (date: Date): string =>
  [
    String(date.getFullYear()).padStart(4, "0"),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0")
  ].join("-");

export const shiftDay = (day: string, by: number): string => dayLabel(dayIndex(day) + by);

/** The `count` days that end with `today`, oldest first. */
export const lastDays = (today: string, count: number): string[] =>
  Array.from({ length: count }, (_, index) => shiftDay(today, index - count + 1));

/**
 * An instant inside `day` for lib/usage-report.ts, whose days are UTC: noon,
 * so that the day read back is the one written, whatever the time zone.
 */
export const noonOf = (day: string): string => `${day}T12:00:00.000Z`;

export const isDay = (value: unknown): value is string =>
  typeof value === "string" &&
  /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  !Number.isNaN(Date.parse(value)) &&
  new Date(Date.parse(value)).toISOString().startsWith(value);

export { DAY_MS };
