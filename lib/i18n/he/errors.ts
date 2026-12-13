// Hebrew of lib/i18n/fr/errors.ts (app/error.tsx, app/global-error.tsx).
// Mila is feminine (« אפליקציה »): « Mila נעצרה ». `<1>…</1>` is the bold
// first sentence. `satisfies` makes a missing or extra key a compile error.

import type { ErrorsMessages } from "../fr/errors.ts";

export const errors = {
  page: {
    eyebrow: "אירעה שגיאה",
    title: "Mila נעצרה פתאום",
    listsSafe:
      "<1>הרשימות שלכם לא נפגעו.</1> הן שמורות בדפדפן הזה, לא בדף הזה — ניסיון חוזר לא ימחק אותן.",
    progressSafe:
      "<1>ההתקדמות שלכם לא נפגעה.</1> היא שמורה בדפדפן הזה, לא בדף הזה — ניסיון חוזר לא ימחק אותה.",
    retry: "ניסיון חוזר",
    diagnostic: "שמירת דוח אבחון",
    hint: (build: string, digest: string) =>
      `אם זה יקרה שוב, דווחו על כך וציינו מה עשיתם רגע לפני כן, וצרפו את דוח האבחון שלמעלה אם שמרתם אותו. גרסה ${build}${digest ? ` · ${digest}` : ""}.`,
    feedback: "שליחת משוב"
  },
  global: {
    title: "Mila לא הצליחה להיפתח",
    body: (digest: string) =>
      `הרשימות שלכם עדיין שמורות בדפדפן הזה. נסו שוב, או טענו מחדש את הדף.${digest ? ` (${digest})` : ""}`,
    retry: "ניסיון חוזר"
  }
} satisfies ErrorsMessages;
