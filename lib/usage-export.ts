// The export side of the private usage dashboard, run on the maintainer's Mac
// by scripts/usage-dashboard.mjs: drop the ignored devices, replace every
// device id by a plain number, build the catalogue of lists. Pure: no I/O, no
// "@/..." imports. The page side is lib/usage-dashboard.ts.

import { dayIndex, dedupeUsageEvents } from "./usage-report.ts";
import type { UsageReportEvent } from "./usage-report.ts";
import type { UsageEvent } from "./usage-events.ts";

/** One id per line; a `#` starts a comment; blank lines are skipped. */
export const parseIgnoredDevices = (text: string): string[] => {
  const ids = new Set<string>();
  for (const line of text.split(/\r?\n/)) {
    const id = line.replace(/#.*$/, "").trim();
    if (id !== "") {
      ids.add(id);
    }
  }
  return [...ids];
};

export const dropIgnoredDevices = <T extends { device: string }>(
  events: T[],
  ignored: readonly string[]
): T[] => {
  const set = new Set(ignored);
  return set.size === 0 ? events : events.filter((event) => !set.has(event.device));
};

export interface DeviceInfo {
  device: string;
  /** ISO, as stored. */
  first: string;
  last: string;
  events: number;
  activeDays: number;
  exercises: number;
  locales: string[];
  ignored: boolean;
}

/** Every device of the events, oldest first seen first — to spot one's own. */
export const listDevices = (
  allEvents: UsageEvent[],
  ignored: readonly string[]
): DeviceInfo[] => {
  const ignoredSet = new Set(ignored);
  const byDevice = new Map<string, UsageEvent[]>();
  for (const event of dedupeUsageEvents(allEvents)) {
    if (Number.isNaN(Date.parse(event.at))) {
      continue;
    }
    (byDevice.get(event.device) ?? byDevice.set(event.device, []).get(event.device)!).push(event);
  }
  const devices: DeviceInfo[] = [];
  for (const [device, events] of byDevice) {
    const times = events.map((event) => event.at).sort((a, b) => Date.parse(a) - Date.parse(b));
    devices.push({
      device,
      first: times[0],
      last: times[times.length - 1],
      events: events.length,
      activeDays: new Set(events.map((event) => dayIndex(event.at))).size,
      exercises: events.filter((event) => event.kind === "exercise_start").length,
      locales: [...new Set(events.map((event) => event.locale))].sort(),
      ignored: ignoredSet.has(device)
    });
  }
  return devices.sort(
    (a, b) => Date.parse(a.first) - Date.parse(b.first) || (a.device < b.device ? -1 : 1)
  );
};

/**
 * The events as published: deduplicated, without the ignored devices, without
 * `build`, and with every device id replaced by a number ("1", "2", …, in the
 * order the devices were first seen). The real ids never leave this function.
 */
export const anonymizeEvents = (
  allEvents: UsageEvent[],
  ignored: readonly string[]
): UsageReportEvent[] => {
  // An event without a readable date counts for nothing in the report: drop it.
  const events = dropIgnoredDevices(dedupeUsageEvents(allEvents), ignored).filter(
    (event) => !Number.isNaN(Date.parse(event.at))
  );
  const firstSeen = new Map<string, number>();
  for (const event of events) {
    const time = Date.parse(event.at);
    firstSeen.set(event.device, Math.min(firstSeen.get(event.device) ?? Infinity, time));
  }
  const order = [...firstSeen].sort((a, b) => a[1] - b[1] || (a[0] < b[0] ? -1 : 1));
  const numbers = new Map(order.map(([device], index) => [device, String(index + 1)]));
  return events.map((event) => ({
    device: numbers.get(event.device) as string,
    kind: event.kind,
    format: event.format,
    locale: event.locale,
    family: event.family,
    list_id: event.list_id,
    ended: event.ended,
    at: event.at
  }));
};

export const LOCAL_LIST_ID = "local";
export const LOCAL_LIST_TITLE = "Liste créée dans l'app";

const DASHBOARD_MOCK_RUNS = ["blanc-1", "blanc-2", "blanc-3", "complet"];

// `mock:<exam>:<run>` (lib/mock-exams.ts) → « Examen blanc 1 (AMIRNET) »,
// « Examen complet (AMIRNET) », so each mock is its own row.
export const mockLabel = (listId: string, exams: readonly string[]): string => {
  const [, exam = "?", run = "?"] = listId.split(":");
  // A course's exam (lib/course-exams.ts): `mock:course:micro-2026-a`.
  if (exam === "course") return `Examen ${run}`;
  const examName = exams.includes(exam) ? exam.toUpperCase() : exam;
  const blanc = /^blanc-(\d+)$/.exec(run);
  const title =
    run === "complet" ? "Examen complet" : blanc ? `Examen blanc ${blanc[1]}` : `Examen blanc ${run}`;
  return `${title} (${examName})`;
};

export type CatalogueKind = "liste" | "examen blanc" | "locale";

export interface CatalogueRow {
  id: string;
  titre: string;
  /** `amirnet` | `yael` | `perso`; empty for the lists created in the app. */
  famille: string;
  genre: CatalogueKind;
}

/** Every row the ranking can show: the bundled lists, each mock exam, « local ». */
export const buildCatalogue = (
  lists: ReadonlyArray<{ id: string; title: string; exam?: string | null }>,
  exams: readonly string[]
): CatalogueRow[] => [
  ...lists.map((list) => ({
    id: list.id,
    titre: list.title,
    famille: list.exam && exams.includes(list.exam) ? list.exam : "perso",
    genre: "liste" as const
  })),
  ...exams.flatMap((exam) =>
    DASHBOARD_MOCK_RUNS.map((run) => {
      const id = `mock:${exam}:${run}`;
      return { id, titre: mockLabel(id, exams), famille: exam, genre: "examen blanc" as const };
    })
  ),
  { id: LOCAL_LIST_ID, titre: LOCAL_LIST_TITLE, famille: "", genre: "locale" as const }
];
