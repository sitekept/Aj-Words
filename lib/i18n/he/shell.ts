// Hebrew of lib/i18n/fr/shell.ts. Gender-neutral plural (« בחרו »), never
// « בחר » / « בחרי »; terms from docs/hebrew-version/glossary.md (a mock exam
// is a « סימולציה », its parts « פרקים »). `satisfies` makes a missing or extra
// key a compile error.

import type { ShellMessages } from "../fr/shell.ts";

export const shell = {
  // The app's name stays Latin (glossary rule 8); lib/i18n-parity.test.ts
  // lists it among the texts that are not Hebrew on purpose.
  brand: "Mila",
  skipLink: "דילוג לתוכן",

  // Top bar
  home: "דף הבית",
  themeToggle: (theme: string) => `מראה: ${theme} (החלפה)`,
  themeLabels: {
    system: "לפי המערכת",
    light: "בהיר",
    dark: "כהה"
  },
  syncButton: "סנכרון",
  syncTitle: (status: string) => `סנכרון: ${status}`,
  /** Masculine singular: they agree with « סנכרון ». */
  syncStatusLabels: {
    disabled: "כבוי",
    connecting: "מתחבר…",
    syncing: "מתבצע…",
    synced: "מעודכן",
    error: "נכשל"
  },
  newList: "רשימה חדשה",

  // Notices
  sharedListsKept:
    "הרשימות המשותפות נשארות זמינות לכולם. ערכו את הרשימה או הוסיפו לה מונח כדי ליצור עותק מקומי משלכם.",
  localCopyCreated: "נוצר עותק מקומי לשינויים שלכם.",
  deleteListConfirm: (title: string) => `למחוק את "${title}" ואת כל המונחים שבה?`,

  // Welcome panel
  welcomeTitle: "למדו את המונחים שלכם בקצב קבוע ובריכוז",
  welcomeIntroEditable:
    "צרו רשימות מונחים, תרגלו אותן בכרטיסיות ובחנו את הזיכרון שלכם. הכול נשאר במכשיר שלכם.",
  welcomeIntroCurated:
    "בחרו רשימה, תרגלו אותה בכרטיסיות ובחנו את הזיכרון שלכם. הכול נשאר במכשיר שלכם.",
  welcomeIntroEditableNext:
    "צרו רשימות מונחים, תרגלו אותן בכרטיסיות ובחנו את הזיכרון שלכם. בלי חשבון, ההתקדמות נשארת במכשיר שלכם.",
  welcomeIntroCuratedNext:
    "בחרו רשימה, תרגלו אותה בכרטיסיות ובחנו את הזיכרון שלכם. בלי חשבון, ההתקדמות נשארת במכשיר שלכם.",
  createList: "יצירת רשימה",
  /** For 1 the bold tag holds « רשימה אחת » (glossary rule 5). */
  listsStored: (count: number) =>
    count === 1 ? "<1>רשימה אחת</1> שמורה" : `<1>${count}</1> רשימות שמורות`,
  listsAvailable: (count: number) =>
    count === 1 ? "<1>רשימה אחת</1> זמינה" : `<1>${count}</1> רשימות זמינות`,
  /**
   * Decorative bubbles: « אולם » (however), « לכן », « מחסור » (pénurie). The
   * French shows an English word; here every text needs a Hebrew letter.
   */
  // What the Hebrew version teaches: an English word (AMIRNET), its Hebrew
  // connector, a course term. The English one is not Hebrew on purpose.
  sceneBubbles: {
    a: "however",
    b: "לכן",
    c: "מחסור"
  },
  listLoading: "טוענים את הרשימה",

  // Mock-exam rules dialog (« סימולציה »)
  mockRules: {
    title: (examTitle: string, exam: string) => `${examTitle} — ${exam}`,
    cancel: "ביטול",
    resume: "המשך הסימולציה",
    start: "התחלת הסימולציה",
    summary: (questions: number, duration: string) =>
      `<1>${questions === 1 ? "שאלה אחת" : `${questions} שאלות`}</1> · <2>${duration}</2>`,
    asOnTheDay:
      "כמו ביום המבחן: תשובה אחת לכל שאלה, אין חזרה לשאלות קודמות, ובדיקת התשובות בסוף.",
    courseExam:
      "כמו ביום המבחן: תשובה אחת לכל שאלה, ופתרון מוסבר בסוף. שאלה שמדלגים עליה חוזרת בסוף. כדאי להכין דף ומחשבון.",
    courseSource: "נכתבה לפי מבחן קודם בקורס, עם מספרים אחרים. זה לא המבחן הרשמי.",
    /** The part labels are already Hebrew: no lowercasing. */
    parts: (
      parts: ReadonlyArray<{ label: string; count: number; duration: string }>
    ) =>
      `${parts.length === 1 ? "פרק אחד" : `${parts.length} פרקים`}, לכל אחד מהם שעון משלו: ${parts
        .map(
          (part) =>
            `${part.label} (${part.count === 1 ? "שאלה אחת" : `${part.count} שאלות`} ב-${part.duration})`
        )
        .join(", ")}. זמן שנשאר בפרק לא עובר לפרק הבא.`,
    unanswered:
      "שאלה שלא נענתה עד שהזמן נגמר נחשבת לטעות. השעון ממשיך לרוץ גם אם האפליקציה נסגרת.",
    pauseOrStop:
      "אפשר להשהות את הסימולציה (השאלה מוסתרת בזמן ההשהיה) או לעצור אותה: התשובות שלכם נבדקות, והשאלות שנותרו נספרות כשאלות ללא תשובה.",
    fullExam:
      "כל השאלות מכל הרשימות, בקצב הרשמי של כל פרק. התשובות שלכם נספרות בהתקדמות של כל רשימה.",
    officialFormat:
      "רק שאלות במתכונת הרשמית. התשובות שלכם נספרות בהתקדמות של הרשימות שמהן הן לקוחות."
  },
  mockScoreTitle: (exam: string, title: string) => `${exam} · ${title}`,

  // Reset-progress dialog (« séries » are streaks: « רצפים »)
  resetProgress: {
    title: "לאפס את ההתקדמות?",
    cancel: "ביטול",
    confirm: "איפוס",
    done: (title: string) => `ההתקדמות של "${title}" אופסה.`,
    /** `<1/>` is the list's title, in bold. */
    body: (wordCount: number) =>
      `כל הכרטיסיות של <1/> חוזרות למצב "חדש": הניסיונות, הרצפים, תזמון החזרות והיסטוריית התרגולים נמחקים. ${
        wordCount === 1 ? "המונח עצמו נשמר" : `${wordCount} המונחים עצמם נשמרים`
      }.`,
    irreversible: "אי אפשר לבטל את הפעולה."
  },

  // Footer
  version: (build: string) => `גרסה ${build}`,
  feedback: "שליחת משוב"
} satisfies ShellMessages;
