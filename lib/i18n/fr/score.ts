// Texts of components/ScoreScreen.tsx — the result screen of a quiz, a Chrono
// examen or a mock exam. Conventions: docs/hebrew-version/i18n-api.md.
//
// Its own mode and question-type labels: they differ from QuizRunner's and
// TestHistory's and stay separate entries. Keys of the two tables are stored
// values (QuizMode, QuizQuestionType).

export const score = {
  /** Study header: label of the ✕ button. */
  quitExercise: "Quitter l'exercice",
  /** Title of the screen (the h1; sr-only unless a mock exam). */
  title: "Résultat",
  /** Mode label read by assistive technology above the title. */
  modeLabels: {
    written: "Quiz écrit",
    choice: "Choix multiple",
    mixed: "Test mixte",
    test: "Me tester",
    "full-review": "Révision complète",
    exam: "Chrono examen"
  } satisfies Record<import("../../../types/vocabulary.ts").QuizMode, string>,
  /** Small label above each prompt of « Détail des réponses ». */
  questionTypeLabels: {
    written: "Écrit",
    choice: "Choix multiple"
  },
  /** Live region, announced once when the clock ran out. */
  timeUpAnnouncement: (correct: number, total: number, unansweredLabel: string) =>
    `Temps écoulé. ${correct} sur ${total}, ${unansweredLabel}.`,
  /** Notice after the clock ran out, for a mock exam. */
  timeUpMock: "Temps écoulé : l’examen s’est arrêté à la fin du chrono.",
  /** Notice after the clock ran out, for a Chrono examen series. */
  timeUpSeries: "Temps écoulé : la série s’est arrêtée à la fin du chrono.",
  /** Notice after a mock exam was stopped (shown after a clock icon). */
  stopped: "Examen arrêté : les questions restantes comptent comme non répondues.",
  /** Label of the score ring. */
  ringLabel: (percent: number) => `${percent} pour cent de bonnes réponses`,
  /** Reward headline, from 90 %. */
  rewardTop: "Impressionnant !",
  /** Reward headline, from 70 %. */
  rewardGood: "Très beau travail !",
  /** Reward headline, below 70 % (and from the low-score threshold). */
  rewardOther: "Bien joué, ça progresse !",
  /** Low score, after the phrase: next step when there are missed words (mock exam). */
  nudgeMistakesMock:
    "Repasse les mots à revoir plus bas, puis retente un examen avec «\u00a0Recommencer\u00a0».",
  /** Low score, next step after a course's exam. */
  nudgeMistakesCourseExam:
    "Lis la correction de tes erreurs plus bas, puis refais l’examen avec «\u00a0Recommencer\u00a0».",
  /** Low score, next step when there are missed words. */
  nudgeMistakes:
    "Repasse les mots à revoir plus bas, puis relance une série avec «\u00a0Recommencer\u00a0».",
  /** Low score, next step when only unanswered questions (mock exam). */
  nudgeUnansweredMock:
    "Des questions sont restées sans réponse : à l’examen, une réponse au hasard vaut mieux qu’une case vide.",
  /** Low score, next step when only unanswered questions. */
  nudgeUnanswered:
    "Le temps a manqué : n’hésite pas à passer une question difficile avec «\u00a0Je ne sais pas\u00a0».",
  /** Heading of the score: « 3 bonnes réponses sur 5 ». */
  correctSummary: (correct: number, total: number) =>
    `${correct} bonne${correct > 1 ? "s" : ""} réponse${correct > 1 ? "s" : ""} sur ${total}`,
  /** Count of words to review. */
  wordsToReview: (count: number) => `${count} ${count <= 1 ? "mot à revoir" : "mots à revoir"}`,
  /** The same after a course's exam. */
  questionsToReview: (count: number) =>
    `${count} ${count <= 1 ? "question à revoir" : "questions à revoir"}`,
  /** Under the heading, with unanswered questions and some answers given. */
  noMistake: "Aucune erreur",
  /** Under the heading, with unanswered questions and no answer given. */
  noAnswerGiven: "Aucune réponse donnée",
  /** Under the heading, a perfect run. */
  allCorrect: "Tout est juste",
  /** Count of unanswered questions (timed series). */
  unanswered: (count: number) =>
    `${count} ${count <= 1 ? "question non répondue" : "questions non répondues"}`,
  /** « +N mot(s) acquis » (cards this run moved to mastered). */
  gained: (count: number) => `+${count} ${count <= 1 ? "mot acquis" : "mots acquis"}`,
  repeat: "Recommencer",
  backToList: "Retour à la liste",
  backToLists: "Retour aux listes",
  /** Progress insights panel. */
  insights: {
    title: "Point de progression",
    frequentErrors: "Erreurs fréquentes",
    frequentErrorsEmpty: "Aucune erreur répétée détectée.",
    learning: "Encore en cours",
    learningEmpty: "Aucun mot en cours d’apprentissage dans ce résultat.",
    mastered: "Acquis maintenant",
    masteredEmpty: "Aucun nouveau mot acquis pour l’instant."
  },
  correctHeading: "Bonnes réponses",
  correctEmpty: "Aucune bonne réponse pour l’instant.",
  mistakesHeading: "Erreurs",
  mistakesEmpty: "Aucune erreur.",
  /** Heading of the answers detail. */
  detailHeading: "Détail des réponses",
  attemptCorrect: "Correct",
  attemptWrong: "Erreur",
  /** A course's exam: its correction, question by question. */
  courseExam: {
    title: "Correction",
    question: (number: number) => `Question ${number}`,
    explanation: "Explication",
    unanswered: "Non répondue"
  },
  yourAnswer: "Ta réponse",
  rightAnswer: "Bonne réponse",
  /** Before the prompt, in the correction line: « Correction : X = Y ». */
  correction: "Correction :",
  reviewHeading: "Mots à revoir",
  reviewEmpty: "Aucun mot à revoir.",
  /** What the learner answered: an admitted « I don't know ». */
  dontKnow: "Je ne sais pas",
  /** What the learner answered: nothing. */
  noAnswer: "Pas de réponse"
};

export type ScoreMessages = typeof score;
