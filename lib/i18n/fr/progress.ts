// Texts of components/ProgressSummary.tsx and components/StatusBadge.tsx.
// Conventions: docs/hebrew-version/i18n-api.md.

import type { LearningStatus } from "../../../types/vocabulary.ts";

export const progress = {
  /** StatusBadge: the badge of a word. The keys are persisted `status` data and CSS classes (`status-${status}`). */
  status: {
    new: "Nouveau",
    learning: "En cours",
    mastered: "Acquis"
  } satisfies Record<LearningStatus, string>,
  summary: {
    /** aria-label of the three counters under a list's header and on its card. */
    label: "Progression d'apprentissage",
    mastered: "Acquis",
    learning: "En cours",
    fresh: "Nouveaux"
  }
};

export type ProgressMessages = typeof progress;
