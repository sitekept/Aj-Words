// Hebrew of lib/i18n/fr/history.ts. « Test » there covers every mode, hence
// « תרגול » (« היסטוריית התרגולים »). The mode keys are stored QuizMode
// values: only the values are translated, in this screen's own short wording.

import type { HistoryMessages } from "../fr/history.ts";

export const history = {
  eyebrow: "תוצאות",
  title: "היסטוריית התרגולים",
  progressTitle: "התקדמות",
  sessionsChart: (sessions: number, latestScore: number) =>
    `הציון בכל תרגול, מהישן לחדש, לאורך ${
      sessions === 1 ? "תרגול אחד" : `${sessions} תרגולים`
    }. הציון האחרון: ${latestScore} אחוז.`,
  sessionBarTitle: (score: number, date: string) => `${score}% — ${date}`,
  hardestTitle: "המונחים הקשים ביותר",
  hardestList: "המונחים עם הכי הרבה טעויות",
  missed: (count: number) => (count === 1 ? "טעות אחת" : `${count} טעויות`),
  dueTitle: "לחזרה ב-7 הימים הקרובים",
  // The French says « cartes »: these are the words due (« מונחים לחזרה »).
  dueChart: (total: number, days: Array<{ label: string; count: number }>) =>
    `${
      total === 1 ? "מונח אחד" : `${total} מונחים`
    } לחזרה ב-7 הימים הקרובים. ${days
      .map((day) => `${day.label}: ${day.count}`)
      .join(", ")}.`,
  // The label is « היום », « מחר », a weekday or a date: put first, it needs
  // no preposition.
  dueDayTitle: (count: number, label: string) =>
    `${label}: ${count === 1 ? "מונח אחד" : `${count} מונחים`} לחזרה`,
  scoreAria: (score: number) => `${score} אחוז`,
  correctOf: (correct: number, total: number) =>
    `תשובות נכונות: ${correct} מתוך ${total}`,
  review: "צפייה",
  empty: "עדיין אין תרגולים.",
  modes: {
    written: "בכתיבה",
    choice: "בוחן אמריקאי",
    mixed: "מעורב",
    test: "מבחן עצמי",
    "full-review": "חזרה על הכול",
    exam: "מבחן על זמן"
  }
} satisfies HistoryMessages;
