// Texts of components/TestHistory.tsx: the statistics and the history of the
// tests of a list. Conventions: docs/hebrew-version/i18n-api.md.

import type { QuizMode } from "../../quiz-modes.ts";

export const history = {
  eyebrow: "Résultats",
  title: "Historique des tests",
  progressTitle: "Progression",
  /** Chart of the score of each session (screen readers). */
  sessionsChart: (sessions: number, latestScore: number) =>
    `Score par session, de la plus ancienne à la plus récente, sur ${sessions} ${
      sessions <= 1 ? "session" : "sessions"
    }. Dernier score ${latestScore} pour cent.`,
  /** Tooltip of one bar of that chart. */
  sessionBarTitle: (score: number, date: string) => `${score}% — ${date}`,
  hardestTitle: "Mots les plus difficiles",
  hardestList: "Mots les plus souvent manqués",
  /** Screen readers: how often a word was missed. */
  missed: (count: number) => `manqué ${count} fois`,
  dueTitle: "À revoir sous 7 jours",
  /** Chart of the cards due in the next days; `days`: label and count of the days that have some. */
  dueChart: (total: number, days: Array<{ label: string; count: number }>) =>
    `${total} ${
      total <= 1 ? "carte à revoir" : "cartes à revoir"
    } dans les 7 prochains jours. ${days
      .map((day) => `${day.label}: ${day.count}`)
      .join(", ")}.`,
  /** Tooltip of one day of that chart. */
  dueDayTitle: (count: number, label: string) => `${count} à revoir ${label}`,
  /** Screen readers: the score of a past test (the percent sign is drawn beside it). */
  scoreAria: (score: number) => `${score} pour cent`,
  /** Under the mode of a past test: « 7 / 10 justes ». */
  correctOf: (correct: number, total: number) => `${correct} / ${total} justes`,
  review: "Revoir",
  empty: "Aucun test pour l’instant.",
  /** A past test's mode (its own wording: not QuizRunner's nor ScoreScreen's). The keys are the persisted QuizMode values. */
  modes: {
    written: "Écrit",
    choice: "Choix multiple",
    mixed: "Mixte",
    test: "Me tester",
    "full-review": "Révision complète",
    exam: "Chrono examen"
  } satisfies Record<QuizMode, string>
};

export type HistoryMessages = typeof history;
