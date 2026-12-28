// Texts of components/QuizRunner.tsx — the quiz, « Chrono examen » and the
// mock exams (phase-2 task 2.1, docs/hebrew-version/PLAN.md). Conventions:
// docs/hebrew-version/i18n-api.md.
//
// `<1/>`: an inline element inside the sentence (components/TaggedText.tsx) —
// here the expected answer, rendered by <RichText>.
//
// The eyebrow of a restatement / authored-choice question
// (« Choisis la phrase de même sens »…) is `quizOptions.eyebrows`
// (lib/quiz-options.ts), not repeated here. A mock part's label and the mock's
// title arrive already localized from lib/mock-exams.ts.

import type { QuizMode } from "../../quiz-modes.ts";

// Labels only — the keys are persisted (testHistory[].mode, and the
// "<listId>:<mode>" quiz-session storage keys). The quiz's own wording: the
// score screen and the history have their own tables.
const modeTitles = {
  written: "Quiz écrit",
  choice: "Choix multiple",
  mixed: "Test mixte",
  test: "Me tester",
  "full-review": "Révision complète",
  exam: "Chrono examen"
} satisfies Record<QuizMode, string>;

export const quiz = {
  /** The quiz's heading (visually hidden outside a mock exam). */
  modeTitles,
  /** The ✕ of the study header, in the quiz and in its empty state. */
  exit: "Quitter l'exercice",

  /** Shown when the list has no card to ask. */
  empty: {
    title: "Aucune question",
    hint: "Ajoute des mots à cette liste pour pouvoir te tester dessus."
  },

  header: {
    /** Outline button next to the ✕ in « Chrono examen ». */
    quitExam: "Quitter l'examen",
    /** Under the mock exam's title, when it has several parts. */
    part: (number: number, total: number, label: string) =>
      `Partie ${number} sur ${total} · ${label}`,
    /** aria-label of the countdown (`countdown`: « 03:25 »). */
    timerLabel: (countdown: string) => `Temps restant : ${countdown}`,
    /** The mock exam's pause button. */
    pause: "Pause"
  },

  /** A mock exam on pause (the ✕ pauses it too). */
  paused: {
    /** Eyebrow of the intro of a part that has not started. */
    partIntro: (number: number, total: number) => `Partie ${number} sur ${total}`,
    /** Under the part's title, before its clock starts. */
    partRules: (count: number, duration: string) =>
      `${count} ${count <= 1 ? "question" : "questions"} · ${duration}. Le chrono de cette partie démarre quand tu commences.`,
    title: "Examen en pause",
    /** `countdown`: the time left, « 03:25 »; the exam has a single part. */
    clockStopped: (countdown: string) =>
      `Le chrono est arrêté : il reste ${countdown}. La question reste cachée jusqu’à la reprise.`,
    /** Same, in an exam with several parts. */
    clockStoppedPart: (countdown: string) =>
      `Le chrono est arrêté sur cette partie : il reste ${countdown}. La question reste cachée jusqu’à la reprise.`,
    startPart: "Commencer la partie",
    resume: "Reprendre"
  },

  /** What the question asks, above the prompt. */
  eyebrow: {
    cloze: "Complète la phrase",
    chooseWord: "Choisis le mot",
    chooseCurve: "Choisis la courbe",
    chooseFormula: "Choisis la formule",
    chooseTranslation: "Choisis la traduction",
    typeWord: "Tape le mot",
    typeTranslation: "Tape la traduction"
  },

  /** A missed card asked again later in the session. */
  retryBadge: "À revoir — nouvel essai",
  /** aria-label of the speaker button (`prompt`: the text read aloud). */
  listen: (prompt: string) => `Écouter « ${prompt} »`,
  /** aria-label of the group of choice options. */
  optionsLabel: "Réponses proposées",
  /** A course's exam: the data shared by several questions. */
  contextLabel: "Données de l’énoncé",
  /** Under the data, when « Passer » brought a question back out of order. */
  earlierQuestions: "Questions posées juste avant celle-ci",
  /** Label of the typed-answer field. */
  answerField: "Réponse",

  /** The verdict panel under the question. */
  verdict: {
    correct: "Correct",
    /** Followed by the expected answer, drawn by <RichText>. */
    answerIs: "Réponse : <1/>",
    /** After « Je ne sais pas », first answer to the card. */
    dontKnow: "Pas de souci — ce mot repart de zéro.",
    /** After « Je ne sais pas » on a retry (nothing is recorded). */
    dontKnowRetry: "Pas de souci — regarde bien la réponse."
  },

  /** Spoken after each check (polite live region); never in a blind mock. */
  announce: {
    correct: "Correct.",
    /** `note`: `verdict.dontKnow` or `verdict.dontKnowRetry`. */
    dontKnow: (answer: string, note: string) => `La réponse est ${answer}. ${note}`,
    incorrect: (answer: string) => `Incorrect. La réponse est ${answer}.`,
    /** Where we are in the deck; `retry`: the card is asked again. */
    position: (number: number, total: number, retry: boolean) =>
      `Question ${number} sur ${total}${retry ? ", à revoir" : ""}.`
  },

  /** The word-by-word correction of a written miss. */
  diff: {
    /** Tooltip / spoken label of a word typed right. */
    match: (expected: string) => `mot juste : ${expected}`,
    misspelled: (typed: string, expected: string) =>
      `faute d'orthographe : ${typed} au lieu de ${expected}`,
    wrong: (typed: string, expected: string) =>
      `mauvais mot : ${typed} au lieu de ${expected}`,
    missing: (expected: string) => `mot manquant : ${expected}`,
    extra: (typed: string) => `mot en trop : ${typed}`,
    /** The sentence a screen reader gets instead of the chips (`labels`: one per word). */
    spoken: (labels: string[]) => `Correction mot à mot : ${labels.join(", ")}.`
  },

  actions: {
    dontKnow: "Je ne sais pas",
    validate: "Valider",
    /** A course's exam: the question comes back at the end. */
    skip: "Passer",
    /** Written miss, every mode but the timed exam: turns it into a correct answer. */
    iWasRight: "J'avais raison",
    next: "Suivant",
    finish: "Terminer"
  },

  /** « Arrêter l’examen » of a mock exam: the link, the pause button and the dialog. */
  stopExam: {
    action: "Arrêter l’examen",
    title: "Arrêter l’examen ?",
    keepGoing: "Continuer l’examen",
    confirm: "Arrêter et voir le résultat",
    lead: "Tes réponses sont corrigées tout de suite.",
    /** After the lead, when questions are still unanswered (`count` ≥ 1). */
    unanswered: (count: number) =>
      `${count} ${
        count <= 1 ? "question sans réponse comptera" : "questions sans réponse compteront"
      } comme ${count <= 1 ? "fausse" : "fausses"}.`
  },

  /** « Quitter l'examen » of « Chrono examen »: the confirmation dialog. */
  quitExam: {
    title: "Quitter l'examen ?",
    keepGoing: "Continuer l'examen",
    confirm: "Quitter",
    lead: "La série s’arrête ici et ne sera pas notée. Les réponses déjà validées restent comptées dans tes révisions.",
    hint: "Le chrono continue de tourner pendant ce temps."
  }
};

export type QuizMessages = typeof quiz;
