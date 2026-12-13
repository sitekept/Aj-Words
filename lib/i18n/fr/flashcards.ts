// Texts of components/FlashcardMode.tsx (the deck, its summary, its empty
// state) and components/MotivationToast.tsx (no text of its own: the phrase
// comes from `motivation`). Conventions: docs/hebrew-version/i18n-api.md.

export const flashcards = {
  /** Study header: label of the ✕ button. */
  quitExercise: "Quitter l'exercice",
  /** Title of the deck (the h1, sr-only). */
  title: "Cartes mémo",
  /** Empty state. */
  empty: {
    title: "Aucune carte",
    body: "Ajoute des mots à cette liste pour réviser en cartes mémo."
  },
  /** Face labels. */
  faces: {
    fillTheSentence: "Complète la phrase",
    notion: "Notion",
    word: "Mot",
    answer: "Réponse",
    curve: "Courbe",
    formula: "Formule",
    translation: "Traduction"
  },
  /** Button that shuffles the deck (aria-label of an icon button). */
  shuffle: "Mélanger les cartes",
  /** Same button while the deck is shuffled. */
  unshuffle: "Désactiver le mélange",
  /** Live region: the card now showing, `label` its face label. */
  cardAnnouncement: (position: number, total: number, label: string, text: string) =>
    `Carte ${position} sur ${total}. ${label} : ${text}`,
  /** Label of the progress bar. */
  progress: "Progression du paquet",
  /** Swipe rail, drag decision and the « À revoir » button. */
  toReview: "À revoir",
  /** Swipe rail, drag decision and the « Acquis » button. */
  mastered: "Acquis",
  /** Label of the flip button of a sentence card, showing the front. */
  flipToSentence: "Afficher la phrase",
  /** Label of the flip button of a sentence card, showing the back. */
  flipToAnswer: "Afficher la réponse",
  /** Label of the flip button of a word card, showing the front. */
  flipToWord: "Afficher le mot",
  /** Label of the flip button of a word card, showing the back. */
  flipToTranslation: "Afficher la traduction",
  undo: "Annuler",
  flip: "Retourner",
  /** Label of the speak button. */
  listen: (text: string) => `Écouter « ${text} »`,
  /** End-of-deck summary. */
  summary: {
    eyebrow: "Session terminée",
    cardsReviewed: (count: number) =>
      `${count} ${count <= 1 ? "carte revue" : "cartes revues"}`,
    /** Next step after the encouragement phrase of a low pass. */
    nudge: "Refais un tour avec «\u00a0Recommencer\u00a0» : une deuxième lecture aide beaucoup.",
    rewardAll: "Tout est acquis, bravo !",
    rewardOther: "Beau travail, tu avances bien !",
    learning: "En cours",
    mastered: "Acquis",
    backToList: "Retour à la liste",
    repeat: "Recommencer"
  }
};

export type FlashcardsMessages = typeof flashcards;
