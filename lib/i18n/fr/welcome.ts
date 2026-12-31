// The welcome screen (components/ExamPicker.tsx): « Bienvenue » and the choice
// of what to revise. Its « Rien à réviser » empty state is `examPicker`'s;
// the « Langue » control is `app`'s. Conventions: docs/hebrew-version/i18n-api.md.

import type { LibraryChoice } from "../../exam-choice.ts";

/**
 * The presentation of each choice: the keys are the stored choice (an exam id,
 * or `perso` for « Listes personnalisées »). Typed by LibraryChoice, so adding
 * an exam fails the build until it has a card here.
 */
const choices = {
  amirnet: {
    name: "AMIRNET",
    language: "Anglais",
    description:
      "Le test d’anglais du NITE, qui fixe ton niveau d’anglais à l’université."
  },
  yael: {
    name: "YAEL",
    language: "Hébreu",
    description:
      "Le test d’hébreu du NITE, pour entrer à l’université quand l’hébreu n’est pas ta langue maternelle."
  },
  perso: {
    name: "Listes personnalisées",
    language: "Tes cours",
    description:
      "Tes cours, tes termes, tes formules : tout ce que tu veux apprendre en plus."
  }
} satisfies Record<LibraryChoice, { name: string; language: string; description: string }>;

export const welcome = {
  /** The app's name above the heading. */
  brand: "Mila",
  /** The heading when the screen is the first one a learner sees. */
  title: "Bienvenue",
  /** The heading when the learner came to change the choice. */
  changeTitle: "Changer d’examen",
  intro:
    "Révise le vocabulaire et les exercices des examens du NITE, à ton rythme. Tout reste sur ton appareil.",
  /** The same when accounts exist (lib/features.ts). */
  introNext:
    "Révise le vocabulaire et les exercices des examens du NITE, à ton rythme. Sans compte, ta progression reste sur ton appareil.",
  changeIntro:
    "Choisis ce que tu révises maintenant. Ta progression est conservée partout.",
  question: "Que veux-tu réviser\u00a0?",
  choices,
  /**
   * What a choice holds: the number of lists, then (when it has any) its
   * sections or courses, already joined.
   */
  listCount: (count: number, held: string) =>
    `${count} ${count <= 1 ? "liste" : "listes"}${held ? ` · ${held}` : ""}`,
  /** Badge on the choice in use (when changing). */
  current: "Choix actuel",
  /** Leaves the picker without changing anything. */
  cancel: "Annuler",
  /** Under the choices on the first visit. */
  changeLater: "Tu pourras changer d’examen à tout moment."
};

export type WelcomeMessages = typeof welcome;
