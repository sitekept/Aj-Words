// Where /tableau reads its figures: the real project, or the simulated one of
// `?demo=1`. The page only knows this interface.

import type { DayDoc } from "@/lib/account/model";
import type { Audience } from "@/lib/dashboard/audience";
import { demoAudience, demoStudents } from "@/lib/dashboard/demo";
import type { Problem } from "@/lib/dashboard/problems";
import type { StudentProfile, StudentReport } from "@/lib/dashboard/read";

export interface StudentsData {
  profiles: StudentProfile[];
  days: Map<string, DayDoc[]>;
  /** More students exist than were read. */
  partial: boolean;
}

export interface StudentData {
  days: DayDoc[];
  reports: StudentReport[];
}

export interface AudienceData {
  audience: Audience;
  /** Visitors over the last 30 minutes. */
  now: number;
}

/** A failure the page has a sentence for. */
export class ProblemError extends Error {
  readonly problem: Problem;

  constructor(problem: Problem) {
    super(problem);
    this.problem = problem;
  }
}

export interface DashboardSource {
  loadStudents(today: string): Promise<StudentsData>;
  loadStudent(uid: string): Promise<StudentData>;
  /** Asks Google for the right to read Analytics; must follow a click. */
  allowAnalytics(): Promise<void>;
  loadAudience(propertyId: string, today: string): Promise<AudienceData>;
}

/** `?demo=vide`, `refus`, `erreur`, `quota`: the other states, to look at them. */
export type DemoMode = "1" | "vide" | "refus" | "erreur" | "quota";

export const parseDemoMode = (search: string): DemoMode | null => {
  const value = new URLSearchParams(search).get("demo");
  return value === null
    ? null
    : (["vide", "refus", "erreur", "quota"] as const).find((mode) => mode === value) ?? "1";
};

export const demoSource = (mode: DemoMode): DashboardSource => {
  const fail = () => {
    if (mode === "erreur" || mode === "quota") {
      throw new ProblemError(mode === "quota" ? "quota" : "error");
    }
  };
  return {
    loadStudents: async (today) => {
      fail();
      return mode === "vide"
        ? { profiles: [], days: new Map(), partial: false }
        : { ...demoStudents(today), partial: false };
    },
    loadStudent: async (uid) => {
      const { localDay } = await import("@/lib/dashboard/days");
      const { days, reports } = demoStudents(localDay(new Date()));
      return { days: days.get(uid) ?? [], reports: reports.get(uid) ?? [] };
    },
    allowAnalytics: async () => undefined,
    loadAudience: async (_propertyId, today) => {
      fail();
      return { audience: demoAudience(today), now: 3 };
    }
  };
};
