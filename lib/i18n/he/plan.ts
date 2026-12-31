// Hebrew of lib/i18n/fr/plan.ts — the exam plan. « Plan » is « תוכנית »,
// « examen » « מבחן », « examen blanc » « סימולציה », « matière » « נושא » (as
// in « החלפת נושא »). Neutral plural; no dual form (« 2 ימים »).

import type { PlanMessages } from "../fr/plan.ts";

const newCards = (count: number) =>
  count === 1 ? "כרטיסייה חדשה אחת" : `${count} כרטיסיות חדשות`;

export const plan = {
  invite: {
    title: "מתכוננים למבחן?",
    text: "ציינו את התאריך, ו-Mila תחלק את הכרטיסיות עד אליו.",
    create: "יצירת תוכנית"
  },
  countdown: (days: number) => `המבחן בעוד ${days} ימים`,
  /** `date`: « 14 במרץ ». */
  on: (date: string) => `המבחן ב-${date}`,
  eve: "המבחן שלכם מחר",
  examDay: "המבחן שלכם היום",
  undated: "התוכנית שלכם, בלי תאריך מבחן",
  today: {
    newCards: (count: number) => `היום: ${newCards(count)}.`,
    review: "היום: רק חזרה, בלי כרטיסיות חדשות.",
    eve: "היום: הכרטיסיות שהכי כדאי לחזק, בלי חדשות.",
    examDay: "סבב קצר לחימום, אם רוצים.",
    mock: "היום מתאים גם לסימולציה.",
    mockDone: "הסימולציה הושלמה.",
    startMock: "מעבר לסימולציה"
  },
  reduced: (count: number) =>
    count
      ? `מתמקדים בעיקר: ${newCards(count)} עד המבחן.`
      : "מתמקדים בעיקר: הכרטיסיות שכבר הכרתם.",
  ahead: {
    title: "הימים הבאים",
    newCards: (count: number) => `${count === 1 ? "חדשה אחת" : `${count} חדשות`} + חזרה`,
    review: "חזרה",
    mock: "סימולציה",
    exam: "מבחן"
  },
  edit: "עריכה",
  addDate: "הוספת תאריך",
  hidden: "התוכנית שלכם שמורה, אבל הרשימות שלה לא מוצגות כאן.",
  past: {
    title: "המבחן שלכם מאחוריכם",
    text: "מה עכשיו?",
    another: "הכנה למבחן אחר",
    goOn: "המשך בלי תאריך"
  },
  calendar: {
    choose: "בחרו תאריך",
    previous: "החודש הקודם",
    next: "החודש הבא"
  },
  setup: {
    title: "התוכנית שלי למבחן",
    subject: "נושא",
    subjectPlaceholder: "בחרו נושא",
    date: "תאריך המבחן",
    minutes: "זמן ביום",
    minutesOption: (count: number) => `${count} דק'`,
    lists: "רשימות לתרגול",
    listsTicked: (ticked: number, total: number) =>
      ticked === total ? `הכול (${total})` : `${ticked} מתוך ${total}`,
    pace: (count: number) => `בערך ${newCards(count)} ביום.`,
    paceReview: "כבר הכרתם כמעט הכול: חוזרים עד המבחן.",
    create: "יצירת תוכנית",
    save: "שמירה",
    cancel: "ביטול",
    remove: "מחיקת התוכנית",
    removeConfirm: "למחוק את התוכנית? ההתקדמות שלכם לא תשתנה.",
    removeYes: "מחיקה",
    removeNo: "השארה",
    errors: {
      subject: "בחרו נושא.",
      date: "בחרו את תאריך המבחן.",
      "date-past": "התאריך הזה כבר עבר.",
      "date-far": "בחרו תאריך בשנה הקרובה.",
      minutes: "בחרו זמן ביום.",
      lists: "סמנו לפחות רשימה אחת."
    },
    notSaved: "לא הצלחנו לשמור את התוכנית במכשיר הזה. היא תישאר פעילה עד לסגירת Mila."
  }
} satisfies PlanMessages;
