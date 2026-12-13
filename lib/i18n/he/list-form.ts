// Hebrew of lib/i18n/fr/list-form.ts (create or edit a list, authoring build).
// Gender-neutral plural; « mot » is « מונח » (glossary §3). `satisfies` makes
// a missing or extra key a compile error.

import type { ListFormMessages } from "../fr/list-form.ts";

export const listForm = {
  createTitle: "יצירת רשימה",
  editTitle: "עריכת הרשימה",
  cancel: "ביטול",
  save: "שמירה",
  titleLabel: "שם הרשימה",
  titlePlaceholder: "אוצר מילים באנגלית",
  languageLabel: "שפה",
  languagePlaceholder: "אנגלית",
  courseLabel: "קורס",
  coursePlaceholder: "מתמטיקה, פיזיקה…",
  courseHint: "לא חובה: הרשימה תסודר יחד עם שאר הרשימות של אותו קורס.",
  /** Heading of the paste section (glossary: « Termes » → « תוכן הרשימה »). */
  terms: "תוכן הרשימה",
  pasteHelp:
    "הדביקו את השורות שייצאתם מ-Quizlet, עם טאב בין כל מונח לפירוש שלו.",
  pasteLabel: "שורות לייבוא",
  /** Two example lines: an English term, a tab, its Hebrew meaning. */
  pastePlaceholder: "however\tאולם\ntherefore\tלכן",
  /** « שורה » is feminine: « שורה אחת לא תקינה ». */
  invalidLines: (lines: readonly number[]) =>
    `${lines.length === 1 ? "שורה אחת לא תקינה" : `${lines.length} שורות לא תקינות`}: ${lines
      .slice(0, 5)
      .join(", ")}${lines.length > 5 ? ", …" : ""}`,
  validPairs: (count: number) =>
    count === 1 ? "זוג תקין אחד" : `${count} זוגות תקינים`,
  wordsEyebrow: "מונחים",
  wordsCount: (count: number) =>
    count === 1 ? "מונח אחד ברשימה הזו" : `${count} מונחים ברשימה הזו`,
  wordsHelp: "הוסיפו מונחים ישירות לרשימה הזו.",
  addWord: "הוספת מונח"
} satisfies ListFormMessages;
