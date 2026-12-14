// Reads anonymous usage events (lib/usage-events.ts) into the figures printed by
// `npm run usage`. Pure: no I/O, no "@/..." imports. Days are UTC.

import type { UsageEvent } from "./usage-events.ts";

export interface UsageSummary {
  devices: number;
  newDevices: number;
  returningDevices: number;
  /** YYYY-MM-DD (UTC), oldest first, every day of the window. */
  activeByDay: Array<{ day: string; devices: number }>;
  /**
   * Share 0..1 of the devices first seen at least N days ago (first event, over
   * all the events given) that were active on some day at least N days after
   * their first day. 0 when no device is old enough.
   */
  returnedAfter: { d1: number; d7: number; d30: number };
  /** Mean over the window's devices of (active days / weeks in the window). */
  avgActiveDaysPerWeek: number;
  exercises: number;
  byFormat: Record<string, number>;
  byLocale: Record<string, number>;
  byFamily: Record<string, number>;
  /** Most used first, then by id. */
  byList: Array<{ listId: string; starts: number }>;
  /** exercise_end finished / exercise_start, at most 1; 0 when there is no start. */
  finishedShare: number;
}

/** What the report reads of an event: `build` is not needed. */
export type UsageReportEvent = Pick<
  UsageEvent,
  "device" | "kind" | "format" | "locale" | "family" | "list_id" | "ended" | "at"
>;

export const DAY_MS = 86_400_000;

/** How far back `npm run usage` and `npm run usage:data` read the table. */
export const USAGE_FETCH_DAYS = 120;

export const dayIndex = (iso: string): number => Math.floor(Date.parse(iso) / DAY_MS);
export const dayLabel = (index: number): string =>
  new Date(index * DAY_MS).toISOString().slice(0, 10);

const bump = (record: Record<string, number>, key: string | null) => {
  if (key !== null) {
    record[key] = (record[key] ?? 0) + 1;
  }
};

// The same event can reach the table twice (a batch re-sent after an answer
// that never arrived): a row identical on these fields is counted once.
export const dedupeUsageEvents = <T extends UsageReportEvent>(events: T[]): T[] => {
  const seen = new Set<string>();
  return events.filter((event) => {
    const key = JSON.stringify([
      event.device,
      event.kind,
      event.at,
      event.format,
      event.list_id,
      event.ended
    ]);
    if (seen.has(key)) {
      return false;
    }
    seen.add(key);
    return true;
  });
};

export const summarizeUsage = (
  allEvents: UsageReportEvent[],
  now: Date,
  days: number
): UsageSummary => {
  const events = dedupeUsageEvents(allEvents);
  const today = Math.floor(now.getTime() / DAY_MS);
  const first = today - days + 1;

  // Every device's active days, over all events (the first one decides new/returning).
  const activeDays = new Map<string, Set<number>>();
  for (const event of events) {
    const day = dayIndex(event.at);
    if (Number.isNaN(day) || day > today) {
      continue;
    }
    const set = activeDays.get(event.device) ?? new Set<number>();
    set.add(day);
    activeDays.set(event.device, set);
  }

  const firstDay = new Map<string, number>();
  for (const [device, set] of activeDays) {
    firstDay.set(device, Math.min(...set));
  }

  const inWindow = (event: UsageReportEvent) => {
    const day = dayIndex(event.at);
    return day >= first && day <= today;
  };
  const windowEvents = events.filter(inWindow);

  const perDay = new Map<number, Set<string>>();
  const windowDevices = new Set<string>();
  const windowDays = new Map<string, Set<number>>();
  for (const event of windowEvents) {
    const day = dayIndex(event.at);
    windowDevices.add(event.device);
    (perDay.get(day) ?? perDay.set(day, new Set()).get(day)!).add(event.device);
    (windowDays.get(event.device) ??
      windowDays.set(event.device, new Set()).get(event.device)!).add(day);
  }

  let newDevices = 0;
  for (const device of windowDevices) {
    if ((firstDay.get(device) ?? 0) >= first) {
      newDevices += 1;
    }
  }

  const activeByDay = Array.from({ length: days }, (_, i) => ({
    day: dayLabel(first + i),
    devices: perDay.get(first + i)?.size ?? 0
  }));

  const returned = (n: number): number => {
    let eligible = 0;
    let back = 0;
    for (const [device, set] of activeDays) {
      const start = firstDay.get(device) as number;
      if (start > today - n) {
        continue;
      }
      eligible += 1;
      if ([...set].some((day) => day >= start + n)) {
        back += 1;
      }
    }
    return eligible === 0 ? 0 : back / eligible;
  };

  let totalActive = 0;
  for (const set of windowDays.values()) {
    totalActive += set.size;
  }
  const avgActiveDaysPerWeek =
    windowDevices.size === 0 ? 0 : totalActive / windowDevices.size / (days / 7);

  const byFormat: Record<string, number> = {};
  const byLocale: Record<string, number> = {};
  const byFamily: Record<string, number> = {};
  const lists = new Map<string, number>();
  let exercises = 0;
  let finished = 0;
  for (const event of windowEvents) {
    if (event.kind === "exercise_start") {
      exercises += 1;
      bump(byFormat, event.format);
      bump(byLocale, event.locale);
      bump(byFamily, event.family);
      if (event.list_id !== null) {
        lists.set(event.list_id, (lists.get(event.list_id) ?? 0) + 1);
      }
    } else if (event.kind === "exercise_end" && event.ended === "finished") {
      finished += 1;
    }
  }

  const byList = [...lists]
    .map(([listId, starts]) => ({ listId, starts }))
    .sort((a, b) => b.starts - a.starts || (a.listId < b.listId ? -1 : 1));

  return {
    devices: windowDevices.size,
    newDevices,
    returningDevices: windowDevices.size - newDevices,
    activeByDay,
    returnedAfter: { d1: returned(1), d7: returned(7), d30: returned(30) },
    avgActiveDaysPerWeek,
    exercises,
    byFormat,
    byLocale,
    byFamily,
    byList,
    // An end whose start fell before the window would push it past 1.
    finishedShare: exercises === 0 ? 0 : Math.min(1, finished / exercises)
  };
};
