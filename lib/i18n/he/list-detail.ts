// Hebrew of lib/i18n/fr/list-detail.ts. Gender-neutral plural (« הוסיפו »),
// buttons as verbal nouns (« עריכת הרשימה »), the help of the study modes in
// the impersonal plural present (« מקלידים את התשובה »). The mode labels are
// the glossary's « Study modes » table. `satisfies` makes a missing or extra
// key a compile error.

import type { ListDetailMessages } from "../fr/list-detail.ts";

export const listDetail = {
  back: "רשימות",
  defaultLanguage: "אוצר מילים",
  listen: (text: string) => `השמעת "${text}"`,
  reset: "איפוס ההתקדמות",
  editList: "עריכת הרשימה",
  deleteList: "מחיקת הרשימה",
  upToDate: "אין כרגע מונחים לחזרה — הכול מעודכן",
  direction: {
    label: "כיוון השאלות",
    forward: "מונח ← פירוש",
    reverse: "פירוש ← מונח"
  },
  modes: {
    label: "מצבי תרגול",
    review: (due: number) => `חזרה יומית (${due})`,
    test: "מבחן עצמי",
    reviewHint: "קודם המונחים לחזרה של היום",
    testHint: "בוחן מהיר על הרשימה",
    flashcards: "כרטיסיות",
    flashcardsHint: "הופכים ומחליקים",
    written: "בוחן בכתיבה",
    writtenHint: "מקלידים את התשובה",
    choice: "בוחן אמריקאי",
    choiceHint: "4 אפשרויות",
    mixed: "בוחן מעורב",
    mixedHint: "שאלות פתוחות ואמריקאיות",
    fullReview: "חזרה על הכול",
    fullReviewHint: "כל הרשימה",
    exam: "מבחן על זמן",
    examHint: "בקצב של המבחן"
  },
  needFourAnswers:
    "מצבי התרגול עם שאלות אמריקאיות דורשים לפחות 4 תשובות שונות ברשימה, בצד של התשובות.",
  help: {
    summary: "מה עושים בכל מצב תרגול?",
    reviewTerm: "חזרה יומית",
    review:
      "קודם מתרגלים את המונחים לחזרה של היום, ואחר כך את המונחים שעוד לא בשליטה.",
    flashcards:
      "כרטיסיות שהופכים: מחליקים ימינה אם זה בשליטה, ושמאלה אם זה לחזרה.",
    // « Accents » of the French checker: in Hebrew, the niqqud (the checker
    // ignores both).
    written: (options: {
      authored: "restatement" | "traps" | null;
      markedUp: boolean;
    }) =>
      `מקלידים את התשובה. ניקוד ואותיות גדולות לא נבדקים, אבל הכתיב חייב להיות מדויק.${
        options.authored === "restatement"
          ? " שאלות ניסוח מחדש נשארות אמריקאיות: את המשפט בוחרים, לא מקלידים."
          : options.authored === "traps"
            ? " שאלות עם מסיחים נשארות אמריקאיות: את התשובה בוחרים, לא מקלידים."
            : ""
      }${
        options.markedUp
          ? " כשהתשובה היא נוסחה או קוד, השאלה נשארת אמריקאית: מקלידים רק את השם."
          : ""
      }`,
    choice: "בוחרים את התשובה מתוך 4 אפשרויות.",
    mixed: (options: {
      choiceOnly: boolean;
      authored: "restatement" | "traps" | null;
    }): string =>
      options.choiceOnly
        ? options.authored === "restatement"
          ? "ברשימה הזו כל השאלות אמריקאיות: את המשפט בוחרים, לא מקלידים."
          : "ברשימה הזו כל השאלות אמריקאיות: בשאלות עם מסיחים בוחרים את התשובה, לא מקלידים אותה."
        : options.authored === "restatement"
          ? "שאלות אמריקאיות ושאלות פתוחות מתחלפות משאלה לשאלה; שאלות ניסוח מחדש תמיד נשארות אמריקאיות."
          : options.authored === "traps"
            ? "שאלות אמריקאיות ושאלות פתוחות מתחלפות משאלה לשאלה; שאלות עם מסיחים תמיד נשארות אמריקאיות."
            : "שאלות אמריקאיות ושאלות פתוחות מתחלפות משאלה לשאלה.",
    fullReview: "עוברים על כל הרשימה בסדר אקראי, בלי קשר למועדי החזרה.",
    // « שאלה » is feminine: « שאלה אחת … אמריקאית », « 8 שאלות … אמריקאיות ».
    exam: (seriesLength: number, secondsPerQuestion: number) =>
      `סבב של ${
        seriesLength === 1 ? "שאלה אחת" : `${seriesLength} שאלות`
      } בקצב של המבחן (${
        secondsPerQuestion === 1 ? "שנייה אחת" : `${secondsPerQuestion} שניות`
      } לשאלה), ${
        seriesLength === 1 ? "אמריקאית" : "אמריקאיות"
      } כשאפשר. כשהזמן נגמר, הסבב נעצר, והשאלות שנשארו ללא תשובה לא נספרות בהתקדמות שלכם.`,
    restatementNote:
      "כאן כל שאלה מציגה משפט ו-4 ניסוחים מחדש שלו: רק אחד מהם שומר על המשמעות של המשפט.",
    directionNote:
      "כיוון השאלות שלמעלה (מונח ← פירוש, או להפך) נשמר לרשימה הזו."
  },
  words: {
    eyebrow: "תוכן הרשימה",
    title: "מונחים",
    add: "הוספת מונח",
    search: "חיפוש מונח",
    filterLabel: "סינון המונחים לפי סטטוס",
    filters: {
      all: "הכול",
      new: "חדשים",
      learning: "בלמידה",
      mastered: "בשליטה"
    },
    shown: (visible: number, total: number) =>
      `${visible === 1 ? "מונח אחד" : `${visible} מונחים`} מתוך ${total}`,
    edit: (word: string) => `עריכת ${word}`,
    delete: (word: string) => `מחיקת ${word}`,
    /** window.confirm before deleting a word. */
    confirmDelete: (word: string) => `למחוק את "${word}" מהרשימה הזו?`,
    noMatch: "אין מונחים מתאימים",
    noMatchHint: "נסו חיפוש אחר, או נקו את המסננים.",
    clearFilters: "ניקוי המסננים",
    emptyTitle: "אין מונחים ברשימה הזו",
    emptyHint: "הוסיפו כאן מונחים כדי להתחיל לתרגל אותה.",
    /** Quotes the footer's button, shell.feedback: « שליחת משוב ». */
    emptyCurated:
      "הרשימה הזו הגיעה ריקה עם האפליקציה. דווחו על כך דרך \"שליחת משוב\"."
  },
  ringTotal: (total: number) => `מתוך ${total}`
} satisfies ListDetailMessages;
