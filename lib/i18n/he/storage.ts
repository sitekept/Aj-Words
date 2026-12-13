// Hebrew of lib/i18n/fr/storage.ts. The first three are written into storage
// in the language of the moment and kept as data afterwards. The demo list's
// cards stay English → French (card content); its title says so. `satisfies`
// makes a missing or extra key a compile error.

import type { StorageMessages } from "../fr/storage.ts";

export const storage = {
  untitledList: "רשימה ללא שם",
  localCopy: (title: string) => `${title} (עותק מקומי)`,
  demo: {
    /** « ← » between two terms in a Hebrew string (glossary rule 9). */
    title: "הדגמה — אנגלית ← צרפתית",
    language: "אנגלית / צרפתית"
  },
  saveFailed: {
    full: "האחסון של הדפדפן שלכם מלא: השינויים האחרונים לא נשמרו. פנו מקום במכשיר הזה, ואז טענו מחדש את הדף.",
    fullCurated:
      "האחסון של הדפדפן שלכם מלא: השינויים האחרונים לא נשמרו. פנו מקום, ואז טענו מחדש את הדף.",
    other: "לא ניתן היה לשמור בדפדפן את השינויים האחרונים. טענו מחדש את הדף ונסו שוב.",
    otherCurated: "לא ניתן היה לשמור בדפדפן את השינויים האחרונים."
  }
} satisfies StorageMessages;
