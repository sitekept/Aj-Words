// The figures of /tableau, from the students' profiles and day documents.
// Pure. « Active » means at least one answer that day: opening the app alone
// does not count. Where the anonymous dashboard already has the rule (active
// devices per day, share of students who came back), its own code computes it,
// each student standing for a device (lib/usage-report.ts).

import type { DayDoc } from "../account/model.ts";
import { summarizeUsage, type UsageReportEvent } from "../usage-report.ts";
import { lastDays, localDay, noonOf } from "./days.ts";
import type { StudentProfile } from "./read.ts";

/** What the page loads when it opens: one week. */
export const OVERVIEW_DAYS = 7;
/** The chart of one student. */
export const DETAIL_DAYS = 30;
const RETURN_AFTER_DAYS = 7;
const TOP = 10;

export interface DayValue {
  day: string;
  value: number;
}

export interface Ranked {
  id: string;
  count: number;
  /** Students behind the count. */
  students: number;
}

export interface Totals {
  activeDays: number;
  answers: number;
  correct: number;
  sessions: number;
  seconds: number;
  coach: number;
  /** Mean of the scores, rounded; null without any. */
  averageScore: number | null;
}

export interface StudentRow extends StudentProfile {
  week: Totals;
  /** Lists worked on in the week. */
  lists: number;
}

export interface Overview {
  students: number;
  activeToday: number;
  activeWeek: number;
  newStudents: number;
  /**
   * Of the students known for a week or more, the share seen again a week or
   * more after their first visit; null while nobody is old enough.
   */
  returnedAfterWeek: number | null;
  week: Totals;
  activeByDay: DayValue[];
  answersByDay: DayValue[];
  topLists: Ranked[];
  topMissed: Ranked[];
  /** Last seen first. */
  rows: StudentRow[];
}

const sum = (days: DayDoc[], pick: (day: DayDoc) => number): number =>
  days.reduce((total, day) => total + pick(day), 0);

/** Several documents may share a date (one per device): they add up. */
const totalsOf = (days: DayDoc[]): Totals => {
  const scores = days.flatMap((day) => day.scores);
  return {
    activeDays: new Set(days.filter((day) => day.answers > 0).map((day) => day.date)).size,
    answers: sum(days, (day) => day.answers),
    correct: sum(days, (day) => day.correct),
    sessions: sum(days, (day) => day.sessions),
    seconds: sum(days, (day) => day.seconds),
    coach: sum(days, (day) => day.coach),
    averageScore:
      scores.length === 0
        ? null
        : Math.round(scores.reduce((total, score) => total + score, 0) / scores.length)
  };
};

const rank = (perStudent: DayDoc[][], pick: (day: DayDoc) => Record<string, number>): Ranked[] => {
  const counts = new Map<string, number>();
  const students = new Map<string, number>();
  for (const days of perStudent) {
    const mine = new Set<string>();
    for (const day of days) {
      for (const [id, n] of Object.entries(pick(day))) {
        counts.set(id, (counts.get(id) ?? 0) + n);
        mine.add(id);
      }
    }
    mine.forEach((id) => students.set(id, (students.get(id) ?? 0) + 1));
  }
  return [...counts]
    .map(([id, count]) => ({ id, count, students: students.get(id) ?? 0 }))
    .sort((a, b) => b.count - a.count || b.students - a.students || (a.id < b.id ? -1 : 1))
    .slice(0, TOP);
};

const answersPerDay = (days: DayDoc[], window: string[]): DayValue[] =>
  window.map((date) => ({
    day: date,
    value: sum(
      days.filter((day) => day.date === date),
      (day) => day.answers
    )
  }));

const visit = (device: string, day: string): UsageReportEvent => ({
  device,
  kind: "open",
  format: null,
  locale: "fr",
  family: null,
  list_id: null,
  ended: null,
  at: noonOf(day)
});

const dayOfInstant = (iso: string): string | null => (iso === "" ? null : localDay(new Date(iso)));

export const buildOverview = (
  profiles: StudentProfile[],
  daysByStudent: ReadonlyMap<string, DayDoc[]>,
  today: string
): Overview => {
  const window = lastDays(today, OVERVIEW_DAYS);
  const inWindow = new Set(window);
  const now = new Date(noonOf(today));
  const weekOf = new Map(
    profiles.map(({ uid }) => [
      uid,
      (daysByStudent.get(uid) ?? []).filter((day) => inWindow.has(day.date))
    ])
  );
  const perStudent = [...weekOf.values()];
  const all = perStudent.flat();

  const activity = summarizeUsage(
    [...weekOf].flatMap(([uid, days]) =>
      days.filter((day) => day.answers > 0).map((day) => visit(uid, day.date))
    ),
    now,
    OVERVIEW_DAYS
  );

  const firstDays = profiles.map(({ createdAt }) => dayOfInstant(createdAt));
  const visits = summarizeUsage(
    profiles.flatMap(({ uid, createdAt, lastSeenAt }) =>
      [dayOfInstant(createdAt), dayOfInstant(lastSeenAt)]
        .filter((day) => day !== null)
        .map((day) => visit(uid, day))
    ),
    now,
    OVERVIEW_DAYS
  );
  const oldEnough = lastDays(today, RETURN_AFTER_DAYS + 1)[0];

  return {
    students: profiles.length,
    activeToday: activity.activeByDay[OVERVIEW_DAYS - 1].devices,
    activeWeek: activity.devices,
    newStudents: firstDays.filter((day) => day !== null && inWindow.has(day)).length,
    returnedAfterWeek: firstDays.some((day) => day !== null && day <= oldEnough)
      ? visits.returnedAfter.d7
      : null,
    week: { ...totalsOf(all) },
    activeByDay: activity.activeByDay.map(({ day, devices }) => ({ day, value: devices })),
    answersByDay: answersPerDay(all, window),
    topLists: rank(perStudent, (day) => day.lists),
    topMissed: rank(perStudent, (day) => day.missed),
    rows: profiles
      .map((profile) => {
        const days = weekOf.get(profile.uid) ?? [];
        return {
          ...profile,
          week: totalsOf(days),
          lists: new Set(days.flatMap((day) => Object.keys(day.lists))).size
        };
      })
      .sort((a, b) => (a.lastSeenAt === b.lastSeenAt ? 0 : a.lastSeenAt < b.lastSeenAt ? 1 : -1))
  };
};

export interface StudentDetail {
  /** Over every day loaded. */
  total: Totals;
  answersByDay: DayValue[];
  lists: Ranked[];
  missed: Ranked[];
  /** The latest scores, oldest first. */
  scores: number[];
}

export const buildStudentDetail = (days: DayDoc[], today: string): StudentDetail => {
  const past = days
    .filter((day) => day.date <= today)
    .sort((a, b) => (a.date === b.date ? 0 : a.date < b.date ? -1 : 1));
  return {
    total: totalsOf(past),
    answersByDay: answersPerDay(past, lastDays(today, DETAIL_DAYS)),
    lists: rank([past], (day) => day.lists),
    missed: rank([past], (day) => day.missed),
    scores: past.flatMap((day) => day.scores).slice(-TOP)
  };
};

/** `task` over every item, at most `limit` at a time, results in order. */
export const mapLimited = async <T, R>(
  items: readonly T[],
  limit: number,
  task: (item: T) => Promise<R>
): Promise<R[]> => {
  const results = new Array<R>(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const index = next;
      next += 1;
      results[index] = await task(items[index]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
};
