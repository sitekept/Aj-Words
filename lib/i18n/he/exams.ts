// Hebrew of lib/i18n/fr/exams.ts. The section names are the glossary's and
// match the Hebrew list titles (מילים, מילות קישור, השלמת משפטים, ניסוח מחדש);
// a mock exam is a « סימולציה ». Durations by glossary rule 7 (« 24 דק' »,
// « 5:52 שע' »). The keys are stored data: never translated.

import type { ExamsMessages } from "../fr/exams.ts";

export const exams = {
  names: {
    amirnet: "אמירנט — אנגלית",
    // Never shown in the Hebrew version (YAEL is hidden there), kept for the shape.
    yael: "יעל — עברית"
  },
  sections: {
    vocabulary: {
      label: "מילים",
      description: "אוצר המילים שנבחן בהשלמת משפטים."
    },
    connectors: {
      label: "מילות קישור",
      // The relations are the card tags' own words (glossary, « Card tags »).
      description: "מילים שמקשרות בין חלקי המשפט: ניגוד, סיבה, תנאי…"
    },
    completion: {
      label: "השלמת משפטים",
      description: "משפט עם מילה חסרה ו-4 אפשרויות."
    },
    restatement: {
      label: "ניסוח מחדש",
      description: "משפט ו-4 ניסוחים חלופיים: רק אחד מהם שומר על המשמעות."
    }
  },
  mock: {
    numbered: (number: number) => `סימולציה ${number}`,
    complete: "סימולציה מלאה",
    mixedPart: "השלמת משפטים וניסוח מחדש",
    minutes: (minutes: number) => `${minutes} דק'`,
    /** « 1 שע' », « 5:28 שע' » (minutes 0…59). */
    hours: (hours: number, minutes: number) =>
      minutes ? `${hours}:${String(minutes).padStart(2, "0")} שע'` : `${hours} שע'`
  }
} satisfies ExamsMessages;
