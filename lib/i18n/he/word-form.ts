// Hebrew of lib/i18n/fr/word-form.ts (add or edit a card). « mot » is « מונח »,
// « traduction » is « פירוש » (glossary §3). The placeholders are one example
// card, a statistics term. `satisfies` makes a missing or extra key a compile
// error.

import type { WordFormMessages } from "../fr/word-form.ts";

export const wordForm = {
  addTitle: "הוספת מונח",
  editTitle: "עריכת המונח",
  cancel: "ביטול",
  save: "שמירה",
  wordLabel: "מונח",
  wordPlaceholder: "חציון",
  translationLabel: "פירוש",
  translationPlaceholder: "הערך האמצעי",
  noteLabel: "הערה",
  notePlaceholder: "תזכורת או הבחנה (לא חובה)",
  exampleLabel: "משפט לדוגמה",
  examplePlaceholder: "החציון של 2, 5, 9 הוא 5",
  /** « תשובות » is feminine: the two hints agree with it and with « תגיות ». */
  altAnswersLabel: "תשובות נוספות שמתקבלות",
  altAnswersPlaceholder: "הערך שבאמצע, האיבר האמצעי",
  altAnswersHint: "מופרדות בפסיקים; מתקבלות גם בבוחן בכתיבה",
  tagsLabel: "תגיות",
  tagsPlaceholder: "מדדי מרכז, יחידה 1",
  tagsHint: "מופרדות בפסיקים"
} satisfies WordFormMessages;
