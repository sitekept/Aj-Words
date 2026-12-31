// Hebrew of lib/i18n/fr/coach.ts (components/coach/). Neutral plural, verbal
// nouns on buttons: docs/hebrew-version/glossary.md.

import type { CoachMessages } from "../fr/coach.ts";

export const coach = {
  meaning: "פירוש התשובה שלכם: <1/>",

  ask: "שאלה למאמן",
  name: "המאמן שלכם",
  home: {
    title: "המאמן שלכם",
    text: "טעיתם בבוחן? לחצו על \"שאלה למאמן\" מתחת לתשובה ותקבלו הסבר לטעות.",
    example: "דוגמה",
    exampleAnswer: "תרגמתם את המילה \"however\" כ\"לכן\".",
    exampleCoach: "המילה \"לכן\" מציגה תוצאה. המילה \"however\" מציגה ניגוד, כמו \"עם זאת\"."
  },
  waiting: "מחפשים הסבר…",
  tip: "טיפ",
  // The button is quiz.actions.iWasRight.
  acceptable: "נראה שלתשובה שלכם אותה משמעות. אם אתם מסכימים, בחרו \"צדקתי\".",
  nothing: "אין הסבר אמין לכרטיסייה הזו.",
  byAi: "נכתב על ידי בינה מלאכותית וייתכנו טעויות.",
  simulated: "תשובה מדומה",

  signIn: {
    lead: "התחברו כדי לקבל הסבר.",
    action: "התחברות"
  },

  consent: {
    title: "לבקש הסבר מבינה מלאכותית?",
    lead: "הכרטיסייה והתשובה שלכם נשלחות ל-Google, בלי השם שלכם.",
    reuse: "Google רשאית להשתמש בהן כדי לשפר את המוצרים שלה, וייתכן שאנשים יקראו אותן.",
    google: "השליחה מקובלת עליי.",
    adult: "מלאו לי 18 שנים ואינני באירופה בזמן השימוש ב-Mila.",
    confirm: "המשך",
    cancel: "ביטול"
  },

  limit: (count: number) => `ניצלתם את ${count} ההסברים של היום. חזרו מחר.`,

  errors: {
    quota: "יש עומס על המאמן. נסו שוב מאוחר יותר.",
    offline: "אין חיבור לאינטרנט. נסו שוב כשתהיו מחוברים.",
    "app-check": "המאמן לא זמין כרגע במכשיר הזה.",
    other: "המאמן לא מגיב. נסו שוב בעוד רגע."
  },

  report: {
    action: "דיווח",
    done: "תודה, הדיווח נשלח.",
    failed: "הדיווח לא נשלח. נסו שוב."
  }
} satisfies CoachMessages;
