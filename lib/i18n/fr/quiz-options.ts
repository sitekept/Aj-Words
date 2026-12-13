// The labels of an authored-choice question (lib/quiz-options.ts): the quiz
// eyebrow, and the two flashcard faces. Keyed by `AuthoredChoiceKind`, which
// is decided from the card: never rename a key.

import type { AuthoredChoiceKind } from "../../quiz-options.ts";

const eyebrows = {
  restatement: "Choisis la phrase de même sens",
  entry: "Choisis la bonne écriture",
  taccount: "Choisis le bon compte en T",
  order: "Choisis le bon ordre",
  answer: "Choisis la bonne réponse"
} satisfies Record<AuthoredChoiceKind, string>;

const faces = {
  restatement: { front: "Phrase", back: "Même sens" },
  entry: { front: "Opération", back: "Écriture" },
  taccount: { front: "Opérations", back: "Compte en T" },
  order: { front: "Question", back: "Bon ordre" },
  answer: { front: "Question", back: "Réponse" }
} satisfies Record<AuthoredChoiceKind, { front: string; back: string }>;

export const quizOptions = {
  /** What the quiz asks, above the prompt. */
  eyebrows,
  /** Flashcard face labels: front, back. */
  faces
};

export type QuizOptionsMessages = typeof quizOptions;
