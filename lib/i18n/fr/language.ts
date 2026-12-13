// The language screen (components/LanguagePicker.tsx). Bilingual by nature:
// the screen shows the `prompt`, `name` and `description` of EVERY language,
// each in its own language; `current` and `cancel` are read in the language
// in use when the screen is reopened to change it.

export const language = {
  /** Half of the bilingual heading. */
  prompt: "Choisis ta langue",
  /** The card of this language. */
  name: "Français",
  description: "Anglais, hébreu et cours",
  /** Badge on the card of the language in use. */
  current: "Langue actuelle",
  /** Leaves the screen without changing anything. */
  cancel: "Annuler"
};

export type LanguageMessages = typeof language;
