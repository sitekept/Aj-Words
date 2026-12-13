// The exams, their sections and the mock exams (lib/exams.ts,
// lib/list-sections.ts, lib/mock-exams.ts). The keys are stored data (exam
// and section ids): never rename them, only their texts change by language.

import type { ExamId } from "../../exams.ts";
import type { ListSection } from "../../list-sections.ts";

const names = {
  amirnet: "Amirnet — anglais",
  yael: "YAEL — hébreu"
} satisfies Record<ExamId, string>;

const sections = {
  vocabulary: {
    label: "Mots",
    description: "Le vocabulaire que testent les phrases à compléter."
  },
  connectors: {
    label: "Connecteurs",
    description: "Les mots de liaison : opposition, cause, condition…"
  },
  completion: {
    label: "Phrases à compléter",
    description: "Une phrase, un mot manquant, quatre propositions."
  },
  restatement: {
    label: "Reformulation",
    description: "Une phrase, quatre reformulations : une seule garde le sens."
  }
} satisfies Record<ListSection, { label: string; description: string }>;

export const exams = {
  /** An exam's name: library heading, the mock exam's list title. */
  names,
  /** A section of an exam: heading and the line under it in the library. */
  sections,
  mock: {
    /** « Examen blanc 1 » … « Examen blanc 3 ». */
    numbered: (number: number) => `Examen blanc ${number}`,
    /** The mock with every card of the exam. */
    complete: "Examen complet",
    /** The one part of a YAEL mock (both question types, one series). */
    mixedPart: "Phrases à compléter et reformulation",
    /** A budget under an hour: « 24 min ». */
    minutes: (minutes: number) => `${minutes} min`,
    /** A budget of an hour or more: « 1 h », « 5 h 28 » (minutes 0…59). */
    hours: (hours: number, minutes: number) =>
      minutes ? `${hours} h ${String(minutes).padStart(2, "0")}` : `${hours} h`
  }
};

export type ExamsMessages = typeof exams;
