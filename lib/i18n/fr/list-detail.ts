// Texts of components/ListDetail.tsx: the detail of a list (study modes and
// their help, the words, filters, edit controls). Conventions:
// docs/hebrew-version/i18n-api.md.

export const listDetail = {
  /** Phone only: back to the library. */
  back: "Listes",
  /** Eyebrow above the title when the list has no language. */
  defaultLanguage: "Vocabulaire",
  /** « Écouter « mot » » (the voice button next to a word). */
  listen: (text: string) => `Écouter « ${text} »`,
  reset: "Réinitialiser la progression",
  editList: "Modifier la liste",
  deleteList: "Supprimer la liste",
  upToDate: "Rien à revoir pour le moment — tu es à jour",
  direction: {
    label: "Sens des questions",
    forward: "Mot → Traduction",
    reverse: "Traduction → Mot"
  },
  modes: {
    label: "Modes d'étude",
    review: (due: number) => `Réviser (${due})`,
    test: "Me tester",
    reviewHint: "Les mots à revoir aujourd’hui d’abord",
    testHint: "Un test rapide sur la liste",
    flashcards: "Cartes mémo",
    flashcardsHint: "Retourne, glisse",
    written: "Quiz écrit",
    writtenHint: "Tape la réponse",
    choice: "Choix multiple",
    choiceHint: "Quatre propositions",
    mixed: "Test mixte",
    mixedHint: "Écrit et choix",
    fullReview: "Révision complète",
    fullReviewHint: "Toute la liste",
    exam: "Chrono examen",
    examHint: "Au rythme de l’examen"
  },
  /** Under the mode buttons when the list has fewer than four distinct answers. */
  needFourAnswers:
    "Les modes à choix multiple demandent au moins quatre réponses différentes dans la liste, du côté interrogé.",
  help: {
    summary: "À quoi correspond chaque mode ?",
    /** The term, in the help, when something is due (else « Me tester », `modes.test`). */
    reviewTerm: "Réviser",
    /** Under « Réviser » or « Me tester ». */
    review:
      "Interroge en priorité les mots à revoir aujourd’hui, puis ceux que tu n’as pas encore acquis.",
    flashcards:
      "Des cartes à retourner : glisse vers la droite si c’est acquis, vers la gauche si c’est à revoir.",
    /**
     * « Quiz écrit »: `authored` is set when the list mixes restatement cards
     * (`"restatement"`) or questions with traps (`"traps"`) with others, which
     * stay multiple choice; `markedUp` when some cards are formulas or code.
     */
    written: (options: {
      authored: "restatement" | "traps" | null;
      markedUp: boolean;
    }) =>
      `Tu tapes la réponse. Les accents et les majuscules ne comptent pas, mais l’orthographe doit être exacte.${
        options.authored === "restatement"
          ? " Les reformulations restent à choix multiple : une phrase se choisit, elle ne se tape pas."
          : options.authored === "traps"
            ? " Les questions à pièges restent à choix multiple : elles se choisissent, elles ne se tapent pas."
            : ""
      }${
        options.markedUp
          ? " Quand la réponse est une formule ou du code, elle reste à choix multiple : tu tapes seulement le nom."
          : ""
      }`,
    choice: "Tu choisis parmi quatre réponses proposées.",
    /**
     * « Test mixte »: `choiceOnly` when every card is multiple choice, else
     * `authored` as above (null: nothing special about the list).
     */
    mixed: (options: {
      choiceOnly: boolean;
      authored: "restatement" | "traps" | null;
    }) =>
      options.choiceOnly
        ? options.authored === "restatement"
          ? "Sur cette liste, toutes les questions sont à choix multiple : une reformulation se choisit, elle ne se tape pas."
          : "Sur cette liste, toutes les questions sont à choix multiple : les pièges se choisissent, ils ne se tapent pas."
        : options.authored === "restatement"
          ? "Alterne choix multiple et réponse à taper d’une question à l’autre ; les reformulations restent toujours à choix multiple."
          : options.authored === "traps"
            ? "Alterne choix multiple et réponse à taper d’une question à l’autre ; les questions à pièges restent toujours à choix multiple."
            : "Alterne choix multiple et réponse à taper d’une question à l’autre.",
    fullReview:
      "Passe toute la liste dans un ordre aléatoire, sans tenir compte des échéances.",
    // No space between the count and « questions »: the shipped French version
    // renders it that way (JSX drops a space that opens a text after an
    // expression), kept byte for byte.
    exam: (seriesLength: number, secondsPerQuestion: number) =>
      `Une série de ${seriesLength}questions au rythme de l’examen (${secondsPerQuestion}\u00a0s par question), en choix multiple dès que possible. À la fin du temps, la série s’arrête et les questions sans réponse ne comptent pas dans ta progression.`,
    /** Under the list of modes when every card is a restatement. */
    restatementNote:
      "Ici, chaque question montre une phrase et propose quatre reformulations : une seule garde le sens de la phrase.",
    directionNote:
      "Le sens des questions ci-dessus (mot → traduction, ou l’inverse) est mémorisé pour cette liste."
  },
  words: {
    eyebrow: "Termes",
    title: "Mots",
    add: "Ajouter un mot",
    search: "Rechercher un mot",
    filterLabel: "Filtrer les mots par statut",
    /** The status filters. The keys are persisted `status` data (and `all`). */
    filters: {
      all: "Tous",
      new: "Nouveaux",
      learning: "En cours",
      mastered: "Acquis"
    },
    /** While filtering: « 3 mots sur 40 ». */
    shown: (visible: number, total: number) =>
      `${visible} ${visible <= 1 ? "mot" : "mots"} sur ${total}`,
    edit: (word: string) => `Modifier ${word}`,
    delete: (word: string) => `Supprimer ${word}`,
    /** window.confirm before deleting a word. */
    confirmDelete: (word: string) => `Supprimer « ${word} » de cette liste ?`,
    noMatch: "Aucun mot ne correspond",
    noMatchHint: "Essaie une autre recherche, ou efface les filtres.",
    clearFilters: "Effacer les filtres",
    emptyTitle: "Aucun mot dans cette liste",
    emptyHint: "Ajoute des mots ici pour commencer à l’étudier.",
    /** Curated build: the list shipped empty. */
    emptyCurated:
      "Cette liste est arrivée vide avec l’application. Signale-le avec «\u00a0Donner mon avis\u00a0»."
  },
  /** The ring beside the title (decorative): « sur 40 ». */
  ringTotal: (total: number) => `sur ${total}`
};

export type ListDetailMessages = typeof listDetail;
