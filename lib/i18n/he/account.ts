// Hebrew of lib/i18n/fr/account.ts. Neutral plural (« בחרו »), buttons as
// verbal nouns, questions as infinitives; terms from
// docs/hebrew-version/glossary.md. `satisfies` makes a missing or extra key a
// compile error.

import type { AccountMessages } from "../fr/account.ts";

export const account = {
  signIn: "התחברות",
  open: (firstName: string) => (firstName ? `החשבון שלי, ${firstName}` : "החשבון שלי"),

  errors: {
    closed: "ההתחברות בוטלה. אפשר לנסות שוב מתי שרוצים.",
    blocked: "הדפדפן חסם את החלון של Google. לחצו שוב: בדרך כלל זה מספיק.",
    network: "אין חיבור לאינטרנט, או שהוא חלש מדי. נסו שוב כשהחיבור יחזור.",
    domain: "ההתחברות עם Google לא פתוחה בכתובת הזאת. כל השאר ב-Mila עובד כרגיל.",
    "wrong-account": "זה לא החשבון שמחובר כאן. נסו שוב ובחרו את אותו חשבון Google.",
    storage:
      "אין מספיק מקום במכשיר הזה כדי לשמור בצד את ההתקדמות הנוכחית. שום דבר לא השתנה. פנו מעט מקום ונסו שוב.",
    unknown:
    "לא התקבלה מ-Google התשובה הצפויה. אם יש לכם חוסם פרסומות, השביתו אותו עבור Mila ונסו שוב."
  },
  notices: {
    "session-ended":
      "תוקף ההתחברות פג. ההתקדמות שלכם עדיין במכשיר הזה: התחברו שוב כדי לשמור אותה בחשבון.",
    "account-deleted":
      "החשבון שלכם נמחק ממכשיר אחר. ההתקדמות שלכם עדיין במכשיר הזה.",
    "data-deleted": "החשבון והנתונים שלו נמחקו. ההתקדמות שלכם נשארת במכשיר הזה."
  },

  signInTitle: "ההתקדמות שלכם בכל מקום",
  signInBody:
    "עם חשבון Google מוצאים את ההתקדמות בכל המכשירים. גם בלי חשבון, הכול ב-Mila פתוח.",
  inviteBody: "היא תחכה לכם בטלפון ובמחשב. לא חובה.",
  google: "המשך עם Google",
  signingIn: "מתחברים…",
  signingInHint: "סיימו את ההתחברות בחלון של Google.",
  activityNotice: "היוצר של Mila רואה את פעילות התרגול שלכם, כדי לשפר את האפליקציה.",

  askTitle: "להוסיף את ההתקדמות שבטלפון הזה לחשבון שלכם?",
  askBody: "זה מה שתורגל כאן בלי חיבור לחשבון. אם תענו לא, זה יישמר בצד ולא יוצג כאן יותר.",
  askExercise: "במקרה כזה גם התרגיל הנוכחי ייעצר.",
  askYes: "כן, להוסיף",
  askNo: "לא",

  profileTitle: "החשבון שלי",
  saving: {
    connecting: "מתחברים לחשבון…",
    saved: "ההתקדמות נשמרה",
    syncing: "שומרים…",
    offline: "אין חיבור: ההתקדמות תישלח מאוחר יותר",
    refused: "חלק מההתקדמות לא נשמר בחשבון. הוא נשאר במכשיר הזה."
  },
  signOut: "התנתקות",
  signingOut: "מתנתקים…",
  deleteData: "מחיקת הנתונים שלי",

  deleteTitle: "למחוק את הנתונים שלי?",
  deleteBody:
    "חשבון Mila שלכם וכל מה שנשמר בו ברשת יימחקו. ההתקדמות שבמכשיר הזה נשארת כאן.",
  deleteForever: "אי אפשר לבטל את הפעולה. ייתכן ש-Google תבקש לאמת את החשבון.",
  deleteCancel: "ביטול",
  deleteConfirm: "מחיקה לצמיתות",
  deleteCancelled: "המחיקה בוטלה: שום דבר לא נמחק.",
  deleting: "מוחקים…",
  pendingTitle: "המחיקה לא הסתיימה",
  pendingBody: "המחיקה נעצרה באמצע. סיימו אותה כדי למחוק את מה שנשאר.",
  pendingCancelled: "החלון של Google נסגר לפני הסוף.",
  pendingFinish: "סיום המחיקה",

  bannerSignIn: "התחברות מחדש",
  bannerAnswer: "מענה",
  bannerRetry: "ניסיון נוסף",
  bannerFinish: "סיום"
} satisfies AccountMessages;
