// The daily reminder (components/reminders/): the offer after a finished
// session, the setting of the account panel, and the notification itself, read
// by scripts/send-daily.mjs. Conventions: docs/hebrew-version/i18n-api.md.
//
// The steps to add Mila to an iPhone's home screen are those of `installGuide`.
// Never a word about a day missed: the reminder says what is ready, no more.

export const reminders = {
  offer: {
    title: "Un rappel par jour\u00a0?",
    body: "Une notification quand ta petite séance est prête. Rien les jours où tu as déjà révisé.",
    /** Shown while nobody is signed in. */
    needsAccount: "Il faut un compte\u00a0: c’est lui qui garde ton heure.",
    yes: "Oui",
    notNow: "Pas maintenant",
    declined: "D’accord. Tu peux activer un rappel quand tu veux, dans «\u00a0Mon compte\u00a0»."
  },
  /** « Oui » without an account; the button is `account.signIn`. */
  account: {
    title: "D’abord, ton compte",
    body: "Il garde l’heure de ton rappel et ta progression.",
    /** Back from the sign-in. */
    ready: "Ton compte est prêt. Il ne reste qu’à activer le rappel."
  },
  /** iPhone, in a browser tab: the steps follow, then `next`. */
  install: {
    title: "D’abord, l’écran d’accueil",
    body: "Sur iPhone et iPad, les rappels marchent seulement dans l’app ajoutée à l’écran d’accueil.",
    stepsLabel: "Étapes pour ajouter Mila",
    next: "Ouvre ensuite Mila avec sa nouvelle icône, connecte-toi et active le rappel dans «\u00a0Mon compte\u00a0».",
    done: "Compris"
  },
  setting: {
    title: "Rappel quotidien",
    off: "Une notification quand ta petite séance est prête. Rien les jours où tu as déjà révisé.",
    signedOut: "Connecte-toi pour recevoir un rappel.",
    stop: "Arrêter le rappel",
    stopped: "Rappel arrêté.",
    stopFailed: "Le rappel n’a pas pu être arrêté. Vérifie ta connexion et réessaie."
  },
  hourLabel: "Heure du rappel",
  hour: (hour: number) => `${hour}\u00a0h`,
  activate: "Activer le rappel",
  save: "Enregistrer",
  working: "Un instant…",
  /** The reminder is on. */
  on: (hour: number) => `Rappel activé\u00a0: une fois par jour, vers ${hour}\u00a0h.`,
  /** The browser's question was closed without an answer. */
  dismissed: "Le rappel n’est pas activé. Tu peux le faire quand tu veux, dans «\u00a0Mon compte\u00a0».",
  /** The browser refuses the notifications of this site. */
  denied:
    "Ton navigateur bloque les notifications de Mila. Tu peux les autoriser dans ses réglages.",
  failed: "Le rappel n’a pas pu être activé. Vérifie ta connexion et réessaie.",
  oldIos: "Les rappels demandent iOS 16.4 ou une version plus récente.",
  unsupported: "Ce navigateur ne permet pas les rappels.",
  /** The text under « Mila » on the phone. */
  notification: {
    ready: (cards: number, minutes: number) =>
      `Ta petite séance est prête\u00a0: ${cards} ${cards <= 1 ? "carte" : "cartes"}, environ ${minutes} min.`,
    /** When the number of cards is not sure (the day before an exam). */
    readyPlain: "Ta petite séance est prête."
  }
};

export type RemindersMessages = typeof reminders;
