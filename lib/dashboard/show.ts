// How /tableau writes figures and days, in French. Pure.

import { dayIndex, DAY_MS } from "../usage-report.ts";

const NUMBER = new Intl.NumberFormat("fr-FR");
const DAY = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", timeZone: "UTC" });
const INSTANT = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", year: "numeric" });

export const showNumber = (value: number): string => NUMBER.format(value);

/** A share between 0 and 1. */
export const showShare = (share: number): string => `${Math.round(share * 100)}\u00a0%`;

export const showDuration = (seconds: number): string => {
  const minutes = Math.round(seconds / 60);
  if (minutes < 1) {
    return seconds > 0 ? "moins d'une minute" : "0\u00a0min";
  }
  if (minutes < 60) {
    return `${minutes}\u00a0min`;
  }
  return `${NUMBER.format(Math.floor(minutes / 60))}\u00a0h\u00a0${String(minutes % 60).padStart(2, "0")}`;
};

/** « 3 élèves », « 1 élève », « 0 élève ». */
export const showCount = (n: number, one: string, many: string): string =>
  `${NUMBER.format(n)}\u00a0${n <= 1 ? one : many}`;

export const showDay = (day: string): string => DAY.format(new Date(dayIndex(day) * DAY_MS));

export const showInstant = (iso: string): string => (iso === "" ? "inconnue" : INSTANT.format(new Date(iso)));

/** « +12 % » against the period before; null when that one was empty. */
export const showChange = (current: number, previous: number): string | null => {
  if (previous === 0) {
    return null;
  }
  const change = Math.round(((current - previous) / previous) * 100);
  return `${change > 0 ? "+" : change < 0 ? "\u2212" : ""}${NUMBER.format(Math.abs(change))}\u00a0%`;
};

/** The top of an axis from 0 whose middle is a whole number: 2, 4, 10, 20, 40, 100… */
export const axisTop = (largest: number): number => {
  for (let unit = 1; ; unit *= 10) {
    for (const step of [2, 4, 10]) {
      if (largest <= step * unit) {
        return step * unit;
      }
    }
  }
};
