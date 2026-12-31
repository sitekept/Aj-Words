// The terms and privacy page (app/conditions/) and the links to it. Shown only
// with NEXT_ENABLED (lib/features.ts). Prerendered before any language is
// known, like the 404 page.
//
// It must stay TRUE: a change to what is stored (lib/account/model.ts), sent to
// the coach (lib/coach/prompt.ts) or measured (lib/track.ts,
// lib/usage-events.ts) changes this text and its date. When what is
// accepted changes, bump AGREEMENT_VERSION (lib/agreement.ts) too.

export const legal = {
  /** The link in the footer. */
  link: "Conditions et confidentialité",

  title: "Conditions et confidentialité",
  updated: "Mis à jour le 31 décembre 2026",
  back: "Retour à Mila",

  sections: {
    app: {
      title: "Mila en deux mots",
      free: "Mila est une app gratuite pour réviser. Rien n’y est vendu, et toutes les listes s’utilisent sans compte.",
      errors:
        "Mila n’est liée ni au NITE ni à une université. Une carte ou un examen d’entraînement peut contenir une erreur\u00a0: en cas de doute, ton cours fait foi."
    },
    device: {
      title: "Sans compte",
      body: "Ta progression reste dans ce navigateur, sur ton appareil. Si tu effaces ses données, elle est perdue."
    },
    account: {
      title: "Avec un compte Google",
      stored:
        "Mila enregistre en ligne ton prénom, ta langue, ta progression, ton plan d’examen et ton activité de révision\u00a0: réponses justes et fausses, cartes ratées, scores, temps passé. Si tu actives les rappels, elle enregistre aussi l’heure choisie et ton fuseau horaire.",
      google:
        "La connexion et ces données passent par Firebase, un service de Google, qui garde aussi l’adresse e-mail et la photo de ton compte. Un contrôle anti-robot de Google, reCAPTCHA, protège l’ensemble.",
      seen: "Le créateur de Mila peut voir ton activité, pour améliorer l’app. Elle n’est ni vendue, ni utilisée pour de la publicité."
    },
    coach: {
      title: "Le coach et l’intelligence artificielle",
      sent: "Quand tu demandes une explication, la question, la bonne réponse, ta réponse, la note de la carte et ta langue sont envoyées à Gemini, l’IA de Google. Ni ton nom ni ton adresse e-mail n’y sont joints.",
      reused:
        "Google peut utiliser ces échanges pour améliorer ses produits, et des personnes peuvent les lire. N’écris donc jamais d’information personnelle dans une réponse.",
      who: "Le coach est réservé aux personnes de 18 ans ou plus. Il n’est pas ouvert à celles qui utilisent Mila depuis l’Espace économique européen, la Suisse ou le Royaume-Uni.",
      wrong:
        "Une explication écrite par une IA peut être fausse. Si tu la signales, la carte, ta réponse et l’explication sont enregistrées pour le créateur de Mila."
    },
    stats: {
      title: "Les statistiques",
      body: "Pour savoir ce qui sert vraiment, Mila mesure les visites, les listes ouvertes et les exercices commencés ou terminés, avec un numéro d’appareil tiré au hasard. Ces mesures passent par Vercel, qui héberge l’app, par Supabase et, seulement si tu as accepté, par Google Analytics, qui utilise des cookies.",
      never: "Elles ne contiennent ni ton nom, ni ton adresse e-mail, ni tes réponses."
    },
    choices: {
      title: "Tes choix",
      agreement:
        "À ta première visite, tu acceptes ou tu refuses, une fois pour toutes. Si tu refuses, Mila marche sans compte, sans coach et sans Google Analytics.",
      body: "Dans «\u00a0Mon compte\u00a0», tu peux te déconnecter ou supprimer ton compte et ses données en ligne, à tout moment. La progression gardée sur ton appareil y reste.",
      contact: "Une question ou une demande sur tes données\u00a0? <1>Écris au créateur de Mila</1>.",
      changes: "Si cette page change, sa date change aussi."
    }
  }
};

export type LegalMessages = typeof legal;
