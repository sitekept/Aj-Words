// Hebrew of lib/i18n/fr/motivation.ts. Gender-neutral plural or impersonal
// present (« ממשיכים ככה! »), never a gendered singular.
//
// Toasts are TEMPLATES: `{n}` is the count (10, 20, 30…, always a plural:
// « {n} מונחים »). Fifteen different sentences, as in French — no two may
// read as the same phrase. The encouragements stay calm and sincere.

import type { MotivationMessages } from "../fr/motivation.ts";

export const motivation = {
  toasts: {
    alreadyN: "כבר {n} מונחים, אתם מתקדמים יפה!",
    counterN: "{n} מונחים מאחוריכם, התמדה יפה!",
    bravoN: "כל הכבוד, תרגלתם {n} מונחים!",
    everyWordN: "כל מונח נחשב, וכבר יש לכם {n}.",
    dDayN: "עוד {n} מונחים לקראת יום המבחן!",
    solidN: "{n} מונחים: אתם בונים בסיס חזק.",
    pace: "שומרים על הקצב, לא מוותרים!",
    littleByLittle: "לאט לאט, אוצר המילים שלכם גדל.",
    effortsPay: "המאמץ משתלם, ממשיכים ככה!",
    wordAfterWord: "מילה אחרי מילה, ההכנה למבחן מתקדמת!",
    memory: "רצף יפה! הזיכרון שלכם יודה לכם.",
    energy: "שמרו על האנרגיה, רואים את ההתקדמות!",
    constancy: "איזו עקביות, כל הכבוד!",
    sinking: "זה נקלט! ממשיכים באותה תנופה.",
    milestone: "עוד אבן דרך, כל הכבוד!"
  },
  encouragements: {
    noPanic: "בלי לחץ: מכל טעות לומדים מונח.",
    hardestPart: "הכי קשה זה להתחיל — ואת זה כבר עשיתם.",
    tomorrow: "עשו עוד סבב מחר, ותראו את ההבדל.",
    todaysMistakes: "הטעויות של היום הן התרגול של מחר.",
    missedThenFixed: "מונח שטעיתם בו ואז תיקנתם נשאר לרוב בזיכרון טוב יותר.",
    startingPoint: "הציון הזה הוא רק נקודת התחלה.",
    knowWhat: "עכשיו אתם יודעים בדיוק על מה לעבוד.",
    regularity: "ההתמדה חשובה יותר מהציון של היום.",
    closer: "כל סבב מקרב אתכם ליום המבחן, גם הסבב הזה.",
    everyone: "כולם טועים בהתחלה: המשיכו הלאה."
  }
} satisfies MotivationMessages;
