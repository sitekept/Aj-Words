// Hebrew of lib/i18n/fr/quiz-options.ts: the eyebrow and the flashcard faces
// of a question with hand-written options. Keys are `AuthoredChoiceKind`
// values: never translate them. The accounting words are the course's own
// (« פקודת יומן », « כרטיס T »).

import type { QuizOptionsMessages } from "../fr/quiz-options.ts";

export const quizOptions = {
  eyebrows: {
    restatement: "בחרו את המשפט בעל אותה משמעות",
    entry: "בחרו את פקודת היומן הנכונה",
    taccount: "בחרו את כרטיס ה-T הנכון",
    order: "בחרו את הסדר הנכון",
    answer: "בחרו את התשובה הנכונה"
  },
  faces: {
    restatement: { front: "משפט", back: "אותה משמעות" },
    entry: { front: "פעולה", back: "פקודת יומן" },
    taccount: { front: "פעולות", back: "כרטיס T" },
    order: { front: "שאלה", back: "הסדר הנכון" },
    answer: { front: "שאלה", back: "תשובה" }
  }
} satisfies QuizOptionsMessages;
