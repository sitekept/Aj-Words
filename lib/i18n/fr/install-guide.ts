// « Ajouter l’app sur ton téléphone » (components/InstallAppGuide.tsx): how to
// install the PWA from Safari and from Chrome. The steps mirror the browsers'
// own menu wording. Conventions: docs/hebrew-version/i18n-api.md.
//
// Numbered tags (components/TaggedText.tsx): `<n>…</n>` is bold, `<n/>` an
// icon (Share, the three-dots menu). Each step's comment names its numbers.

export const installGuide = {
  /** The closed <details>' summary. */
  summary: "Ajouter l’app sur ton téléphone",
  intro:
    "Une icône sur l’écran d’accueil, en plein écran, et tes révisions marchent même hors connexion. Aucun store, aucun compte.",
  /** aria-label of the Safari / Chrome switch. */
  browserGroup: "Navigateur",
  safari: {
    stepsLabel: "Étapes sur Safari",
    /** <1> Safari. */
    open: "Ouvre Mila dans <1>Safari</1>.",
    /** <1> « Partager », <2> the Share icon, <3> « ••• ». */
    share:
      "Touche le bouton <1>Partager</1> <2/> (le carré avec une flèche vers le haut). Si tu ne le vois pas, touche d’abord <3>•••</3> à côté de la barre d’adresse.",
    /** <1> the menu entry. */
    home: "Fais défiler et touche <1>« Sur l’écran d’accueil »</1>.",
    /** <1> the button. */
    add: "Laisse « Ouvrir comme app web » activé, puis touche <1>« Ajouter »</1>."
  },
  chrome: {
    stepsLabel: "Étapes sur Chrome",
    /** <1> Chrome. */
    open: "Ouvre Mila dans <1>Chrome</1>.",
    /** <1> the three-dots menu icon. */
    menu: "Touche le menu <1/> en haut à droite.",
    /** <1> and <2> the two menu entries. */
    home:
      "Touche <1>« Ajouter à l’écran d’accueil »</1> (ou <2>« Installer l’application »</2>).",
    /** <1> « Installer », <2> « Partager », <3> the Share icon. */
    confirm:
      "Confirme avec <1>« Installer »</1>. Sur iPhone, Chrome passe par le bouton <2>Partager</2> <3/> de la barre d’adresse, puis « Ajouter à l’écran d’accueil »."
  }
};

export type InstallGuideMessages = typeof installGuide;
