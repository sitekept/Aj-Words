// The month behind the exam plan's calendar (components/plan/DayPicker.tsx).
// Pure: days are LocalDay strings (« 2027-03-14 »), months « 2027-03 », and
// everything is counted in UTC, so a clock change never skips a day.

import { addDays, type LocalDay } from "./exam-plan.ts";

export type Month = string;

export const monthOf = (day: LocalDay): Month => day.slice(0, 7);

/** 0 is Sunday. */
export const weekdayOf = (day: LocalDay): number => new Date(`${day}T00:00:00Z`).getUTCDay();

export const addMonths = (month: Month, count: number): Month => {
  const [year, index] = month.split("-").map(Number);
  return new Date(Date.UTC(year, index - 1 + count, 1)).toISOString().slice(0, 7);
};

/** The same day `count` months later, or the last of a shorter month. */
export const shiftMonth = (day: LocalDay, count: number): LocalDay => {
  const month = addMonths(monthOf(day), count);
  const last = addDays(`${addMonths(month, 1)}-01`, -1);
  const same = `${month}-${day.slice(8)}`;
  return same > last ? last : same;
};

export const clampDay = (day: LocalDay, min: LocalDay, max: LocalDay): LocalDay =>
  day < min ? min : day > max ? max : day;

/** Rows of seven, null outside the month. `firstWeekday`: 0 Sunday, 1 Monday. */
export const monthWeeks = (month: Month, firstWeekday: number): (LocalDay | null)[][] => {
  const cells: (LocalDay | null)[] = [];
  let day = `${month}-01`;
  for (let blank = (weekdayOf(day) - firstWeekday + 7) % 7; blank > 0; blank -= 1) cells.push(null);
  for (; monthOf(day) === month; day = addDays(day, 1)) cells.push(day);
  while (cells.length % 7) cells.push(null);
  return Array.from({ length: cells.length / 7 }, (_, row) => cells.slice(row * 7, row * 7 + 7));
};
