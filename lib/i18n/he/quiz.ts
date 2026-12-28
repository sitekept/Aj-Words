// Hebrew of lib/i18n/fr/quiz.ts (components/QuizRunner.tsx). Gender-neutral
// plural (« בחרו », « הקלידו »), never « בחר » / « בחרי ». `satisfies` makes a
// missing or extra key a compile error. Terms: docs/hebrew-version/glossary.md.
//
// Two dialogs not to confuse: `stopExam` belongs to a MOCK exam (« סימולציה »),
// `quitExam` to the per-list « Chrono examen » (« מבחן »). `paused` is only
// ever shown in a mock exam.

import type { QuizMessages } from "../fr/quiz.ts";

export const quiz = {
  // Keys are stored modes: never translate them.
  modeTitles: {
    written: "בוחן בכתיבה",
    choice: "בוחן אמריקאי",
    mixed: "בוחן מעורב",
    test: "מבחן עצמי",
    "full-review": "חזרה על הכול",
    exam: "מבחן על זמן"
  },
  exit: "יציאה מהתרגול",

  empty: {
    title: "אין שאלות",
    hint: "הוסיפו מונחים לרשימה הזו כדי לבחון את עצמכם עליה."
  },

  header: {
    // « Chrono examen » only.
    quitExam: "יציאה מהמבחן",
    part: (number: number, total: number, label: string) =>
      `פרק ${number} מתוך ${total} · ${label}`,
    timerLabel: (countdown: string) => `הזמן שנותר: ${countdown}`,
    pause: "השהיה"
  },

  // A mock exam on pause or between two parts.
  paused: {
    partIntro: (number: number, total: number) => `פרק ${number} מתוך ${total}`,
    // « שאלה » is feminine: « שאלה אחת ».
    partRules: (count: number, duration: string) =>
      `${count === 1 ? "שאלה אחת" : `${count} שאלות`} · ${duration}. השעון של הפרק הזה מתחיל לרוץ כשמתחילים.`,
    title: "הסימולציה בהשהיה",
    clockStopped: (countdown: string) =>
      `השעון עצר: נותרו ${countdown}. השאלה מוסתרת עד שממשיכים.`,
    clockStoppedPart: (countdown: string) =>
      `השעון עצר בפרק הזה: נותרו ${countdown}. השאלה מוסתרת עד שממשיכים.`,
    startPart: "התחלת הפרק",
    resume: "המשך"
  },

  eyebrow: {
    cloze: "השלימו את המשפט",
    chooseWord: "בחרו את המונח",
    chooseCurve: "בחרו את העקומה",
    chooseFormula: "בחרו את הנוסחה",
    chooseTranslation: "בחרו את הפירוש",
    typeWord: "הקלידו את המונח",
    typeTranslation: "הקלידו את הפירוש"
  },

  retryBadge: "לחזרה — ניסיון נוסף",
  listen: (prompt: string) => `השמעת "${prompt}"`,
  optionsLabel: "אפשרויות התשובה",
  contextLabel: "נתוני השאלה",
  earlierQuestions: "השאלות שלפני השאלה הזאת",
  answerField: "התשובה שלכם",

  verdict: {
    correct: "נכון!",
    answerIs: "התשובה: <1/>",
    dontKnow: "אין בעיה — המונח מתחיל מההתחלה.",
    dontKnowRetry: "אין בעיה — הסתכלו היטב על התשובה."
  },

  announce: {
    correct: "נכון.",
    dontKnow: (answer: string, note: string) => `התשובה היא ${answer}. ${note}`,
    incorrect: (answer: string) => `לא נכון. התשובה היא ${answer}.`,
    position: (number: number, total: number, retry: boolean) =>
      `שאלה ${number} מתוך ${total}${retry ? ", לחזרה" : ""}.`
  },

  // « מילה » here, not « מונח »: a word of the typed answer, not a card.
  diff: {
    match: (expected: string) => `מילה נכונה: ${expected}`,
    misspelled: (typed: string, expected: string) =>
      `שגיאת כתיב: ${typed} במקום ${expected}`,
    wrong: (typed: string, expected: string) => `מילה שגויה: ${typed} במקום ${expected}`,
    missing: (expected: string) => `מילה חסרה: ${expected}`,
    extra: (typed: string) => `מילה מיותרת: ${typed}`,
    spoken: (labels: string[]) => `תיקון מילה אחרי מילה: ${labels.join(", ")}.`
  },

  actions: {
    dontKnow: "אין לי מושג",
    validate: "בדיקה",
    skip: "דילוג",
    iWasRight: "צדקתי",
    next: "הבא",
    finish: "סיום"
  },

  // MOCK exam: « סימולציה ».
  stopExam: {
    action: "עצירת הסימולציה",
    title: "לעצור את הסימולציה?",
    keepGoing: "המשך הסימולציה",
    confirm: "עצירה והצגת התוצאה",
    lead: "התשובות שלכם ייבדקו מיד.",
    // Feminine plural agreement with « שאלה ».
    unanswered: (count: number) =>
      count === 1
        ? "שאלה אחת ללא תשובה תיחשב כשגויה."
        : `${count} שאלות ללא תשובה ייחשבו כשגויות.`
  },

  // « Chrono examen »: « מבחן ».
  quitExam: {
    title: "לצאת מהמבחן?",
    keepGoing: "המשך המבחן",
    confirm: "יציאה",
    lead: "הסבב נעצר כאן ולא יקבל ציון. התשובות שכבר נבדקו עדיין נספרות בתרגול שלכם.",
    hint: "השעון ממשיך לרוץ בינתיים."
  }
} satisfies QuizMessages;
