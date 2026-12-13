// The error pages: app/error.tsx (an error inside the app; the page around it
// still stands) and app/global-error.tsx (the root layout itself failed: a
// document of its own, without the stylesheet).
//
// `<1>…</1>`: an inline element inside the sentence (components/TaggedText.tsx,
// docs/hebrew-version/i18n-api.md) — here the bold first sentence.

export const errors = {
  page: {
    eyebrow: "Une erreur est survenue",
    title: "Mila s’est arrêté net",
    /** Authoring build: the lists are the learner's own. */
    listsSafe:
      "<1>Tes listes sont intactes.</1> Elles sont enregistrées dans ce navigateur, pas dans cette page — réessayer ne les efface pas.",
    /** Curated build: only the progress is theirs. */
    progressSafe:
      "<1>Ta progression est intacte.</1> Elle est enregistrée dans ce navigateur, pas dans cette page — réessayer ne l’efface pas.",
    retry: "Réessayer",
    diagnostic: "Enregistrer un diagnostic",
    /** `digest`: Next's error id, empty when there is none. */
    hint: (build: string, digest: string) =>
      `Si cela se reproduit, signale-le en précisant ce que tu faisais juste avant, et joins le diagnostic ci-dessus si tu l’as enregistré. Version ${build}${digest ? ` · ${digest}` : ""}.`,
    feedback: "Donner mon avis"
  },
  global: {
    title: "Mila n’a pas pu démarrer",
    /** `digest`: Next's error id, empty when there is none. */
    body: (digest: string) =>
      `Tes listes restent enregistrées dans ce navigateur. Réessaie, ou recharge la page.${digest ? ` (${digest})` : ""}`,
    retry: "Réessayer"
  }
};

export type ErrorsMessages = typeof errors;
