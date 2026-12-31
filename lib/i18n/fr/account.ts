// The student's account (components/account/): the top bar button, the panel it
// opens (signing in, the profile, the deletion) and the banner. Shown only
// when lib/features.ts switches the new features on.
// Conventions: docs/hebrew-version/i18n-api.md.

import type { AccountNotice } from "../../account/controller.ts";
import type { SignInErrorKind } from "../../account/errors.ts";

/**
 * Why a sign-in stopped: the keys are the account's own kinds. « closed » is a
 * student who changed their mind: it is said calmly, never as an error.
 */
const errors = {
  closed: "Connexion annulée. Tu peux réessayer quand tu veux.",
  blocked:
    "Ton navigateur a bloqué la fenêtre Google. Appuie encore une fois\u00a0: en général, ça suffit.",
  network: "La connexion internet est absente ou trop faible. Réessaie quand elle revient.",
  domain:
    "La connexion avec Google n’est pas ouverte à cette adresse. Tout le reste de Mila fonctionne.",
  /** Only while deleting: Google's window confirmed with another account. */
  "wrong-account":
    "Ce n’est pas le compte connecté ici. Réessaie et choisis le même compte Google.",
  storage:
    "Il n’y a plus assez de place sur cet appareil pour mettre de côté la progression actuelle. Rien n’a changé. Libère un peu d’espace, puis réessaie.",
  unknown:
    "Google n’a pas répondu comme prévu. Si tu as un bloqueur de publicités, désactive-le pour Mila, puis réessaie."
} satisfies Record<SignInErrorKind, string>;

/** What happened to the account without the student asking, or once deleted. */
const notices = {
  "session-ended":
    "Ta connexion a expiré. Ta progression est toujours sur cet appareil\u00a0: reconnecte-toi pour l’enregistrer dans ton compte.",
  "account-deleted":
    "Ton compte a été supprimé depuis un autre appareil. Ta progression est toujours sur celui-ci.",
  "data-deleted":
    "Ton compte et ses données sont supprimés. Ta progression reste sur cet appareil."
} satisfies Record<AccountNotice, string>;

export const account = {
  /** The top bar button, signed out. */
  signIn: "Se connecter",
  /** The top bar button's accessible name, signed in; the name may be unknown. */
  open: (firstName: string) => (firstName ? `Mon compte, ${firstName}` : "Mon compte"),

  errors,
  notices,

  // The panel, signed out
  signInTitle: "Garde ta progression partout",
  signInBody:
    "Avec un compte Google, tu retrouves ta progression sur tous tes appareils. Sans compte, tout Mila reste ouvert.",
  /** On the first screen (AccountInvite). */
  inviteBody: "Retrouve-la sur ton téléphone et sur ton ordi. C’est facultatif.",
  google: "Continuer avec Google",
  signingIn: "Connexion en cours…",
  signingInHint: "Termine dans la fenêtre Google.",
  /** Under the sign-in button. */
  activityNotice:
    "Le créateur de Mila voit ton activité de révision, pour améliorer l’app.",

  // The question of a sign-in when something was studied here without the
  // account: before a first sign-in, or since the last sign-out. The body must
  // stay true for both.
  askTitle: "Ajouter la progression de ce téléphone à ton compte\u00a0?",
  askBody:
    "C’est ce qui a été révisé ici sans être connecté. Si tu réponds non, c’est mis de côté et ne s’affiche plus ici.",
  /** Asked in the middle of a series. */
  askExercise: "Dans ce cas, l’exercice en cours s’arrête aussi.",
  askYes: "Oui, l’ajouter",
  askNo: "Non",

  // The profile
  profileTitle: "Mon compte",
  /** The state of the saving: one short line. */
  saving: {
    connecting: "Connexion au compte…",
    saved: "Progression enregistrée",
    syncing: "Enregistrement…",
    offline: "Hors connexion\u00a0: elle partira plus tard",
    refused: "Une partie n’a pas pu être enregistrée. Elle reste sur cet appareil."
  },
  signOut: "Se déconnecter",
  signingOut: "Déconnexion…",
  deleteData: "Supprimer mes données",

  // Deleting
  deleteTitle: "Supprimer mes données\u00a0?",
  deleteBody:
    "Ton compte Mila et tout ce qu’il a enregistré en ligne seront effacés. La progression de cet appareil reste ici.",
  deleteForever: "C’est définitif. Google peut te demander de confirmer ton compte.",
  deleteCancel: "Annuler",
  deleteConfirm: "Supprimer définitivement",
  /** Google's window closed before anything was erased. */
  deleteCancelled: "Suppression annulée\u00a0: rien n’a été effacé.",
  deleting: "Suppression en cours…",
  /** A deletion cut short. */
  pendingTitle: "Suppression à terminer",
  pendingBody: "La suppression s’est arrêtée avant la fin. Termine-la pour effacer ce qui reste.",
  /** Google's window closed while finishing it. */
  pendingCancelled: "La fenêtre Google s’est fermée avant la fin.",
  pendingFinish: "Terminer la suppression",

  // The banner (never during an exercise)
  bannerSignIn: "Se reconnecter",
  bannerAnswer: "Répondre",
  bannerRetry: "Réessayer",
  bannerFinish: "Terminer"
};

export type AccountMessages = typeof account;
