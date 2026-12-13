// Hebrew of lib/i18n/fr/progress.ts. The status keys (new / learning /
// mastered) are stored data: only the values are translated. The badge of one
// word is singular (« חדש »), the counter of the summary plural (« חדשים »).

import type { ProgressMessages } from "../fr/progress.ts";

export const progress = {
  status: {
    new: "חדש",
    learning: "בלמידה",
    mastered: "בשליטה"
  },
  summary: {
    label: "התקדמות בלמידה",
    mastered: "בשליטה",
    learning: "בלמידה",
    fresh: "חדשים"
  }
} satisfies ProgressMessages;
