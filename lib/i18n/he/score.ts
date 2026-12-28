// Hebrew of lib/i18n/fr/score.ts — the result screen (ScoreScreen). Neutral
// plural (« עברו על… »). A mock exam is a « סימולציה », a Chrono examen run a
// « סבב ». The keys of the two label tables are stored values.

import type { ScoreMessages } from "../fr/score.ts";

export const score = {
  quitExercise: "יציאה מהתרגול",
  title: "התוצאה",
  modeLabels: {
    written: "בוחן בכתיבה",
    choice: "בוחן אמריקאי",
    mixed: "בוחן מעורב",
    test: "מבחן עצמי",
    "full-review": "חזרה על הכול",
    exam: "מבחן על זמן"
  },
  questionTypeLabels: {
    written: "שאלה פתוחה",
    choice: "שאלה אמריקאית"
  },
  /** `unansweredLabel` is `unanswered(n)` below: « 3 שאלות ללא תשובה ». */
  timeUpAnnouncement: (correct: number, total: number, unansweredLabel: string) =>
    `הזמן נגמר. ${correct} מתוך ${total}, ${unansweredLabel}.`,
  timeUpMock: "הזמן נגמר: הסימולציה נעצרה כשהשעון הגיע לאפס.",
  timeUpSeries: "הזמן נגמר: הסבב נעצר כשהשעון הגיע לאפס.",
  stopped: "הסימולציה נעצרה: השאלות שנותרו נחשבות כשאלות ללא תשובה.",
  ringLabel: (percent: number) => `${percent} אחוז מהתשובות נכונות`,
  rewardTop: "מרשים!",
  rewardGood: "עבודה יפה מאוד!",
  rewardOther: "כל הכבוד, יש התקדמות!",
  nudgeMistakesMock:
    "עברו על המונחים לחזרה שלמטה, ואז נסו סימולציה נוספת עם \"התחלה מחדש\".",
  nudgeMistakesCourseExam:
    "עברו על פתרון השאלות שטעיתם בהן למטה, ואז נסו שוב עם \"התחלה מחדש\".",
  nudgeMistakes:
    "עברו על המונחים לחזרה שלמטה, ואז התחילו סבב חדש עם \"התחלה מחדש\".",
  nudgeUnansweredMock:
    "חלק מהשאלות נשארו ללא תשובה: במבחן האמיתי, ניחוש עדיף על שאלה שנשארת ריקה.",
  nudgeUnanswered:
    "הזמן לא הספיק: אל תהססו לדלג על שאלה קשה עם \"אין לי מושג\".",
  /** « 3 תשובות נכונות מתוך 5 »; « תשובה » is feminine. */
  correctSummary: (correct: number, total: number) =>
    correct === 1
      ? `תשובה נכונה אחת מתוך ${total}`
      : `${correct} תשובות נכונות מתוך ${total}`,
  wordsToReview: (count: number) =>
    count === 1 ? "מונח אחד לחזרה" : `${count} מונחים לחזרה`,
  questionsToReview: (count: number) =>
    count === 1 ? "שאלה אחת לחזרה" : `${count} שאלות לחזרה`,
  noMistake: "אין טעויות",
  noAnswerGiven: "לא ניתנה אף תשובה",
  allCorrect: "הכול נכון",
  unanswered: (count: number) =>
    count === 1 ? "שאלה אחת ללא תשובה" : `${count} שאלות ללא תשובה`,
  /**
   * Signed badge (glossary rule 5): « +3 מונחים בשליטה ». The left-to-right
   * mark keeps the sign on the left of its digit in the right-to-left line
   * (without it the badge reads « 3+ »).
   */
  gained: (count: number) =>
    `\u200e+${count} ${count === 1 ? "מונח" : "מונחים"} בשליטה`,
  repeat: "התחלה מחדש",
  backToList: "חזרה לרשימה",
  backToLists: "חזרה לרשימות",
  insights: {
    title: "מצב ההתקדמות",
    frequentErrors: "טעויות חוזרות",
    frequentErrorsEmpty: "לא נמצאו טעויות חוזרות.",
    learning: "עדיין בלמידה",
    learningEmpty: "אין בתוצאה הזו מונחים בלמידה.",
    mastered: "עכשיו בשליטה",
    masteredEmpty: "עדיין לא נוספו מונחים בשליטה."
  },
  correctHeading: "תשובות נכונות",
  correctEmpty: "עדיין אין תשובות נכונות.",
  mistakesHeading: "טעויות",
  mistakesEmpty: "אין טעויות.",
  detailHeading: "פירוט התשובות",
  /** The verdict chip of one answer in « פירוט התשובות ». */
  attemptCorrect: "נכון",
  attemptWrong: "טעות",
  courseExam: {
    title: "פתרון",
    question: (number: number) => `שאלה ${number}`,
    explanation: "הסבר",
    unanswered: "ללא תשובה"
  },
  yourAnswer: "התשובה שלכם",
  rightAnswer: "תשובה נכונה",
  /** Before the pair, in the correction line: « תיקון: X = Y ». */
  correction: "תיקון:",
  reviewHeading: "מונחים לחזרה",
  reviewEmpty: "אין מונחים לחזרה.",
  dontKnow: "אין לי מושג",
  noAnswer: "ללא תשובה"
} satisfies ScoreMessages;
