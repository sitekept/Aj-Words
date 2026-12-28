// Hebrew of lib/i18n/fr/library.ts — the library panel (ListLibrary). Neutral
// plural (« חזרו מחר »). A list item is a « מונח » (masculine), a list a
// « רשימה » (feminine), a mock exam a « סימולציה ».

import type { LibraryMessages } from "../fr/library.ts";

export const library = {
  eyebrow: "ספרייה",
  title: "רשימות",
  create: "רשימה חדשה",
  greeting: {
    title: "היי!",
    due: (count: number) =>
      count === 1 ? "מונח אחד מחכה לכם היום." : `${count} מונחים מחכים לכם היום.`,
    /** `<1/>` is the title of the list to start with, in bold. */
    next: "כדי להתחיל: <1/>",
    nothingDue: "אין כרגע מונחים לחזרה. התקדמו בקצב שלכם!",
    start: "התחלה",
    allDone: "הכול מעודכן להיום. חזרו מחר!"
  },
  current: {
    /** « תרגול קורסים ». */
    personalLabel: "תרגול",
    /** « מבחן אמירנט — אנגלית ». */
    examLabel: "מבחן",
    personalName: "קורסים",
    /** Shown after `examLabel`: « מבחן עדיין לא נבחר ». */
    none: "עדיין לא נבחר",
    change: "החלפת נושא",
    choose: "בחירת נושא"
  },
  mock: {
    title: "סימולציות",
    description: "במתכונת הרשמית, על זמן, עם בדיקה בסוף.",
    /** « 18 שאלות · 24 דק' »; « שאלה » is feminine. */
    meta: (count: number, duration: string) =>
      `${count === 1 ? "שאלה אחת" : `${count} שאלות`} · ${duration}`,
    paused: "בהשהיה",
    live: "בתהליך",
    last: (correct: number, total: number) => `תוצאה אחרונה: ${correct}/${total}`
  },
  otherLists: "רשימות נוספות",
  courseCount: (count: number) => (count === 1 ? "רשימה אחת" : `${count} רשימות`),
  courseExams: {
    count: (count: number) => (count === 1 ? "סימולציה אחת" : `${count} סימולציות`),
    title: (count: number) => `סימולציות (${count})`,
    description:
      "נכתבו לפי מבחנים משנים קודמות: אותם נושאים ואותה רמת קושי, עם שאלות ומספרים אחרים."
  },
  personalDescription: "הקורסים, המונחים והנוסחאות שלכם: כל מה שעוד רוצים ללמוד.",
  card: {
    wordCount: (count: number) => (count === 1 ? "מונח אחד" : `${count} מונחים`),
    language: (language: string) => ` · ${language}`,
    modified: (date: string) => `עודכנה ב-${date}`,
    /** Badge: « 3 לחזרה ». */
    due: (count: number) => `${count} לחזרה`,
    edit: (title: string) => `עריכת הרשימה ${title}`,
    delete: (title: string) => `מחיקת הרשימה ${title}`
  },
  empty: {
    title: "אין עדיין רשימות",
    text: "צרו רשימה, או הדביקו ישירות את המונחים שייצאתם מ-Quizlet. אחר כך תוכלו לתרגל אותה בכרטיסיות או במבחן עצמי.",
    create: "יצירת רשימה",
    curated:
      "הרשימות מגיעות עם האפליקציה, ובגרסה הזו לא הגיעה אף אחת. דווחו על כך דרך \"שליחת משוב\": מצדכם אין צורך לעשות דבר."
  }
} satisfies LibraryMessages;
