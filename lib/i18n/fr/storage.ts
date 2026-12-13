// Texts of lib/vocabulary-storage.ts and lib/demo-list.ts.
//
// The first three are WRITTEN INTO STORAGE: a list's title or language, in the
// language of the moment, then kept as data — nothing already stored is ever
// rewritten when the language changes. The save messages are shown in the
// banner of the app (store.storageError).

export const storage = {
  /** The title of a stored list that has none. */
  untitledList: "Liste sans titre",
  /** The title of the local copy made when a bundled list is edited. */
  localCopy: (title: string) => `${title} (copie locale)`,
  /** The deletable demo list of a fresh install (its cards are content). */
  demo: {
    title: "Démo — anglais › français",
    language: "Anglais / Français"
  },
  /**
   * A save the browser refused. No message may point at an export button:
   * the app has none. « Curated »: the build where the library is locked.
   */
  saveFailed: {
    full: "Le stockage de ton navigateur est plein : les dernières modifications n'ont pas pu être enregistrées. Libère de l'espace sur cet appareil, puis recharge la page.",
    fullCurated:
      "Le stockage de ton navigateur est plein : les dernières modifications n'ont pas pu être enregistrées. Libère de l'espace, puis recharge la page.",
    other:
      "Les dernières modifications n'ont pas pu être enregistrées dans le navigateur. Recharge la page et réessaie.",
    otherCurated: "Les dernières modifications n'ont pas pu être enregistrées dans le navigateur."
  }
};

export type StorageMessages = typeof storage;
