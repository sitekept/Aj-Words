// Texts of the card tags shown in a list (« nom », « opposition »…): labels
// keyed by the French tag, which is what the data stores (lib/relation-tags.ts
// compares those keys, so they never change). One entry per tag the bundle
// uses; a tag typed by a user has no entry and is shown as typed
// (lib/tag-labels.ts). Shown on the word rows of ListDetail and matched by its
// search. Conventions: docs/hebrew-version/i18n-api.md.

export const tags = {
  adjectif: "adjectif",
  adverbe: "adverbe",
  ajout: "ajout",
  but: "but",
  cause: "cause",
  comparaison: "comparaison",
  concession: "concession",
  condition: "condition",
  conjonction: "conjonction",
  conséquence: "conséquence",
  expression: "expression",
  fonction: "fonction",
  illustration: "illustration",
  nom: "nom",
  opposition: "opposition",
  préposition: "préposition",
  reformulation: "reformulation",
  temps: "temps",
  verbe: "verbe"
};

export type TagsMessages = typeof tags;
