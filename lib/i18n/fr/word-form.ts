// The word form (components/WordFormModal.tsx): add or edit a card.
// Conventions: docs/hebrew-version/i18n-api.md.

export const wordForm = {
  addTitle: "Ajouter un mot",
  editTitle: "Modifier le mot",
  cancel: "Annuler",
  save: "Enregistrer",
  wordLabel: "Mot",
  wordPlaceholder: "hola",
  translationLabel: "Traduction",
  translationPlaceholder: "bonjour",
  noteLabel: "Note",
  notePlaceholder: "Rappel ou nuance (facultatif)",
  exampleLabel: "Phrase d'exemple",
  examplePlaceholder: "¿Hola, qué tal?",
  altAnswersLabel: "Autres réponses acceptées",
  altAnswersPlaceholder: "salut, bonjour",
  altAnswersHint:
    "Séparées par des virgules ; acceptées aussi dans les quiz écrits",
  tagsLabel: "Étiquettes",
  tagsPlaceholder: "salutations, unité 1",
  tagsHint: "Séparées par des virgules"
};

export type WordFormMessages = typeof wordForm;
