// The page side of the private usage dashboard (a Claude artifact fed by
// `npm run usage:data`). Pure: no I/O, no "@/..." imports.
//
// This file and lib/usage-report.ts, types stripped, ARE the script the
// artifact's page runs (lib/usage-page-script.ts), so the page and
// `npm run usage` share `summarizeUsage`: one rule set, not two. Because they
// run as one classic script, keep every top-level name unique across the two
// files and every import on a single line.

import { DAY_MS, dayIndex, dayLabel, dedupeUsageEvents, summarizeUsage } from "./usage-report.ts";
import type { UsageReportEvent, UsageSummary } from "./usage-report.ts";
import type { CatalogueRow } from "./usage-export.ts";

export const DASHBOARD_PERIODS = [7, 30, 90];

export interface DashboardFilters {
  /** `fr` | `he`; empty = every language. */
  locale: string;
  /** `amirnet` | `yael` | `perso`; empty = every family. */
  family: string;
}

/**
 * A language keeps the events sent in that language; a family keeps the
 * exercises of that family (an `open` has no family, so it is dropped).
 */
export const filterEvents = <T extends UsageReportEvent>(
  events: T[],
  filters: DashboardFilters
): T[] =>
  events.filter(
    (event) =>
      (filters.locale === "" || event.locale === filters.locale) &&
      (filters.family === "" || event.family === filters.family)
  );

/**
 * Mean number of days between two consecutive active days (UTC) of a device,
 * over the window; null when no device was active on two days.
 */
export const meanDaysBetweenVisits = (
  events: UsageReportEvent[],
  now: Date,
  days: number
): number | null => {
  const today = Math.floor(now.getTime() / DAY_MS);
  const first = today - days + 1;
  const activeDays = new Map<string, Set<number>>();
  for (const event of events) {
    const day = dayIndex(event.at);
    if (Number.isNaN(day) || day < first || day > today) {
      continue;
    }
    (activeDays.get(event.device) ?? activeDays.set(event.device, new Set()).get(event.device)!).add(day);
  }
  let gaps = 0;
  let total = 0;
  for (const set of activeDays.values()) {
    const sorted = [...set].sort((a, b) => a - b);
    for (let i = 1; i < sorted.length; i += 1) {
      gaps += 1;
      total += sorted[i] - sorted[i - 1];
    }
  }
  return gaps === 0 ? null : total / gaps;
};

export interface ListUsageRow extends CatalogueRow {
  exercices: number;
  appareils: number;
}

export interface DashboardView {
  summary: UsageSummary;
  meanGapDays: number | null;
  /** Most used first, then by name. */
  formats: Array<{ format: string; exercices: number }>;
  /**
   * Every catalogue row of the selected family (all of them without a family
   * filter), zeros included: most used first, then in catalogue order. A list id
   * the catalogue does not know is appended under its own id.
   */
  lists: ListUsageRow[];
}

const eventsInWindow = (events: UsageReportEvent[], now: Date, days: number) => {
  const today = Math.floor(now.getTime() / DAY_MS);
  const first = today - days + 1;
  return dedupeUsageEvents(events).filter((event) => {
    const day = dayIndex(event.at);
    return day >= first && day <= today;
  });
};

export const dashboardView = (
  allEvents: UsageReportEvent[],
  now: Date,
  days: number,
  filters: DashboardFilters,
  catalogue: CatalogueRow[]
): DashboardView => {
  const events = filterEvents(allEvents, filters);
  const summary = summarizeUsage(events, now, days);

  const starts = new Map<string, number>();
  const devices = new Map<string, Set<string>>();
  for (const event of eventsInWindow(events, now, days)) {
    if (event.kind !== "exercise_start" || event.list_id === null) {
      continue;
    }
    starts.set(event.list_id, (starts.get(event.list_id) ?? 0) + 1);
    (devices.get(event.list_id) ?? devices.set(event.list_id, new Set()).get(event.list_id)!).add(
      event.device
    );
  }

  const known = new Set(catalogue.map((row) => row.id));
  const rows: CatalogueRow[] = [
    ...catalogue.filter(
      (row) => filters.family === "" || row.famille === filters.family || starts.has(row.id)
    ),
    ...[...starts.keys()]
      .filter((id) => !known.has(id))
      .sort()
      .map((id) => ({ id, titre: id, famille: "", genre: "liste" as const }))
  ];
  const position = new Map(rows.map((row, index) => [row.id, index]));
  const lists = rows
    .map((row) => ({
      ...row,
      exercices: starts.get(row.id) ?? 0,
      appareils: devices.get(row.id)?.size ?? 0
    }))
    .sort(
      (a, b) =>
        b.exercices - a.exercices ||
        (position.get(a.id) as number) - (position.get(b.id) as number)
    );

  const formats = Object.entries(summary.byFormat)
    .map(([format, exercices]) => ({ format, exercices }))
    .sort((a, b) => b.exercices - a.exercices || (a.format < b.format ? -1 : 1));

  return { summary, meanGapDays: meanDaysBetweenVisits(events, now, days), formats, lists };
};

export interface ListDetail {
  exercices: number;
  appareils: number;
  /** finished ends / starts of this list, at most 1; 0 without a start. */
  finishedShare: number;
  formats: Array<{ format: string; exercices: number }>;
  langues: Array<{ langue: string; exercices: number }>;
  /** Every day of the window, oldest first. */
  parJour: Array<{ jour: string; exercices: number }>;
}

export const listDetail = (
  allEvents: UsageReportEvent[],
  now: Date,
  days: number,
  filters: DashboardFilters,
  listId: string
): ListDetail => {
  const today = Math.floor(now.getTime() / DAY_MS);
  const first = today - days + 1;
  const events = eventsInWindow(filterEvents(allEvents, filters), now, days).filter(
    (event) => event.list_id === listId
  );

  const formats = new Map<string, number>();
  const langues = new Map<string, number>();
  const perDay = new Map<number, number>();
  const devices = new Set<string>();
  let exercices = 0;
  let finished = 0;
  for (const event of events) {
    if (event.kind === "exercise_start") {
      exercices += 1;
      devices.add(event.device);
      const format = event.format ?? "?";
      formats.set(format, (formats.get(format) ?? 0) + 1);
      langues.set(event.locale, (langues.get(event.locale) ?? 0) + 1);
      const day = dayIndex(event.at);
      perDay.set(day, (perDay.get(day) ?? 0) + 1);
    } else if (event.kind === "exercise_end" && event.ended === "finished") {
      finished += 1;
    }
  }

  const ranked = (map: Map<string, number>) =>
    [...map].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));

  return {
    exercices,
    appareils: devices.size,
    finishedShare: exercices === 0 ? 0 : Math.min(1, finished / exercices),
    formats: ranked(formats).map(([format, n]) => ({ format, exercices: n })),
    langues: ranked(langues).map(([langue, n]) => ({ langue, exercices: n })),
    parJour: Array.from({ length: days }, (_, i) => ({
      jour: dayLabel(first + i),
      exercices: perDay.get(first + i) ?? 0
    }))
  };
};
