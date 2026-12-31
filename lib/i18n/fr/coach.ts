// Texts of components/coach/: the help under a wrong answer. Shown only with
// NEXT_ENABLED (lib/features.ts). Conventions: docs/hebrew-version/i18n-api.md.
//
// `consent` is what the student agrees to. When its meaning changes, bump
// COACH_CONSENT_VERSION (lib/coach/store.ts) so that everyone is asked again.

export const coach = {
  /** Above « Suivant », without the AI: the word chosen, then what it means. */
  meaning: "Ta réponse, c'est\u00a0: <1/>",

  ask: "Demander au coach",
  /** Above the button, once a wrong answer can be explained. */
  name: "Ton coach",
  /** In the library (components/coach/CoachHome.tsx). */
  home: {
    title: "Ton coach",
    text: "Une erreur dans un quiz\u00a0? Touche «\u00a0Demander au coach\u00a0» sous la réponse\u00a0: il t'explique pourquoi.",
    example: "Voir un exemple",
    exampleAnswer: "Tu traduis «\u00a0however\u00a0» par «\u00a0donc\u00a0».",
    exampleCoach:
      "«\u00a0Donc\u00a0» annonce une conséquence. «\u00a0However\u00a0» marque une opposition, comme «\u00a0cependant\u00a0»."
  },
  waiting: "Je cherche l'explication…",
  tip: "Repère",
  /** The AI finds a typed answer right; the button is the quiz's own. */
  acceptable:
    "Ta réponse semble avoir le même sens. Si tu es d'accord, choisis «\u00a0J'avais raison\u00a0».",
  nothing: "Pas d'explication fiable pour cette carte.",
  byAi: "Écrit par une IA, peut se tromper.",
  simulated: "Réponse simulée",

  signIn: {
    lead: "Connecte-toi pour avoir une explication.",
    action: "Se connecter"
  },

  consent: {
    title: "Demander une explication à l'IA\u00a0?",
    lead: "La carte et ta réponse sont envoyées à Google, sans ton nom.",
    reuse: "Google peut s'en servir pour améliorer ses produits, et des personnes peuvent les lire.",
    google: "J'accepte cet envoi.",
    /** Google's terms: 18 or older, and outside the EEA, Switzerland and the UK. */
    adult: "J'ai 18 ans ou plus et je n'utilise pas Mila depuis l'Europe.",
    confirm: "Continuer",
    cancel: "Annuler"
  },

  /** `count`: the calls allowed per day. */
  limit: (count: number) => `Tu as utilisé tes ${count} explications du jour. Reviens demain.`,

  // Keys: CoachError (lib/coach/client.ts).
  errors: {
    quota: "Le coach est très demandé. Réessaie plus tard.",
    offline: "Pas de connexion. Réessaie quand tu es en ligne.",
    "app-check": "Le coach n'est pas disponible sur cet appareil pour l'instant.",
    other: "Le coach ne répond pas. Réessaie dans un moment."
  },

  report: {
    action: "Signaler",
    done: "Merci, c'est signalé.",
    failed: "Le signalement n'est pas parti. Réessaie."
  }
};

export type CoachMessages = typeof coach;
