// The app shell: loading text, the « Langue » control and the confirmation
// shown before a change of language. French is the reference: the Messages
// type is derived from these objects (lib/i18n/index.ts), so every French
// text stays exactly as it is in the interface. Plain text is a string; a
// text with a plural or a variable is a function.

export const app = {
  /** The loading screen (server render included, see LoadingScreen). */
  loading: "Chargement de Mila",
  /** The control that reopens the language screen (top bar, welcome screen). */
  languageControl: "Langue",
  /** The confirmation when an exercise is in progress. */
  changeLanguage: {
    title: "Changer de langue ?",
    body: "Les exercices commencés repartiront de zéro dans la nouvelle langue. Ta progression est conservée.",
    cancel: "Annuler",
    confirm: "Changer de langue"
  }
};

export type AppMessages = typeof app;
