// The list form (components/ListFormModal.tsx): create or edit a list, with
// the Quizlet paste when creating. Conventions: docs/hebrew-version/i18n-api.md.

export const listForm = {
  createTitle: "Créer une liste",
  editTitle: "Modifier la liste",
  cancel: "Annuler",
  save: "Enregistrer",
  titleLabel: "Nom de la liste",
  titlePlaceholder: "Voyage en Espagne",
  languageLabel: "Langue",
  languagePlaceholder: "Espagnol",
  courseLabel: "Cours",
  coursePlaceholder: "Maths, Physique…",
  courseHint: "Facultatif : range la liste avec les autres listes de ce cours.",
  /** Heading of the paste section (creating only). */
  terms: "Termes",
  pasteHelp:
    "Colle tes lignes exportées depuis Quizlet, avec une tabulation entre chaque terme et sa traduction.",
  pasteLabel: "Lignes importées",
  /** Two example lines: a term, a tab, its translation. */
  pastePlaceholder: "hola\tbonjour\ngracias\tmerci",
  /** The error under the paste field: `lines` are the invalid line numbers. */
  invalidLines: (lines: readonly number[]) =>
    `${lines.length} ${lines.length <= 1 ? "ligne invalide" : "lignes invalides"} : ${lines
      .slice(0, 5)
      .join(", ")}${lines.length > 5 ? ", ..." : ""}`,
  /** The hint under the paste field when every line is valid. */
  validPairs: (count: number) =>
    `${count} ${count <= 1 ? "paire valide" : "paires valides"}`,
  /** The section of an edited list: the eyebrow, then the count. */
  wordsEyebrow: "Mots",
  wordsCount: (count: number) =>
    `${count} ${count <= 1 ? "mot" : "mots"} dans cette liste`,
  wordsHelp: "Ajoute du vocabulaire directement à cette liste.",
  addWord: "Ajouter un mot"
};

export type ListFormMessages = typeof listForm;
