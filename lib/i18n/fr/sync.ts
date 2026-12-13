// The « Synchroniser un autre appareil » dialog (components/SyncDeviceModal.tsx):
// a QR code that pairs another device. Conventions: docs/hebrew-version/i18n-api.md.

export const sync = {
  title: "Synchroniser un autre appareil",
  copyLink: "Copier le lien",
  /** The copy button once the link is on the clipboard. */
  linkCopied: "Lien copié",
  done: "Terminé",
  intro:
    "Scanne ce code avec l’appareil photo de ton téléphone pour y retrouver tes listes — sans compte, sans code à saisir. Le code ne sert qu’une fois et expire au bout de quelques minutes.",
  /** role="alert" when no pairing code could be made. */
  failed:
    "Impossible de créer un code d’association. Vérifie ta connexion et réessaie.",
  /** The QR image's alternative text. */
  qrAlt: "QR code d'association",
  /** role="status" while the code is being made. */
  loading: "Création du code d’association…"
};

export type SyncMessages = typeof sync;
