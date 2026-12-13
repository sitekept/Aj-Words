// Hebrew of lib/i18n/fr/install-guide.ts. Neutral plural; each step is an
// instruction, so a plural imperative (« פתחו », « הקישו »). The quoted menu
// labels are the browsers' own Hebrew wording (glossary, « Installation
// steps »); our own sentences say « אפליקציה ». Chrome's ⋮ menu is at the top
// LEFT: the browser's interface is mirrored in Hebrew.
// Each tag of the French entry appears exactly once.

import type { InstallGuideMessages } from "../fr/install-guide.ts";

export const installGuide = {
  summary: "הוספת האפליקציה לטלפון",
  intro:
    "סמל במסך הבית, תצוגה במסך מלא, והתרגול שלכם עובד גם בלי חיבור לאינטרנט. בלי חנות אפליקציות ובלי חשבון.",
  browserGroup: "דפדפן",
  safari: {
    stepsLabel: "השלבים ב-Safari",
    open: "פתחו את Mila ב-<1>Safari</1>.",
    share:
      "הקישו על הכפתור <1>שיתוף</1> <2/> (הריבוע עם החץ כלפי מעלה). אם הוא לא מופיע, הקישו קודם על <3>•••</3> ליד שורת הכתובת.",
    home: "גללו והקישו על <1>\"הוספה למסך הבית\"</1>.",
    // « האפשרות » is feminine: « מופעלת ».
    add: "השאירו את האפשרות \"פתיחה ביישום רשת\" מופעלת, ואז הקישו על <1>\"הוסף\"</1>."
  },
  chrome: {
    stepsLabel: "השלבים ב-Chrome",
    open: "פתחו את Mila ב-<1>Chrome</1>.",
    menu: "הקישו על התפריט <1/> בפינה השמאלית העליונה.",
    home: "הקישו על <1>\"התקנה ויצירת קיצור דרך\"</1> (או <2>\"הוספה למסך הבית\"</2>).",
    confirm:
      "לאישור, הקישו על <1>\"התקנה\"</1>. ב-Chrome ב-iPhone עוברים דרך הכפתור <2>שיתוף</2> <3/> שבשורת הכתובת, ואז מקישים על \"הוספה למסך הבית\"."
  }
} satisfies InstallGuideMessages;
