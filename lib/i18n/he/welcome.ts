// Hebrew of lib/i18n/fr/welcome.ts — the welcome screen (ExamPicker). Neutral
// plural (« בחרו »). « Listes personnalisées » is « קורסים » in Hebrew, and
// AMIRNET is English → Hebrew there (« אנגלית »).

import type { WelcomeMessages } from "../fr/welcome.ts";

export const welcome = {
  // The app's name stays Latin (glossary rule 8), as shell.brand does.
  brand: "Mila",
  title: "ברוכים הבאים",
  changeTitle: "החלפת נושא",
  intro:
    "תרגלו את אוצר המילים ואת השאלות של מבחני המרכז הארצי לבחינות ולהערכה, בקצב שלכם. הכול נשאר במכשיר שלכם.",
  introNext:
    "תרגלו את אוצר המילים ואת השאלות של מבחני המרכז הארצי לבחינות ולהערכה, בקצב שלכם. בלי חשבון, ההתקדמות נשארת במכשיר שלכם.",
  changeIntro: "בחרו מה לתרגל עכשיו. ההתקדמות שלכם נשמרת בכל הנושאים.",
  question: "מה רוצים לתרגל?",
  choices: {
    amirnet: {
      name: "אמירנט",
      language: "אנגלית",
      description:
        "מבחן האנגלית של המרכז הארצי לבחינות ולהערכה, שקובע את רמת האנגלית שלכם באוניברסיטה."
    },
    // Never shown in the Hebrew version (YAEL is hidden there), kept for the shape.
    yael: {
      name: "יעל",
      language: "עברית",
      description:
        "מבחן העברית של המרכז הארצי לבחינות ולהערכה, לקבלה לאוניברסיטה כשעברית אינה שפת האם שלכם."
    },
    perso: {
      name: "קורסים",
      language: "הקורסים שלכם",
      description: "הקורסים, המונחים והנוסחאות שלכם: כל מה שעוד רוצים ללמוד."
    }
  },
  /** `held`: the sections or courses, already joined with « · ». « רשימה » is feminine. */
  listCount: (count: number, held: string) =>
    `${count === 1 ? "רשימה אחת" : `${count} רשימות`}${held ? ` · ${held}` : ""}`,
  current: "הבחירה הנוכחית",
  cancel: "ביטול",
  changeLater: "אפשר להחליף נושא בכל שלב."
} satisfies WelcomeMessages;
