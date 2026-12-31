// The app shell (components/VocabularyApp.tsx): the two top bars, the welcome
// panel, the banners, the footer, the confirmations and the mock-exam rules
// dialog. The language picker and the language-change dialog are `app` and
// `language`'s. Conventions: docs/hebrew-version/i18n-api.md.
//
// `<1>…</1>`, `<1/>`: an inline element inside the sentence
// (components/TaggedText.tsx).

import type { CloudSyncStatus } from "../../useCloudSync.ts";
import type { ThemePreference } from "../../theme.ts";

/** The theme button's state: the keys are the stored preference. */
const themeLabels = {
  system: "système",
  light: "clair",
  dark: "sombre"
} satisfies Record<ThemePreference, string>;

/** The Sync button's tooltip: the keys are the sync hook's own states. */
const syncStatusLabels = {
  disabled: "désactivée",
  connecting: "connexion…",
  syncing: "en cours…",
  synced: "à jour",
  error: "échec"
} satisfies Record<CloudSyncStatus, string>;

export const shell = {
  /** The name of the app: the top bar's brand and the welcome panel's eyebrow. */
  brand: "Mila",
  /** The first focusable link of the page. */
  skipLink: "Aller au contenu",

  // Top bar
  /** « Accueil » button of the top bar. */
  home: "Accueil",
  /** The theme button's accessible name and tooltip. */
  themeToggle: (theme: string) => `Thème : ${theme} (changer)`,
  themeLabels,
  /** The Sync button (shown only when cloud sync is on). */
  syncButton: "Synchroniser",
  /** The Sync button's tooltip. */
  syncTitle: (status: string) => `Synchronisation : ${status}`,
  syncStatusLabels,
  newList: "Nouvelle liste",

  // Notices (transfer-notice banner)
  /** Deleting a bundled list. */
  sharedListsKept:
    "Les listes partagées restent disponibles pour tout le monde. Modifie-la ou ajoute un mot pour en créer ta copie locale.",
  /** After an edit of a bundled list (list, word added/edited/deleted). */
  localCopyCreated: "Une copie locale a été créée pour tes modifications.",
  /** `window.confirm` before deleting a list. */
  deleteListConfirm: (title: string) => `Supprimer « ${title} » et tous ses mots ?`,

  // Welcome panel (desktop, nothing selected)
  welcomeTitle: "Apprends tes mots avec rythme et concentration",
  /** Authoring build. */
  welcomeIntroEditable:
    "Crée tes listes de vocabulaire, révise-les en cartes mémo et teste ta mémoire. Tout reste sur ton appareil.",
  /** Curated build: no creation path. */
  welcomeIntroCurated:
    "Choisis une liste, révise-la en cartes mémo et teste ta mémoire. Tout reste sur ton appareil.",
  /** The same two when accounts exist (lib/features.ts). */
  welcomeIntroEditableNext:
    "Crée tes listes de vocabulaire, révise-les en cartes mémo et teste ta mémoire. Sans compte, ta progression reste sur ton appareil.",
  welcomeIntroCuratedNext:
    "Choisis une liste, révise-la en cartes mémo et teste ta mémoire. Sans compte, ta progression reste sur ton appareil.",
  createList: "Créer une liste",
  /** Authoring build: the number of lists, bold, then the words. */
  listsStored: (count: number) =>
    `<1>${count}</1> ${count <= 1 ? "liste enregistrée" : "listes enregistrées"}`,
  /** Curated build. */
  listsAvailable: (count: number) =>
    `<1>${count}</1> ${count <= 1 ? "liste disponible" : "listes disponibles"}`,
  /** The three speech bubbles around the mascot (decorative, aria-hidden). */
  sceneBubbles: {
    a: "however",
    b: "לכן",
    c: "pénurie"
  },
  /** The panel of a selected list that the store has not handed over yet. */
  listLoading: "Chargement de la liste",

  // Mock-exam rules dialog
  mockRules: {
    /** `examTitle`: « Examen blanc 1 »; `exam`: the exam's name. */
    title: (examTitle: string, exam: string) => `${examTitle} — ${exam}`,
    cancel: "Annuler",
    resume: "Reprendre l’examen",
    start: "Commencer l’examen",
    /** « 18 questions · 24 min », both bold. */
    summary: (questions: number, duration: string) =>
      `<1>${questions} question${questions <= 1 ? "" : "s"}</1> · <2>${duration}</2>`,
    asOnTheDay:
      "Comme le jour de l’examen\u00a0: une seule réponse par question, pas de retour en arrière, et la correction à la fin.",
    /** A course's exam (lib/course-exams.ts), instead of `asOnTheDay`. */
    courseExam:
      "Comme le jour de l’examen\u00a0: une seule réponse par question et la correction, expliquée, à la fin. Avec «\u00a0Passer\u00a0», une question revient à la fin. Prépare une feuille et une calculatrice.",
    /** A course's exam: what it is, instead of `officialFormat`. */
    courseSource:
      "Écrit d’après un ancien examen du cours, avec d’autres chiffres. Ce n’est pas le sujet officiel.",
    /** Only when the mock has several parts: each part with its own clock. */
    parts: (
      parts: ReadonlyArray<{ label: string; count: number; duration: string }>
    ) =>
      `${parts.length} parties, chacune avec son propre chrono\u00a0: ${parts
        .map((part) => `${part.label.toLowerCase()} (${part.count} en ${part.duration})`)
        .join(", ")}. Le temps restant d’une partie n’est pas reporté.`,
    unanswered:
      "Une question sans réponse à la fin du chrono compte comme fausse. Le chrono continue de tourner si l’app se ferme.",
    pauseOrStop:
      "Tu peux mettre l’examen en pause (la question est alors cachée) ou l’arrêter\u00a0: tes réponses sont corrigées, le reste compte comme non répondu.",
    /** « Examen complet ». */
    fullExam:
      "Toutes les cartes de l’examen, au rythme officiel de chaque partie. Tes réponses comptent dans la progression de chaque liste.",
    /** The three « Examen blanc ». */
    officialFormat:
      "Uniquement des questions au format officiel. Tes réponses comptent dans la progression de leurs listes."
  },
  /** The mock exam's score screen heading: the exam, then the mock's title. */
  mockScoreTitle: (exam: string, title: string) => `${exam} · ${title}`,

  // « Réinitialiser la progression » dialog
  resetProgress: {
    title: "Réinitialiser la progression ?",
    cancel: "Annuler",
    confirm: "Réinitialiser",
    /** The banner once done. */
    done: (title: string) => `Progression réinitialisée pour « ${title} ».`,
    /**
     * `<1/>` is the list's title, in bold.
     */
    body: (wordCount: number) =>
      `Toutes les cartes de <1/> repassent à l’état « nouveau » : tentatives, séries, planification des révisions et historique des tests sont effacés. ${
        wordCount <= 1
          ? "Le mot lui-même est conservé"
          : `Les ${wordCount} mots eux-mêmes sont conservés`
      }.`,
    irreversible: "C’est irréversible."
  },

  // Footer
  version: (build: string) => `Version ${build}`,
  /** The mailto link: the app's own text, not the error page's. */
  feedback: "Donner mon avis"
};

export type ShellMessages = typeof shell;
