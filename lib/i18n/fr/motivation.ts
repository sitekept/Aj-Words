// The words of encouragement (lib/motivation.ts): a toast every ten words,
// and a phrase after a low score. Same voice in every language: the learner
// is addressed directly (« tu » in French), warmly, with no agreement with the
// learner's gender — nothing tells us who is reading.
//
// Toasts are TEMPLATES, not functions: `{n}` is replaced by the count, and
// motivationFor() recognises a phrase already shown, whatever count filled it,
// by turning its template into a regular expression. Every language keeps the
// `{n}` placeholder (a phrase may also have none). The order of the entries is
// the order phrases are drawn in; the keys only name them.

export const motivation = {
  /** Every ten words, about 40 characters (one line on a 375px phone). */
  toasts: {
    alreadyN: "{n} mots déjà, tu avances bien !",
    counterN: "{n} mots au compteur, belle régularité !",
    bravoN: "Bravo, {n} mots travaillés !",
    everyWordN: "Chaque mot compte, et tu en as déjà {n}.",
    dDayN: "{n} mots de plus pour le jour J !",
    solidN: "{n} mots : tu construis du solide.",
    pace: "Tu tiens le rythme, ne lâche rien !",
    littleByLittle: "Petit à petit, ton vocabulaire grandit.",
    effortsPay: "Tes efforts paient, continue comme ça !",
    wordAfterWord: "Mot après mot, l’examen se prépare !",
    memory: "Belle série ! Ta mémoire te dira merci.",
    energy: "Garde cette énergie, tu progresses !",
    constancy: "Quelle constance, bravo !",
    sinking: "Ça rentre ! Continue sur ta lancée.",
    milestone: "Encore un palier franchi, bravo !"
  },
  /** After a low score: each stands alone (no count). */
  encouragements: {
    noPanic: "Pas de panique : chaque erreur t’apprend un mot.",
    hardestPart: "Le plus dur, c’est de commencer — et tu l’as fait.",
    tomorrow: "Refais une série demain, tu verras la différence.",
    todaysMistakes: "Tes erreurs d’aujourd’hui sont tes révisions de demain.",
    missedThenFixed: "Un mot raté puis corrigé se retient souvent mieux.",
    startingPoint: "Ce score n’est qu’un point de départ.",
    knowWhat: "Tu sais maintenant exactement quoi travailler.",
    regularity: "La régularité compte plus que le score du jour.",
    closer: "Chaque série te rapproche du jour J, même celle-ci.",
    everyone: "Tout le monde commence par se tromper : continue."
  }
};

export type MotivationMessages = typeof motivation;
