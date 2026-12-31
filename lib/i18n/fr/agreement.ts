// The one agreement, on the first visit (components/AgreementDialog.tsx).
// Shown only with NEXT_ENABLED (lib/features.ts). It must stay TRUE, like
// lib/i18n/fr/legal.ts: when its meaning changes, bump AGREEMENT_VERSION
// (lib/agreement.ts) so that everyone is asked again.

export const agreement = {
  title: "Avant de commencer",
  account:
    "Avec un compte, ta progression est gardée en ligne. Le créateur de Mila peut voir ton activité, pour améliorer l’app.",
  coach:
    "Le coach envoie la carte et ta réponse à l’IA de Google, sans ton nom. Google peut s’en servir pour ses produits, et des personnes peuvent les lire.",
  /** Google's terms: 18 or older, and outside the EEA, Switzerland and the UK. */
  who: "En acceptant, tu confirmes que tu as 18 ans ou plus et que tu n’utilises pas Mila depuis l’Europe.",
  without: "Si tu refuses, toutes les listes restent ouvertes, sans compte ni coach.",
  more: "<1>Lire les conditions</1>",
  accept: "Accepter",
  refuse: "Refuser"
};

export type AgreementMessages = typeof agreement;
