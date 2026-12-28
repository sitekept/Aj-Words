// Texts of components/ListLibrary.tsx: the library panel (greeting, exam
// label, mock exams, sections, list cards, empty states). Conventions:
// docs/hebrew-version/i18n-api.md.

export const library = {
  eyebrow: "Bibliothèque",
  title: "Listes de mots",
  /** Header button (authoring build only). */
  create: "Nouvelle",
  greeting: {
    title: "Bonjour\u00a0!",
    /** Under the title: what is due, over the lists on screen. */
    due: (count: number) =>
      count <= 1
        ? "1 mot t’attend aujourd’hui."
        : `${count} mots t’attendent aujourd’hui.`,
    /** `<1/>` is the title of the list to start with, in bold. */
    next: "Pour commencer\u00a0: <1/>",
    /** Instead of `due` when no studied card is due, but some were never seen. */
    nothingDue: "Rien à revoir pour l’instant. Avance à ton rythme\u00a0!",
    start: "Commencer",
    allDone: "Tout est à jour pour aujourd’hui. Reviens demain\u00a0!"
  },
  /** The block under the greeting: what is being revised, and the way back to the choice. */
  current: {
    /** Label before the name when the choice is « Listes personnalisées ». */
    personalLabel: "Révision",
    examLabel: "Examen",
    personalName: "Listes personnalisées",
    none: "Aucun examen choisi",
    change: "Changer d’examen",
    choose: "Choisir un examen"
  },
  mock: {
    title: "Examens blancs",
    description: "Au format officiel, chronométrés, corrigés à la fin.",
    /** Under a mock exam's title: « 18 questions · 24 min ». */
    meta: (count: number, duration: string) =>
      `${count} ${count <= 1 ? "question" : "questions"} · ${duration}`,
    /** A run being paused, or waiting for its next part. */
    paused: "En pause",
    live: "En cours",
    /** The last score of a mock exam. */
    last: (correct: number, total: number) => `Dernier\u00a0: ${correct}/${total}`
  },
  /** Heading of the lists that belong to no course, or to no section. */
  otherLists: "Autres listes",
  /** Beside a course: « 18 listes ». */
  courseCount: (count: number) => `${count} ${count <= 1 ? "liste" : "listes"}`,
  /** The exams of a course, inside its block (lib/course-exams.ts). */
  courseExams: {
    /** Beside the course's list count, while it is closed too. */
    count: (count: number) => `${count} ${count <= 1 ? "examen" : "examens"}`,
    title: (count: number) => `Examens blancs (${count})`,
    description:
      "Écrits d’après les examens des années passées\u00a0: mêmes thèmes et même difficulté, avec d’autres énoncés et d’autres chiffres."
  },
  /** Description under the « Listes personnalisées » heading. */
  personalDescription:
    "Tes cours, tes termes, tes formules : tout ce que tu veux apprendre en plus.",
  card: {
    /** Under a list's title: « 12 mots ». */
    wordCount: (count: number) => `${count} ${count <= 1 ? "mot" : "mots"}`,
    /** Appended to the word count when the list has a language. */
    language: (language: string) => ` · ${language}`,
    modified: (date: string) => `Modifiée le ${date}`,
    due: (count: number) => `${count} à revoir`,
    edit: (title: string) => `Modifier ${title}`,
    delete: (title: string) => `Supprimer ${title}`
  },
  empty: {
    title: "Aucune liste pour l’instant",
    /** Authoring build. */
    text: "Crée une liste de mots, ou colle directement tes termes exportés depuis Quizlet. Tu pourras ensuite la réviser en cartes mémo ou te tester dessus.",
    create: "Créer une liste",
    /** Curated build: the lists come with the app. */
    curated:
      "Les listes sont fournies avec l’application et aucune n’est arrivée avec cette version. Signale-le avec «\u00a0Donner mon avis\u00a0» : il n’y a rien à faire de ton côté."
  }
};

export type LibraryMessages = typeof library;
