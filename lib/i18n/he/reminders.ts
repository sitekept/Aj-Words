// Hebrew of lib/i18n/fr/reminders.ts. Neutral plural; buttons are verbal nouns
// (glossary, rule 2). « rappel » is « תזכורת », « notification » « התראה » (the
// word of iOS and Android), « la petite séance » « התרגול היומי ».
// `satisfies` makes a missing or extra key a compile error.

import type { RemindersMessages } from "../fr/reminders.ts";

export const reminders = {
  offer: {
    title: "תזכורת אחת ביום?",
    body: "התראה כשהתרגול היומי שלכם מוכן. בימים שכבר תרגלתם בהם לא תישלח התראה.",
    needsAccount: "צריך חשבון: בו נשמרת השעה שבחרתם.",
    yes: "כן",
    notNow: "לא עכשיו",
    declined: "בסדר. אפשר להפעיל תזכורת בכל זמן, תחת \"החשבון שלי\"."
  },
  account: {
    title: "קודם כול, חשבון",
    body: "בחשבון נשמרות שעת התזכורת וההתקדמות שלכם.",
    ready: "החשבון מוכן. נשאר רק להפעיל את התזכורת."
  },
  install: {
    title: "קודם כול, מסך הבית",
    body: "ב-iPhone וב-iPad התזכורות עובדות רק באפליקציה שנוספה למסך הבית.",
    stepsLabel: "השלבים להוספת Mila",
    next: "אחר כך פתחו את Mila מהסמל החדש, התחברו והפעילו את התזכורת תחת \"החשבון שלי\".",
    done: "הבנתי"
  },
  setting: {
    title: "תזכורת יומית",
    off: "התראה כשהתרגול היומי שלכם מוכן. בימים שכבר תרגלתם בהם לא תישלח התראה.",
    signedOut: "התחברו כדי לקבל תזכורת.",
    stop: "הפסקת התזכורת",
    stopped: "התזכורת הופסקה.",
    stopFailed: "לא ניתן להפסיק את התזכורת. בדקו את החיבור לאינטרנט ונסו שוב."
  },
  hourLabel: "שעת התזכורת",
  hour: (hour: number) => `${hour}:00`,
  activate: "הפעלת התזכורת",
  save: "שמירה",
  working: "רק רגע…",
  on: (hour: number) => `התזכורת פעילה: פעם ביום, בסביבות ${hour}:00.`,
  dismissed: "התזכורת לא הופעלה. אפשר להפעיל אותה בכל זמן, תחת \"החשבון שלי\".",
  denied: "הדפדפן חוסם את ההתראות של Mila. אפשר לאשר אותן בהגדרות הדפדפן.",
  failed: "לא ניתן להפעיל את התזכורת. בדקו את החיבור לאינטרנט ונסו שוב.",
  oldIos: "לתזכורות נדרשת גרסת iOS 16.4 ומעלה.",
  unsupported: "הדפדפן הזה לא תומך בתזכורות.",
  notification: {
    ready: (cards: number, minutes: number) =>
      `התרגול היומי שלכם מוכן: ${cards === 1 ? "כרטיסייה אחת" : `${cards} כרטיסיות`}, בערך ${minutes === 1 ? "דקה" : `${minutes} דקות`}.`,
    readyPlain: "התרגול היומי שלכם מוכן."
  }
} satisfies RemindersMessages;
