// Hebrew of lib/i18n/fr/flashcards.ts (components/FlashcardMode.tsx).
// Gender-neutral plural, never « שלך ». One flashcard is « כרטיסייה » (feminine:
// « כרטיסייה אחת »); « כרטיס » is the accounting T-account. The swipe stays
// physical: right = « בשליטה », left = « לחזרה ».

import type { FlashcardsMessages } from "../fr/flashcards.ts";

export const flashcards = {
  quitExercise: "יציאה מהתרגול",
  title: "כרטיסיות",
  empty: {
    title: "אין כרטיסיות",
    body: "הוסיפו מונחים לרשימה הזו כדי לתרגל עם כרטיסיות."
  },
  faces: {
    fillTheSentence: "השלימו את המשפט",
    notion: "מושג",
    word: "מונח",
    answer: "תשובה",
    curve: "עקומה",
    formula: "נוסחה",
    translation: "פירוש"
  },
  shuffle: "ערבוב הכרטיסיות",
  unshuffle: "ביטול הערבוב",
  cardAnnouncement: (position: number, total: number, label: string, text: string) =>
    `כרטיסייה ${position} מתוך ${total}. ${label}: ${text}`,
  progress: "ההתקדמות בכרטיסיות",
  toReview: "לחזרה",
  mastered: "בשליטה",
  // aria-labels of the card itself: the face the tap will show.
  flipToSentence: "הצגת המשפט",
  flipToAnswer: "הצגת התשובה",
  flipToWord: "הצגת המונח",
  flipToTranslation: "הצגת הפירוש",
  undo: "ביטול",
  flip: "היפוך",
  listen: (text: string) => `השמעת "${text}"`,
  summary: {
    eyebrow: "הסבב הסתיים",
    cardsReviewed: (count: number) =>
      count === 1 ? "עברתם על כרטיסייה אחת" : `עברתם על ${count} כרטיסיות`,
    nudge: "עשו עוד סבב עם \"התחלה מחדש\": קריאה שנייה עוזרת מאוד.",
    rewardAll: "הכול בשליטה, כל הכבוד!",
    rewardOther: "עבודה יפה, אתם מתקדמים מצוין!",
    // The status `learning`, not the « לחזרה » pile.
    learning: "בלמידה",
    mastered: "בשליטה",
    backToList: "חזרה לרשימה",
    repeat: "התחלה מחדש"
  }
} satisfies FlashcardsMessages;
